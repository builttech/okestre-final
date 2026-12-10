"""Versioned quality policies and recorded decisions for stored evaluations."""
import json
from uuid import uuid4
from .evaluation import EvalError, invalid, integer, ident, shape, safe_text, encoded, now
from .evaluation_benchmark import compatible, comparison

MAX_GATES=50
MAX_DECISIONS=500
CONTRACT=1
DEFAULT_POLICY=dict(min_score=8000,min_pass_rate=10000,block_required=True,block_regressions=True,
    tolerance=0,block_index_change=True,block_fallback=True,review_judge=True)


def install(db):
    db.exec_driver_sql("""CREATE TABLE ai_eval_gates (
        id TEXT PRIMARY KEY, project_id INTEGER NOT NULL, dataset_id TEXT NOT NULL,
        dataset_revision INTEGER NOT NULL, baseline TEXT NOT NULL REFERENCES ai_eval_runs(id) ON DELETE CASCADE,
        title TEXT NOT NULL, revision INTEGER NOT NULL, policy TEXT NOT NULL,
        updated_at TEXT NOT NULL, actor INTEGER NOT NULL,
        FOREIGN KEY(project_id,dataset_id,dataset_revision)
        REFERENCES ai_eval_versions(project_id,dataset_id,revision) ON DELETE CASCADE)""")
    db.exec_driver_sql("""CREATE TABLE ai_eval_gate_decisions (
        id TEXT PRIMARY KEY, project_id INTEGER NOT NULL, gate_id TEXT NOT NULL REFERENCES ai_eval_gates(id) ON DELETE CASCADE,
        candidate TEXT NOT NULL REFERENCES ai_eval_runs(id) ON DELETE CASCADE,
        gate_revision INTEGER NOT NULL, created_at TEXT NOT NULL, actor INTEGER NOT NULL,
        outcome TEXT NOT NULL CHECK(outcome IN ('approved','review','blocked')),
        report TEXT NOT NULL)""")
    db.exec_driver_sql("CREATE INDEX ix_eval_gates_project ON ai_eval_gates(project_id,id)")
    db.exec_driver_sql("CREATE INDEX ix_eval_gate_decisions ON ai_eval_gate_decisions(project_id,created_at,id)")


def validate_policy(policy):
    shape(policy,tuple(DEFAULT_POLICY))
    result={}
    for key,value in DEFAULT_POLICY.items():
        supplied=policy[key]
        if type(value) is bool:
            if type(supplied) is not bool:raise invalid("Use verdadeiro ou falso nas opções da política.")
            result[key]=supplied
        else:result[key]=integer(supplied,0,10000)
    return result


def load_run(db,pid,rid):
    ident(rid)
    row=db.exec_driver_sql("SELECT * FROM ai_eval_runs WHERE project_id=? AND id=?",(pid,rid)).mappings().first()
    if not row:raise EvalError("eval_missing","Execução não encontrada neste projeto.")
    out=dict(row);out["passed"]=bool(out["passed"]);out["results"]=json.loads(out["results"])
    return out


def load_gate(db,pid,gid):
    ident(gid)
    row=db.exec_driver_sql("SELECT * FROM ai_eval_gates WHERE project_id=? AND id=?",(pid,gid)).mappings().first()
    if not row:raise EvalError("eval_missing","Quality Gate não encontrado.")
    out=dict(row);out["policy"]=json.loads(out["policy"]);return out


def decide(gate,a,b):
    if a["id"]==b["id"] or not compatible(a,b):
        raise invalid("Selecione uma candidata distinta, compatível com a referência.")
    p=gate["policy"];c=comparison(a,b,p["tolerance"])
    rate=b["passed_cases"]*10000//b["case_count"]
    failures=sum(r["required"] and not r["passed"] for case in b["results"] for r in case["rules"])
    missing=sum(bool(case["missing"]) for case in b["results"])
    fallback=sum(bool(case.get("retrieval") and (case["retrieval"]["fallback"] or case["retrieval"]["mode"]!=case["retrieval"]["requested_mode"])) for case in b["results"])
    reasons=[]
    def add(code,condition,severity="blocked"):
        if condition:reasons.append(dict(code=code,severity=severity))
    add("score_below_minimum",b["score"]<p["min_score"])
    add("pass_rate_below_minimum",rate<p["min_pass_rate"])
    add("required_failed",failures>0,"blocked" if p["block_required"] else "review")
    add("missing_output",missing>0)
    add("regression",c["regressions"]>0,"blocked" if p["block_regressions"] else "review")
    add("index_changed","index_changed" in c["warnings"],"blocked" if p["block_index_change"] else "review")
    add("retrieval_fallback",fallback>0 or "retrieval_fallback" in c["warnings"],"blocked" if p["block_fallback"] else "review")
    add("retrieval_mode_changed","retrieval_mode_changed" in c["warnings"],"review")
    add("probabilistic_judge",bool(b["judge_model"]) and p["review_judge"],"review")
    outcome="blocked" if any(x["severity"]=="blocked" for x in reasons) else "review" if reasons else "approved"
    return dict(contract=CONTRACT,outcome=outcome,gate_id=gate["id"],gate_title=gate["title"],gate_revision=gate["revision"],
        dataset_id=gate["dataset_id"],dataset_revision=gate["dataset_revision"],baseline=a["id"],candidate=b["id"],
        baseline_label=a["label"],candidate_label=b["label"],policy=p,score=b["score"],pass_rate=rate,
        required_failures=failures,missing_cases=missing,regressions=c["regressions"],fallback_cases=fallback,reasons=reasons)


class Store:
    def __init__(self,bind):self.bind=bind

    def save(self,pid,title,baseline,policy,actor,*,gate_id=None,expected_revision=None,secrets=()):
        title=safe_text(title,secrets,120);policy=validate_policy(policy);integer(actor,1,2**63-1)
        with self.bind.begin() as db:
            db.exec_driver_sql("BEGIN IMMEDIATE")
            ref=load_run(db,pid,baseline)
            if gate_id is None:
                if expected_revision is not None:raise invalid()
                if db.exec_driver_sql("SELECT COUNT(*) FROM ai_eval_gates WHERE project_id=?",(pid,)).scalar()>=MAX_GATES:
                    raise invalid("Limite de Quality Gates atingido.")
                gate_id=uuid4().hex
                db.exec_driver_sql("INSERT INTO ai_eval_gates VALUES(?,?,?,?,?,?,?,?,?,?)",
                    (gate_id,pid,ref["dataset_id"],ref["revision"],baseline,title,1,encoded(policy),now(),actor))
            else:
                gate=load_gate(db,pid,gate_id)
                if type(expected_revision) is not int or expected_revision!=gate["revision"]:
                    raise EvalError("eval_conflict","Política alterada. Atualize o painel.")
                if gate["dataset_id"]!=ref["dataset_id"] or gate["dataset_revision"]!=ref["revision"]:
                    raise invalid("A revisão do dataset é fixa. Crie outro gate para uma revisão diferente.")
                if gate["revision"]>=10000:raise invalid("Limite de revisões atingido.")
                db.exec_driver_sql("""UPDATE ai_eval_gates SET baseline=?,title=?,revision=revision+1,policy=?,updated_at=?,actor=?
                    WHERE project_id=? AND id=?""",(baseline,title,encoded(policy),now(),actor,pid,gate_id))
            return load_gate(db,pid,gate_id)

    def evaluate(self,pid,gate_id,candidate,expected_revision,actor):
        integer(expected_revision,1,10000);integer(actor,1,2**63-1)
        with self.bind.begin() as db:
            db.exec_driver_sql("BEGIN IMMEDIATE")
            gate=load_gate(db,pid,gate_id)
            if gate["revision"]!=expected_revision:raise EvalError("eval_conflict","Política alterada. Atualize o painel.")
            if db.exec_driver_sql("SELECT COUNT(*) FROM ai_eval_gate_decisions WHERE project_id=?",(pid,)).scalar()>=MAX_DECISIONS:
                raise invalid("Limite de decisões atingido. Remova um dataset obsoleto para liberar espaço.")
            a,b=load_run(db,pid,gate["baseline"]),load_run(db,pid,candidate)
            report=decide(gate,a,b)
            report.update(id=uuid4().hex,created_at=now(),actor=actor)
            db.exec_driver_sql("INSERT INTO ai_eval_gate_decisions VALUES(?,?,?,?,?,?,?,?,?)",
                (report["id"],pid,gate_id,candidate,gate["revision"],report["created_at"],actor,report["outcome"],encoded(report)))
            return report

    def summary(self,pid,offset=0):
        integer(offset,0,MAX_DECISIONS)
        with self.bind.connect() as db:
            gates=[dict(r) for r in db.exec_driver_sql("SELECT * FROM ai_eval_gates WHERE project_id=? ORDER BY updated_at DESC,id",(pid,)).mappings()]
            for gate in gates:gate["policy"]=json.loads(gate["policy"])
            stats={r[0]:r[1] for r in db.exec_driver_sql("SELECT outcome,COUNT(*) FROM ai_eval_gate_decisions WHERE project_id=? GROUP BY outcome",(pid,))}
            rows=list(db.exec_driver_sql("SELECT report FROM ai_eval_gate_decisions WHERE project_id=? ORDER BY created_at DESC,id DESC LIMIT 51 OFFSET ?",(pid,offset)))
        return dict(gates=gates,summary={k:stats.get(k,0) for k in ("approved","review","blocked")},
            decisions=[json.loads(r[0]) for r in rows[:50]],next_offset=offset+50 if len(rows)>50 else None,defaults=DEFAULT_POLICY)
