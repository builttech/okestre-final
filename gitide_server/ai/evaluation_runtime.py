"""Opt-in runtime gates using actual final text, with no provider invocation."""
import json
from uuid import uuid4
from . import evaluation as ev
from .evaluation_gates import load_gate,load_run,decide,MAX_DECISIONS

TARGETS=("agentflow","builder")
LOCAL_KINDS={"exact","contains","not_contains","json_object","json_keys"}


def install(db):
    # Deliberately no FK to the gate: deleting a bound gate must not silently
    # remove enforcement. Administrators explicitly disable/rebind it.
    db.exec_driver_sql("""CREATE TABLE ai_eval_runtime_bindings (
        project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        target TEXT NOT NULL CHECK(target IN ('agentflow','builder')),
        gate_id TEXT, gate_revision INTEGER, node_id TEXT,
        revision INTEGER NOT NULL, actor INTEGER NOT NULL, updated_at TEXT NOT NULL,
        PRIMARY KEY(project_id,target))""")


def _target(target):
    if target not in TARGETS:raise ev.invalid("Destino de Quality Gate inválido.")


def _binding(db,pid,target):
    _target(target)
    row=db.exec_driver_sql("SELECT * FROM ai_eval_runtime_bindings WHERE project_id=? AND target=?",(pid,target)).mappings().first()
    return dict(row) if row else None


def _spec(db,pid,gate):
    row=db.exec_driver_sql("SELECT spec FROM ai_eval_versions WHERE project_id=? AND dataset_id=? AND revision=?",
        (pid,gate["dataset_id"],gate["dataset_revision"])).scalar()
    if row is None:raise ev.invalid("Dataset da política indisponível.")
    spec=json.loads(row)
    if len(spec["cases"])!=1 or any(r["kind"] not in LOCAL_KINDS for r in spec["cases"][0]["rules"]):
        raise ev.invalid("A integração requer dataset de um caso, apenas com critérios determinísticos de texto ou JSON.")
    ref=load_run(db,pid,gate["baseline"])
    if ref["engine_version"]!=ev.VERSION or ref["judge_model"] or ref["rag_contract"] or not ref["passed"]:
        raise ev.invalid("A referência deve ser uma avaliação local aprovada e compatível.")
    return spec,ref


def _validate(db,pid,binding):
    if not binding or not binding["gate_id"]:return None
    gate=load_gate(db,pid,binding["gate_id"])
    if gate["revision"]!=binding["gate_revision"]:
        raise ev.EvalError("eval_conflict","Política vinculada alterada. Revincule o Quality Gate antes de executar.")
    _spec(db,pid,gate)
    return gate


class Store:
    def __init__(self,bind):self.bind=bind

    def summary(self,pid):
        with self.bind.connect() as db:
            return {"bindings":[_binding(db,pid,target) or {"target":target,"revision":0,"gate_id":None} for target in TARGETS]}

    def configure(self,pid,target,gate_id,gate_revision,node_id,expected_revision,actor):
        _target(target);ev.integer(expected_revision,0,2**31-1);ev.integer(actor,1,2**63-1)
        if node_id is not None:
            ev.ident(node_id)
            if target!="agentflow" or gate_id is None:raise ev.invalid("Nó só é permitido em vínculo ativo do AgentFlow.")
        with self.bind.begin() as db:
            db.exec_driver_sql("BEGIN IMMEDIATE")
            old=_binding(db,pid,target);current=old["revision"] if old else 0
            if current!=expected_revision:raise ev.EvalError("eval_conflict","Vínculo alterado. Atualize o painel.")
            if gate_id is not None:
                ev.ident(gate_id);ev.integer(gate_revision,1,10000)
                _validate(db,pid,{"gate_id":gate_id,"gate_revision":gate_revision})
            elif gate_revision is not None:raise ev.invalid("Revise a configuração do vínculo.")
            db.exec_driver_sql("""INSERT INTO ai_eval_runtime_bindings VALUES(?,?,?,?,?,?,?,?)
                ON CONFLICT(project_id,target) DO UPDATE SET gate_id=excluded.gate_id,gate_revision=excluded.gate_revision,
                node_id=excluded.node_id,revision=excluded.revision,actor=excluded.actor,updated_at=excluded.updated_at""",
                (pid,target,gate_id,gate_revision,node_id,current+1,actor,ev.now()))
            return _binding(db,pid,target)

    def snapshot(self,pid,target):
        with self.bind.connect() as db:
            db.exec_driver_sql("BEGIN")
            binding=_binding(db,pid,target)
            _validate(db,pid,binding)
            return binding

    def check(self,pid,target,pinned,run_id,output,*,node_id=None,actor=None,secrets=()):
        ev.ident(run_id)
        if node_id is not None:ev.ident(node_id)
        with self.bind.begin() as db:
            db.exec_driver_sql("BEGIN IMMEDIATE")
            current=_binding(db,pid,target)
            if current!=pinned:raise ev.EvalError("eval_conflict","Vínculo de qualidade alterado durante a execução.")
            gate=_validate(db,pid,current)
            if not gate or (current["node_id"] is not None and current["node_id"]!=node_id):return None
            spec,ref=_spec(db,pid,gate)
            # Use full original output, never a truncated or credential-redacted
            # substitute. Unavailable/oversized/sensitive output fails closed.
            ev.validate_spec(spec,secrets)
            ev.safe_text(output,secrets,empty=False)
            result=ev.evaluate(spec,{spec["cases"][0]["id"]:{"text":output}})
            if db.exec_driver_sql("SELECT COUNT(*) FROM ai_eval_runs WHERE project_id=?",(pid,)).scalar()>=ev.MAX_RUNS or db.exec_driver_sql("SELECT COUNT(*) FROM ai_eval_gate_decisions WHERE project_id=?",(pid,)).scalar()>=MAX_DECISIONS:
                raise ev.invalid("Limite de histórico de qualidade atingido.")
            # Actor on automatic Builder checks is the policy owner, not a
            # claimed interactive user. Provenance identifies this explicitly.
            audit_actor=actor if actor is not None else current["actor"]
            ev.integer(audit_actor,1,2**63-1)
            rid=uuid4().hex;created=ev.now();label=("AgentFlow" if target=="agentflow" else "Builder")+" · "+run_id[:12]+(" · "+node_id if node_id else "")
            candidate=dict(id=rid,dataset_id=gate["dataset_id"],revision=gate["dataset_revision"],engine_version=ev.VERSION,
                judge_model=None,judge_contract=None,rag_contract=None,rag_mode=None,rag_index_digest=None,label=label,**result)
            report=decide(gate,ref,candidate)
            report.update(id=uuid4().hex,created_at=created,actor=audit_actor,
                runtime={"target":target,"run_id":run_id,"node_id":node_id,"binding_revision":current["revision"],
                    "actor_source":"session" if actor is not None else "binding_owner","evidence":"actual_final_text"})
            db.exec_driver_sql("""INSERT INTO ai_eval_runs(id,project_id,dataset_id,revision,label,engine_version,created_at,actor,
                score,passed,case_count,passed_cases,results) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                (rid,pid,gate["dataset_id"],gate["dataset_revision"],label,ev.VERSION,created,audit_actor,result["score"],int(result["passed"]),result["case_count"],result["passed_cases"],ev.encoded(result["results"])))
            db.exec_driver_sql("INSERT INTO ai_eval_gate_decisions VALUES(?,?,?,?,?,?,?,?,?)",
                (report["id"],pid,gate["id"],rid,gate["revision"],created,audit_actor,report["outcome"],ev.encoded(report)))
            return report
