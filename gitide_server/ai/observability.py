"""Local, bounded operational tracing. No prompt, arguments, outputs or secrets."""
from contextlib import contextmanager
from contextvars import ContextVar
from datetime import datetime, timezone, timedelta
from functools import wraps
from threading import Lock
from time import monotonic
from uuid import uuid4
import json
import logging

MAX_SPANS = 256
MAX_TRACES = 2000
MAX_GLOBAL = 20000
DEFAULT_DAYS = 30
KINDS = frozenset({"adapter", "tool", "provider", "retrieval", "embedding_index", "context", "policy", "discovery"})
OPERATIONS = frozenset({"agent", "page", "workflow", "completion", "builder", "knowledge", "evaluation"})
PROVIDERS = frozenset({"openai", "codex-cli", "local"})
CODES = frozenset("""completed error interrupted cancelled timeout busy disabled_tool tool_limit
    approval_required discovery_limit repeated_tool max_turns idle_timeout provider_error
    provider_timeout provider_connection invalid_model invalid_api_key model_not_found
    provider_permission insufficient_quota rate_limit consumption_limit codex_runtime
    codex_configuration codex_disconnected codex_timeout codex_usage_limit codex_rate_limit
    codex_auth codex_connection codex_interrupted codex_provider_error response_limit
    execution_error save_error gateway_error editor_disconnected editor_timeout
    knowledge_limit knowledge_access knowledge_unavailable knowledge_sensitive
    invalid_query invalid_scope embedding_invalid embedding_unavailable embedding_credentials
    embedding_busy embedding_disabled embedding_limit vector_index_unavailable policy_changed
    revision_conflict source_disabled invalid_configuration_or_arguments missing_credentials
    invalid_tools invalid_limits unsupported_provider empty_response unavailable
    quality_unavailable quality_review quality_blocked
    finops_budget finops_rate_missing finops_unknown finops_unavailable finops_invalid""".split())
_ACTIVE = ContextVar("okestre_local_trace", default=None)


def install(db):
    db.exec_driver_sql("""CREATE TABLE ai_trace_policy (
        project_id INTEGER PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
        enabled INTEGER NOT NULL CHECK(enabled IN (0,1)),
        retention_days INTEGER NOT NULL CHECK(retention_days BETWEEN 1 AND 90))""")
    db.exec_driver_sql("""CREATE TABLE ai_traces (
        id INTEGER PRIMARY KEY, run_id TEXT NOT NULL UNIQUE,
        project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        started_at TEXT NOT NULL, operation TEXT NOT NULL, provider TEXT NOT NULL,
        outcome TEXT NOT NULL, duration_ms INTEGER NOT NULL, tool_calls INTEGER NOT NULL,
        discovery_calls INTEGER NOT NULL, input_tokens INTEGER, output_tokens INTEGER,
        total_tokens INTEGER, usage_kind TEXT, spans TEXT NOT NULL, dropped_spans INTEGER NOT NULL)""")
    db.exec_driver_sql("CREATE INDEX ix_ai_traces_project_id ON ai_traces(project_id,id)")
    db.exec_driver_sql("CREATE INDEX ix_ai_traces_time ON ai_traces(started_at)")


def _now():
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds")


def _number(value):
    return min(value, 10**12) if type(value) is int and value >= 0 else None


def _code(value):
    return value if isinstance(value,str) and value in CODES else "error"


def _policy(db, pid):
    row = db.exec_driver_sql("SELECT enabled,retention_days FROM ai_trace_policy WHERE project_id=?", (pid,)).first()
    return {"enabled": bool(row[0]), "retention_days": row[1]} if row else {"enabled":True,"retention_days":DEFAULT_DAYS}


def _prune(db, pid, days):
    cutoff = (datetime.now(timezone.utc)-timedelta(days=days)).isoformat(timespec="milliseconds")
    db.exec_driver_sql("DELETE FROM ai_traces WHERE project_id=? AND started_at<?", (pid,cutoff))
    db.exec_driver_sql("""DELETE FROM ai_traces WHERE project_id=? AND id <
        (SELECT id FROM ai_traces WHERE project_id=? ORDER BY id DESC LIMIT 1 OFFSET ?)""", (pid,pid,MAX_TRACES-1))
    db.exec_driver_sql("""DELETE FROM ai_traces WHERE id <
        (SELECT id FROM ai_traces ORDER BY id DESC LIMIT 1 OFFSET ?)""", (MAX_GLOBAL-1,))


class Trace:
    def __init__(self, project_id, operation, provider, run_id=None):
        self.project_id=project_id
        self.operation=operation
        self.provider=provider
        self.run_id=run_id or uuid4().hex
        self.started_at=_now()
        self.started=monotonic()
        self.spans=[]
        self.open_spans=set()
        self.dropped=0
        self.usage={}
        self.lock=Lock()

    def begin(self, kind, name=None, parent=None):
        if kind not in KINDS:
            return None
        with self.lock:
            if len(self.spans)>=MAX_SPANS:
                self.dropped+=1
                return None
            row={"id":len(self.spans)+1,"parent_id":parent,"kind":kind,
                 "offset_ms":max(0,int((monotonic()-self.started)*1000)),
                 "duration_ms":0,"outcome":"interrupted"}
            if kind=="tool":
                from .tools import CONTRACTS
                if isinstance(name,str) and name in CONTRACTS:
                    row["name"]=name
            self.spans.append(row)
            self.open_spans.add(row['id'])
            return row

    def end(self, row, started, outcome="completed", **meta):
        if row is None:
            return
        with self.lock:
            self.open_spans.discard(row['id'])
            row.update(duration_ms=max(0,int((monotonic()-started)*1000)),outcome=_code(outcome))
            for key in ("hits","context_bytes","citations","added"):
                val=_number(meta.get(key))
                if val is not None: row[key]=val
            if meta.get("mode") in ("lexical","semantic","hybrid"):
                row["mode"]=meta["mode"]
            if isinstance(meta.get("fallback"),str) and meta["fallback"] in CODES:
                row["fallback"]=meta["fallback"]
            if type(meta.get("provider_called")) is bool:
                row["provider_called"]=meta["provider_called"]

    def tokens(self, kind, input_tokens=None, output_tokens=None, total_tokens=None, *, accumulate=False, cached_input_tokens=None):
        if kind not in ("api_reported","codex_thread_observed"): return
        with self.lock:
            self.usage["usage_kind"]=kind
            for key,value in zip(("input_tokens","output_tokens","total_tokens","cached_input_tokens"),(input_tokens,output_tokens,total_tokens,cached_input_tokens)):
                n=_number(value)
                if n is not None:
                    self.usage[key]=min(10**12,self.usage.get(key,0)+n) if accumulate else n

    def live(self):
        with self.lock:
            elapsed=max(0,int((monotonic()-self.started)*1000))
            spans=[dict(row) for row in self.spans]
            for row in spans:
                if row["id"] in self.open_spans:
                    row["outcome"]="running"
                    row["duration_ms"]=max(0,elapsed-row["offset_ms"])
            return {"run_id":self.run_id,"started_at":self.started_at,"operation":self.operation,
                    "provider":self.provider,"outcome":"running","duration_ms":elapsed,
                    "spans":spans,"dropped_spans":self.dropped,
                    **{k:self.usage[k] for k in ("usage_kind","input_tokens","output_tokens","total_tokens") if k in self.usage}}

    def persist(self, bind, outcome, tool_calls=0, discovery_calls=0):
        if type(self.project_id) is not int or self.project_id<1: return
        if self.operation not in OPERATIONS or self.provider not in PROVIDERS: return
        try:
            with self.lock:
                spans=json.dumps(self.spans,separators=(",",":"))
                dropped=self.dropped
                usage=dict(self.usage)
            with bind.begin() as db:
                db.exec_driver_sql("BEGIN IMMEDIATE")
                config=_policy(db,self.project_id)
                if not config["enabled"]: return
                db.exec_driver_sql("""INSERT OR IGNORE INTO ai_traces
                    (run_id,project_id,started_at,operation,provider,outcome,duration_ms,tool_calls,
                    discovery_calls,input_tokens,output_tokens,total_tokens,usage_kind,spans,dropped_spans)
                    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                    (self.run_id,self.project_id,self.started_at,self.operation,self.provider,_code(outcome),
                     max(0,int((monotonic()-self.started)*1000)),_number(tool_calls) or 0,
                     _number(discovery_calls) or 0,usage.get("input_tokens"),usage.get("output_tokens"),
                     usage.get("total_tokens"),usage.get("usage_kind"),spans,dropped))
                _prune(db,self.project_id,config["retention_days"])
        except Exception:
            logging.getLogger(__name__).warning("Não foi possível persistir rastreamento local de IA.")


@contextmanager
def span(trace, kind, name=None):
    if trace is None:
        yield {}
        return
    active=_ACTIVE.get()
    parent=active[1] if active and active[0] is trace else None
    started=monotonic()
    row=trace.begin(kind,name,parent)
    token=_ACTIVE.set((trace,row["id"] if row else parent))
    metadata={}
    outcome="completed"
    try:
        yield metadata
        outcome=metadata.pop("outcome","completed")
    except BaseException as exc:
        outcome="cancelled" if type(exc).__name__=="CancelledError" else _code(getattr(exc,"code","error"))
        raise
    finally:
        _ACTIVE.reset(token)
        trace.end(row,started,outcome,**metadata)


def observe_knowledge(kind, *, method=False):
    """Correlate nested retrieval with the host run, or record a standalone trace."""
    def decorate(fn):
        @wraps(fn)
        def wrapped(owner, project_id, *args, **kwargs):
            bind=owner.bind if method else owner
            active=_ACTIVE.get()
            parent=active[0] if active and active[0].project_id==project_id else None
            trace=parent or Trace(project_id,"knowledge","local")
            outcome="completed"
            try:
                with span(trace,kind) as meta:
                    result=fn(owner,project_id,*args,**kwargs)
                    if kind=="retrieval":
                        hits, retrieval=result
                        meta.update(hits=len(hits),**{k:retrieval[k] for k in ("mode","fallback","provider_called") if k in retrieval})
                    elif kind=="embedding_index":
                        meta["added"]=result["added"]
                    elif kind=="context":
                        meta.update(context_bytes=result["context_bytes"],citations=len(result["references"]))
                    return result
            except BaseException as exc:
                outcome=_code(getattr(exc,"code","error"))
                raise
            finally:
                if parent is None: trace.persist(bind,outcome)
        return wrapped
    return decorate


def record_run(run, bind):
    run.trace.persist(bind,run.failure_code or run.outcome,run.tool_calls,run.discovery_calls)


class TraceStore:
    def __init__(self,bind):
        self.bind=bind

    def live(self,pid):
        from .gateway import ADMISSION
        with self.bind.connect() as db:
            enabled=_policy(db,pid)["enabled"]
        if not enabled:
            return {"enabled":False,"runs":[]}
        return {"enabled":True,"runs":[{**run.trace.live(),"tool_calls":run.tool_calls,
                "discovery_calls":run.discovery_calls} for run in ADMISSION.project_runs(pid)]}

    def configure(self,pid,enabled,retention_days):
        if type(enabled) is not bool or type(retention_days) is not int or not 1<=retention_days<=90:
            raise ValueError("Política de observabilidade inválida.")
        with self.bind.begin() as db:
            db.exec_driver_sql("BEGIN IMMEDIATE")
            db.exec_driver_sql("""INSERT INTO ai_trace_policy VALUES(?,?,?)
                ON CONFLICT(project_id) DO UPDATE SET enabled=excluded.enabled,retention_days=excluded.retention_days""",
                (pid,int(enabled),retention_days))
            _prune(db,pid,retention_days)
        return {"enabled":enabled,"retention_days":retention_days}

    def list(self,pid,*,limit=50,before=None,provider=None,operation=None):
        if type(limit) is not int or not 1<=limit<=100: raise ValueError("Limite inválido.")
        if provider is not None and provider not in PROVIDERS: raise ValueError("Provedor inválido.")
        if operation is not None and operation not in OPERATIONS: raise ValueError("Operação inválida.")
        with self.bind.begin() as db:
            db.exec_driver_sql("BEGIN IMMEDIATE")
            config=_policy(db,pid)
            _prune(db,pid,config["retention_days"])
            where=["project_id=?"]; params=[pid]
            for col,value in (("provider",provider),("operation",operation)):
                if value is not None: where.append(col+"=?");params.append(value)
            clause=" AND ".join(where)
            summary=dict(db.exec_driver_sql("""SELECT COUNT(*) AS runs,
                COALESCE(SUM(CASE WHEN outcome='completed' THEN 1 ELSE 0 END),0) AS completed,
                CAST(COALESCE(AVG(duration_ms),0) AS INTEGER) AS avg_duration_ms,
                COALESCE(SUM(tool_calls),0) AS tool_calls FROM ai_traces WHERE """+clause,tuple(params)).mappings().one())
            durations=list(db.exec_driver_sql("SELECT duration_ms FROM ai_traces WHERE "+clause+" ORDER BY duration_ms",tuple(params)).scalars())
            from math import ceil
            summary["p95_duration_ms"]=durations[max(0,ceil(len(durations)*.95)-1)] if durations else None
            summary["api_usage"]=dict(db.exec_driver_sql("""SELECT COUNT(total_tokens) AS measured_runs,
                SUM(input_tokens) AS input_tokens, SUM(output_tokens) AS output_tokens,
                SUM(total_tokens) AS total_tokens FROM ai_traces WHERE usage_kind='api_reported' AND """+clause,tuple(params)).mappings().one())
            summary["outcomes"]={r[0]:r[1] for r in db.exec_driver_sql("SELECT outcome,COUNT(*) FROM ai_traces WHERE "+clause+" GROUP BY outcome",tuple(params))}
            if before is not None:
                if type(before) is not int or before<1: raise ValueError("Cursor inválido.")
                clause+=" AND id<?";params.append(before)
            rows=[dict(r) for r in db.exec_driver_sql("""SELECT id,run_id,started_at,operation,provider,outcome,
                duration_ms,tool_calls,discovery_calls,input_tokens,output_tokens,total_tokens,usage_kind,dropped_spans
                FROM ai_traces WHERE """+clause+" ORDER BY id DESC LIMIT ?",tuple(params+[limit+1])).mappings()]
        return {"policy":config,"summary":summary,"runs":rows[:limit],"next_before":rows[limit-1]["id"] if len(rows)>limit else None}

    def detail(self,pid,run_id):
        with self.bind.begin() as db:
            db.exec_driver_sql("BEGIN IMMEDIATE")
            _prune(db,pid,_policy(db,pid)["retention_days"])
            row=db.exec_driver_sql("SELECT * FROM ai_traces WHERE project_id=? AND run_id=?",(pid,run_id)).mappings().first()
            if not row:return None
            result=dict(row);result["spans"]=json.loads(result["spans"])
            return result

    def clear(self,pid):
        with self.bind.begin() as db:
            db.exec_driver_sql("DELETE FROM ai_traces WHERE project_id=?",(pid,))
