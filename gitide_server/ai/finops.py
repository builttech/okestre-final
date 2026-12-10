"""Local FinOps: explicit USD rates, independent ledger and atomic admission holds.
Amounts are integer microdollars. Estimates are not invoices or provider caps.
"""
from datetime import datetime, timezone, timedelta
from contextlib import contextmanager
from uuid import uuid4
import re

MAX_AMOUNT=10**12
MAX_RATE=10**9
MAX_TOKENS=10**9
OPERATIONS={"agent","page","workflow","completion","builder","knowledge","evaluation"}
MODEL_RE=re.compile(r"[A-Za-z0-9][A-Za-z0-9._:-]{0,119}\Z")


class FinOpsError(ValueError):
    def __init__(self,code,message):
        super().__init__(message)
        self.code=code


def install(db):
    db.exec_driver_sql("""CREATE TABLE ai_finops_policy (
        project_id INTEGER PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
        monthly_limit INTEGER NOT NULL, inference_hold INTEGER NOT NULL,
        embedding_hold INTEGER NOT NULL,
        CHECK(monthly_limit>=0 AND inference_hold>=0 AND embedding_hold>=0))""")
    db.exec_driver_sql("""CREATE TABLE ai_finops_rates (
        project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        model TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('inference','embedding')),
        input_rate INTEGER NOT NULL, output_rate INTEGER NOT NULL, updated_at TEXT NOT NULL,
        PRIMARY KEY(project_id,model,kind))""")
    db.exec_driver_sql("""CREATE TABLE ai_finops_ledger (
        id TEXT PRIMARY KEY, project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        run_id TEXT NOT NULL, period TEXT NOT NULL, started_at TEXT NOT NULL,
        operation TEXT NOT NULL, kind TEXT NOT NULL, model TEXT,
        input_rate INTEGER, output_rate INTEGER, reserved INTEGER NOT NULL,
        status TEXT NOT NULL CHECK(status IN ('pending','estimated','unknown','reconciled')),
        input_tokens INTEGER, output_tokens INTEGER, total_tokens INTEGER,
        amount INTEGER, resolved_at TEXT, original_estimate INTEGER, reconciled_by INTEGER)""")
    db.exec_driver_sql("CREATE INDEX ix_finops_period ON ai_finops_ledger(project_id,period,status)")
    db.exec_driver_sql("""CREATE TABLE ai_finops_codex (
        run_id TEXT PRIMARY KEY, project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        period TEXT NOT NULL, started_at TEXT NOT NULL, operation TEXT NOT NULL,
        input_tokens INTEGER, output_tokens INTEGER, total_tokens INTEGER)""")
    db.exec_driver_sql("CREATE INDEX ix_finops_codex_period ON ai_finops_codex(project_id,period)")


def install_cache(db):
    db.exec_driver_sql("ALTER TABLE ai_finops_rates ADD COLUMN cached_rate INTEGER")
    db.exec_driver_sql("ALTER TABLE ai_finops_ledger ADD COLUMN cached_rate INTEGER")
    db.exec_driver_sql("ALTER TABLE ai_finops_ledger ADD COLUMN cached_input_tokens INTEGER")


def now():
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds")


def number(value,maximum=MAX_AMOUNT):
    if type(value) is not int or not 0<=value<=maximum:
        raise FinOpsError("finops_invalid","Valor inteiro fora dos limites.")
    return value


def validate_model(model):
    if not isinstance(model,str) or not MODEL_RE.fullmatch(model) or model.lower().startswith(("sk-","sess-")):
        raise FinOpsError("finops_invalid","Identificador de modelo inválido.")
    return model


def policy(db,pid):
    row=db.exec_driver_sql("SELECT monthly_limit,inference_hold,embedding_hold FROM ai_finops_policy WHERE project_id=?",(pid,)).mappings().first()
    return dict(row) if row else dict(monthly_limit=0,inference_hold=0,embedding_hold=0)


def totals(db,pid,period):
    return dict(db.exec_driver_sql("""SELECT COUNT(*) AS requests,
        COALESCE(SUM(CASE WHEN kind='inference' AND amount IS NOT NULL THEN amount ELSE 0 END),0) AS inference,
        COALESCE(SUM(CASE WHEN kind='embedding' AND amount IS NOT NULL THEN amount ELSE 0 END),0) AS embedding,
        COALESCE(SUM(CASE WHEN status IN ('pending','unknown') THEN reserved ELSE 0 END),0) AS held,
        COALESCE(SUM(CASE WHEN status='unknown' THEN 1 ELSE 0 END),0) AS unknown,
        COALESCE(SUM(CASE WHEN status='pending' THEN 1 ELSE 0 END),0) AS pending,
        COALESCE(SUM(CASE WHEN status='reconciled' THEN 1 ELSE 0 END),0) AS reconciled
        FROM ai_finops_ledger WHERE project_id=? AND period=?""",(pid,period)).mappings().one())


def fx_reference(db,pid):
    row=db.exec_driver_sql("SELECT brl_per_usd,updated_at,updated_by FROM ai_finops_fx WHERE project_id=?",(pid,)).mappings().first()
    return dict(row) if row else None


def to_usd(db,pid,value,fx_rate,maximum=MAX_AMOUNT):
    # The legacy API is micro-USD; a BRL write supplies the exact reference
    # shown in the UI and a micro-BRL amount. Convert under the write lock.
    if fx_rate is None:
        return number(value,maximum)
    number(fx_rate,100000000)
    ref=fx_reference(db,pid)
    if not ref or ref["brl_per_usd"]!=fx_rate:
        raise FinOpsError("finops_invalid","A referência cambial mudou. Atualize o painel antes de salvar.")
    number(value,maximum*100)
    converted=(value*1000000+fx_rate//2)//fx_rate
    return number(converted,maximum)


class Store:
    def __init__(self,bind):
        self.bind=bind

    def configure_fx(self,pid,brl_per_usd,actor):
        number(brl_per_usd,100000000)
        if brl_per_usd<10000 or type(actor) is not int or actor<1:
            raise FinOpsError("finops_invalid","Informe uma referência cambial válida.")
        with self.bind.begin() as db:
            db.exec_driver_sql("BEGIN IMMEDIATE")
            db.exec_driver_sql("""INSERT INTO ai_finops_fx VALUES(?,?,?,?)
                ON CONFLICT(project_id) DO UPDATE SET brl_per_usd=excluded.brl_per_usd,
                updated_at=excluded.updated_at,updated_by=excluded.updated_by""",(pid,brl_per_usd,now(),actor))
        return self.summary(pid)

    def configure(self,pid,monthly_limit,inference_hold,embedding_hold,fx_rate=None):
        with self.bind.begin() as db:
            db.exec_driver_sql("BEGIN IMMEDIATE")
            limit,ih,eh=(to_usd(db,pid,v,fx_rate) for v in (monthly_limit,inference_hold,embedding_hold))
            if limit and (not 0<ih<=limit or not 0<eh<=limit):
                raise FinOpsError("finops_invalid","Defina reservas positivas menores ou iguais ao orçamento.")
            db.exec_driver_sql("""INSERT INTO ai_finops_policy VALUES(?,?,?,?)
                ON CONFLICT(project_id) DO UPDATE SET monthly_limit=excluded.monthly_limit,
                inference_hold=excluded.inference_hold,embedding_hold=excluded.embedding_hold""",(pid,limit,ih,eh))
        return self.summary(pid)

    def rate(self,pid,model,kind,input_rate,output_rate,cached_rate=None,fx_rate=None):
        validate_model(model)
        if kind not in ("inference","embedding"):
            raise FinOpsError("finops_invalid","Tipo de tarifa inválido.")
        with self.bind.begin() as db:
            db.exec_driver_sql("BEGIN IMMEDIATE")
            input_rate=to_usd(db,pid,input_rate,fx_rate,MAX_RATE)
            output_rate=to_usd(db,pid,output_rate,fx_rate,MAX_RATE)
            if cached_rate is not None:
                cached_rate=to_usd(db,pid,cached_rate,fx_rate,MAX_RATE)
                if cached_rate>input_rate or kind!="inference":
                    raise FinOpsError("finops_invalid","Tarifa de cache inválida.")
            if kind=="embedding" and output_rate!=0:
                raise FinOpsError("finops_invalid","Embeddings não têm tarifa de saída.")
            count=db.exec_driver_sql("SELECT COUNT(*) FROM ai_finops_rates WHERE project_id=?",(pid,)).scalar()
            exists=db.exec_driver_sql("SELECT 1 FROM ai_finops_rates WHERE project_id=? AND model=? AND kind=?",(pid,model,kind)).scalar()
            if count>=64 and not exists: raise FinOpsError("finops_invalid","Limite de tarifas atingido.")
            db.exec_driver_sql("""INSERT INTO ai_finops_rates(project_id,model,kind,input_rate,output_rate,updated_at,cached_rate) VALUES(?,?,?,?,?,?,?)
                ON CONFLICT(project_id,model,kind) DO UPDATE SET input_rate=excluded.input_rate,
                output_rate=excluded.output_rate,updated_at=excluded.updated_at,cached_rate=excluded.cached_rate""",(pid,model,kind,input_rate,output_rate,now(),cached_rate))
        return self.summary(pid)

    def reserve(self,pid,run_id,operation,kind,model):
        if operation not in OPERATIONS or kind not in ("inference","embedding"):
            raise FinOpsError("finops_invalid","Operação inválida.")
        timestamp=now();period=timestamp[:7];entry=uuid4().hex
        with self.bind.begin() as db:
            db.exec_driver_sql("BEGIN IMMEDIATE")
            p=policy(db,pid)
            rate=db.exec_driver_sql("SELECT input_rate,output_rate,cached_rate FROM ai_finops_rates WHERE project_id=? AND model=? AND kind=?",(pid,model,kind)).first()
            hold=p[kind+"_hold"] if p["monthly_limit"] else 0
            if p["monthly_limit"]:
                s=totals(db,pid,period)
                if rate is None:
                    raise FinOpsError("finops_rate_missing","Cadastre a tarifa do modelo antes de usar o orçamento.")
                unreserved=db.exec_driver_sql("SELECT COUNT(*) FROM ai_finops_ledger WHERE project_id=? AND period=? AND status='pending' AND reserved=0",(pid,period)).scalar()
                if s["unknown"] or unreserved:
                    raise FinOpsError("finops_unknown","Há consumo desconhecido no período. Reconcilie o histórico.")
                if s["inference"]+s["embedding"]+s["held"]+hold>p["monthly_limit"]:
                    raise FinOpsError("finops_budget","Reserva excede o orçamento mensal local.")
            # Do not record arbitrary unconfigured model identifiers.
            db.exec_driver_sql("""INSERT INTO ai_finops_ledger
                (id,project_id,run_id,period,started_at,operation,kind,model,input_rate,output_rate,reserved,cached_rate,status)
                VALUES(?,?,?,?,?,?,?,?,?,?,?,?,'pending')""",
                (entry,pid,run_id,period,timestamp,operation,kind,model if rate else None,
                 rate[0] if rate else None,rate[1] if rate else None,hold,rate[2] if rate else None))
        return entry

    def settle(self,entry,usage,complete):
        def token(key):
            v=usage.get(key)
            return v if type(v) is int and 0<=v<=MAX_TOKENS else None
        i,o,t,c=(token(k) for k in ("input_tokens","output_tokens","total_tokens","cached_input_tokens"))
        if c is not None and (i is None or c>i):
            c=None
        with self.bind.begin() as db:
            db.exec_driver_sql("BEGIN IMMEDIATE")
            row=db.exec_driver_sql("SELECT * FROM ai_finops_ledger WHERE id=? AND status='pending'",(entry,)).mappings().first()
            if not row:return
            if row["kind"]=="embedding" and i is not None:o=0
            amount=None
            if i is not None and o is not None and row["input_rate"] is not None:
                # Missing cache observations conservatively use standard input rates.
                discount=(c or 0)*(row["input_rate"]-row["cached_rate"]) if row["cached_rate"] is not None else 0
                amount=(i*row["input_rate"]+o*row["output_rate"]-discount+999999)//1000000
            known=complete and amount is not None and t is not None and t==i+o
            # Partial usage is not a complete cost; retain at least the hold.
            status="estimated" if known else "unknown"
            if not known: amount=None
            db.exec_driver_sql("""UPDATE ai_finops_ledger SET status=?,input_tokens=?,output_tokens=?,total_tokens=?,
                amount=?,resolved_at=?,cached_input_tokens=? WHERE id=?""",(status,i,o,t,amount,now(),c,entry))

    def reconcile(self,pid,entry,amount,actor,fx_rate=None):
        if type(actor) is not int or actor<1:
            raise FinOpsError('finops_invalid','Administrador inválido.')
        with self.bind.begin() as db:
            db.exec_driver_sql("BEGIN IMMEDIATE")
            amount=to_usd(db,pid,amount,fx_rate)
            # A stale reservation may reflect a crash. Only the administrator
            # can reconcile it after checking provider records, after 24h.
            cutoff=(datetime.now(timezone.utc)-timedelta(hours=24)).isoformat(timespec="milliseconds")
            cursor=db.exec_driver_sql("""UPDATE ai_finops_ledger SET original_estimate=amount,status='reconciled',amount=?,resolved_at=?,reconciled_by=?
                WHERE project_id=? AND id=? AND (status IN ('unknown','estimated') OR (status='pending' AND started_at<?))""",
                (amount,now(),actor,pid,entry,cutoff))
            if cursor.rowcount!=1:raise FinOpsError("finops_invalid","Registro não reconciliável.")
        return self.summary(pid)

    def summary(self,pid,period=None,offset=0,kind=None,status=None):
        number(offset,10000000)
        if kind is not None and kind not in ("inference","embedding"):
            raise FinOpsError("finops_invalid","Categoria inválida.")
        if status is not None and status not in ("pending","estimated","unknown","reconciled"):
            raise FinOpsError("finops_invalid","Situação inválida.")
        period=period or now()[:7]
        if not isinstance(period,str) or not re.fullmatch(r"[0-9]{4}-(0[1-9]|1[0-2])",period):
            raise FinOpsError("finops_invalid","Período inválido.")
        with self.bind.connect() as db:
            p=policy(db,pid);s=totals(db,pid,period)
            fx=fx_reference(db,pid)
            daily=[dict(r) for r in db.exec_driver_sql("""SELECT substr(started_at,1,10) AS day,
                COALESCE(SUM(CASE WHEN kind='inference' THEN amount ELSE 0 END),0) AS inference,
                COALESCE(SUM(CASE WHEN kind='embedding' THEN amount ELSE 0 END),0) AS embedding,
                COUNT(*) AS requests FROM ai_finops_ledger WHERE project_id=? AND period=?
                GROUP BY day ORDER BY day""",(pid,period)).mappings()]
            operations=[dict(r) for r in db.exec_driver_sql("""SELECT operation,COUNT(*) AS requests,
                COALESCE(SUM(amount),0) AS amount,COUNT(total_tokens) AS observed,
                SUM(total_tokens) AS total_tokens FROM ai_finops_ledger
                WHERE project_id=? AND period=? GROUP BY operation ORDER BY amount DESC,operation""",(pid,period)).mappings()]
            where="project_id=? AND period=?"
            params=[pid,period]
            if kind is not None:
                where+=" AND kind=?";params.append(kind)
            if status is not None:
                where+=" AND status=?";params.append(status)
            filtered_count=db.exec_driver_sql("SELECT COUNT(*) FROM ai_finops_ledger WHERE "+where,tuple(params)).scalar()
            rates=[dict(r) for r in db.exec_driver_sql("SELECT model,kind,input_rate,output_rate,updated_at,cached_rate FROM ai_finops_rates WHERE project_id=? ORDER BY kind,model",(pid,)).mappings()]
            rows=[dict(r) for r in db.exec_driver_sql("""SELECT id,run_id,started_at,operation,kind,model,status,reserved,amount,
                input_tokens,output_tokens,total_tokens,input_rate,output_rate,original_estimate,reconciled_by,resolved_at,cached_rate,cached_input_tokens FROM ai_finops_ledger
                WHERE """+where+" ORDER BY started_at DESC,id DESC LIMIT 101 OFFSET ?",tuple(params+[offset])).mappings()]
            # Subscription observations have a separate ledger, never USD sums.
            codex=dict(db.exec_driver_sql("""SELECT COUNT(*) AS runs,COUNT(total_tokens) AS observed_runs
                FROM ai_finops_codex WHERE project_id=? AND period=?""",(pid,period)).mappings().one())
            last=db.exec_driver_sql("""SELECT run_id,started_at,input_tokens,output_tokens,total_tokens FROM ai_finops_codex
                WHERE project_id=? AND period=? AND total_tokens IS NOT NULL ORDER BY started_at DESC,run_id DESC LIMIT 1""",(pid,period)).mappings().first()
            codex["latest_observation"]=dict(last) if last else None
            provider=db.exec_driver_sql("""SELECT provider_project,amount,covered_start,covered_end,imported_at,imported_by,source_digest,bucket_count,source
                FROM ai_finops_provider_costs WHERE project_id=? AND period=?""",(pid,period)).mappings().first()
            provider=dict(provider) if provider else None
        used=s["inference"]+s["embedding"]+s["held"]
        return {"period":period,"policy":p,"summary":s,"rates":rates,"entries":rows[:100],"next_offset":offset+100 if len(rows)>100 else None,
                "codex":codex,"provider_costs":provider,"fx":fx,"daily":daily,"operations":operations,
                "filtered_count":filtered_count,"available":max(0,p["monthly_limit"]-used) if p["monthly_limit"] else None,
                "over_budget":bool(p["monthly_limit"] and used>p["monthly_limit"])}


def reserve_run(run,model,bind=None):
    if run.scope.project_id is None or run.provider.id!="openai":return
    from .gateway import GatewayError
    if bind is None:
        from gitide_server.database import engine
        bind=engine
    try:
        run.finops_entry=Store(bind).reserve(run.scope.project_id,run.id,run.scope.operation,"inference",model)
    except FinOpsError as exc:
        raise GatewayError(exc.code,str(exc)) from None
    except Exception:
        raise GatewayError("finops_unavailable","Controle financeiro local indisponível.") from None


def usage_values(usage, *, chat=False):
    if usage is None:
        return {}
    return {
        "input_tokens":getattr(usage,"prompt_tokens" if chat else "input_tokens",None),
        "output_tokens":getattr(usage,"completion_tokens" if chat else "output_tokens",None),
        "total_tokens":getattr(usage,"total_tokens",None),
        "cached_input_tokens":getattr(getattr(usage,"prompt_tokens_details" if chat else "input_tokens_details",None),"cached_tokens",None),
    }


@contextmanager
def charge_turn(run, model, bind=None):
    """Consume the first admission hold, reserve every subsequent provider turn."""
    from .gateway import GatewayError
    state={"usage":{},"complete":False}
    if run is None or run.scope.project_id is None or run.provider.id!="openai":
        yield state
        return
    if run.finops_accounting_failed:
        raise GatewayError("finops_unavailable","Liquidação financeira anterior indisponível.")
    if bind is None:
        from gitide_server.database import engine
        bind=engine
    if run.finops_entry is None:
        reserve_run(run,model,bind)
    entry=run.finops_entry
    try:
        yield state
    finally:
        # Never settle an already-accounted turn using aggregate run counters.
        run.finops_entry=None
        try:
            Store(bind).settle(entry,state["usage"],state["complete"])
        except Exception:
            run.finops_accounting_failed=True
            import logging
            logging.getLogger(__name__).warning("Reserva de turno permanece pendente por falha de liquidação.")


def settle_run(run,bind):
    if getattr(run,"finops_entry",None):
        Store(bind).settle(run.finops_entry,run.trace.usage,run.outcome=="completed" and not run.failure_code and run.finops_usage_complete)
    elif run.provider.id=="codex-cli" and run.scope.project_id is not None:
        usage=run.trace.usage if run.trace.usage.get("usage_kind")=="codex_thread_observed" else {}
        values=[usage.get(k) for k in ("input_tokens","output_tokens","total_tokens")]
        with bind.begin() as db:
            db.exec_driver_sql("""INSERT OR IGNORE INTO ai_finops_codex VALUES(?,?,?,?,?,?,?,?)""",
                (run.id,run.scope.project_id,run.trace.started_at[:7],run.trace.started_at,run.scope.operation,*values))
