"""Project-scoped deterministic evaluations of explicitly supplied test artifacts.
No inference, tool execution, arbitrary code, regex evaluation or output persistence.
"""
from datetime import datetime, timezone
from hashlib import sha256
from uuid import uuid4
from time import monotonic
import json
import unicodedata
import re

VERSION=1
MAX_CASES=50
MAX_RULES=8
MAX_TEXT=12000
MAX_DATASETS=50
MAX_VERSIONS=30
MAX_RUNS=500
MAX_PAYLOAD=512*1024
IDENT=re.compile(r"[A-Za-z0-9][A-Za-z0-9_-]{0,63}\Z")
KINDS=("exact","contains","not_contains","json_object","json_keys","reference_ids","tool_sequence","llm_judge","rag_precision","rag_recall","rag_mrr","rag_citations")
LABELS={"exact":"Correspondência exata","contains":"Contém texto","not_contains":"Não contém texto",
        "json_object":"Objeto JSON válido","json_keys":"Campos JSON obrigatórios",
        "reference_ids":"Referências esperadas","tool_sequence":"Sequência de ferramentas","llm_judge":"Rubrica semântica (IA)"}


class EvalError(ValueError):
    def __init__(self,code,message):
        super().__init__(message)
        self.code=code


def invalid(msg="Configuração de avaliação inválida."):
    return EvalError("eval_invalid",msg)


def now():
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds")


def install(db):
    db.exec_driver_sql("""CREATE TABLE ai_eval_datasets (
        id TEXT PRIMARY KEY, project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        title TEXT NOT NULL, created_at TEXT NOT NULL, UNIQUE(project_id,id))""")
    db.exec_driver_sql("""CREATE TABLE ai_eval_versions (
        project_id INTEGER NOT NULL, dataset_id TEXT NOT NULL, revision INTEGER NOT NULL,
        spec TEXT NOT NULL, digest TEXT NOT NULL, created_at TEXT NOT NULL, actor INTEGER NOT NULL,
        PRIMARY KEY(project_id,dataset_id,revision),
        FOREIGN KEY(project_id,dataset_id) REFERENCES ai_eval_datasets(project_id,id) ON DELETE CASCADE)""")
    db.exec_driver_sql("""CREATE TABLE ai_eval_runs (
        id TEXT PRIMARY KEY, project_id INTEGER NOT NULL, dataset_id TEXT NOT NULL, revision INTEGER NOT NULL,
        label TEXT NOT NULL, engine_version INTEGER NOT NULL, created_at TEXT NOT NULL, actor INTEGER NOT NULL,
        score INTEGER NOT NULL, passed INTEGER NOT NULL, case_count INTEGER NOT NULL, passed_cases INTEGER NOT NULL,
        results TEXT NOT NULL,
        FOREIGN KEY(project_id,dataset_id,revision) REFERENCES ai_eval_versions(project_id,dataset_id,revision) ON DELETE CASCADE)""")
    db.exec_driver_sql("CREATE INDEX ix_eval_runs_project ON ai_eval_runs(project_id,created_at,id)")


def encoded(value):
    try:
        raw=json.dumps(value,ensure_ascii=False,allow_nan=False,separators=(",",":"),sort_keys=True)
        if len(raw.encode("utf-8"))>MAX_PAYLOAD:raise invalid("Dados excedem 512 KiB.")
        return raw
    except (TypeError,ValueError,UnicodeError,RecursionError) as exc:
        if isinstance(exc,EvalError):raise
        raise invalid() from None


def safe_text(value,secrets=(),maximum=MAX_TEXT,empty=False):
    from .policy import redact
    if not isinstance(value,str) or len(value)>maximum or (not empty and not value.strip()):
        raise invalid("Texto inválido ou acima do limite.")
    if redact(value,secrets)!=value:
        raise invalid("Remova credenciais e segredos dos dados de avaliação.")
    return value


def ident(value):
    if not isinstance(value,str) or not IDENT.fullmatch(value):raise invalid("Identificador inválido.")
    return value


def integer(value,lo,hi):
    if type(value) is not int or not lo<=value<=hi:raise invalid("Número fora dos limites.")
    return value


def shape(obj,required,optional=()):
    if not isinstance(obj,dict) or not set(required)<=set(obj) or set(obj)-set(required)-set(optional):
        raise invalid("Campos de avaliação inválidos.")


def strings(value,secrets,maximum=40):
    if not isinstance(value,list) or not 1<=len(value)<=maximum:raise invalid("Lista de critérios inválida.")
    result=[safe_text(v,secrets,200) for v in value]
    return result


def validate_spec(spec,secrets=()):
    encoded(spec)
    shape(spec,("threshold","cases"))
    threshold=integer(spec["threshold"],1,100)
    cases=spec["cases"]
    if not isinstance(cases,list) or not 1<=len(cases)<=MAX_CASES:raise invalid("Use de 1 a 50 casos.")
    seen=set();clean=[]
    for case in cases:
        shape(case,("id","name","input","rules"))
        cid=ident(safe_text(case["id"],secrets,64))
        if cid in seen:raise invalid("Identificador de caso duplicado.")
        seen.add(cid)
        rules=case["rules"]
        if not isinstance(rules,list) or not 1<=len(rules)<=MAX_RULES:raise invalid("Use de 1 a 8 critérios por caso.")
        clean_rules=[]
        for rule in rules:
            shape(rule,("kind","weight","required"),("expected",))
            kind=rule["kind"]
            if kind not in KINDS or type(rule["required"]) is not bool:raise invalid("Critério inválido.")
            expected=rule.get("expected")
            if kind in ("exact","contains","not_contains"):
                expected=safe_text(expected,secrets,empty=kind=="exact")
            elif kind.startswith("rag_"):
                from .evaluation_rag import validate_expected
                expected=validate_expected(kind,expected,secrets)
            elif kind=="llm_judge":
                expected=safe_text(expected,secrets,2000)
            elif kind in ("json_keys","reference_ids","tool_sequence"):
                expected=strings(expected,secrets)
                if kind!="tool_sequence" and len(set(expected))!=len(expected):raise invalid("Valores esperados duplicados.")
            elif expected is not None:raise invalid("Este critério não aceita valor esperado.")
            clean_rules.append(dict(kind=kind,weight=integer(rule["weight"],1,100),required=rule["required"],expected=expected))
        clean.append(dict(id=cid,name=safe_text(case["name"],secrets,120),input=safe_text(case["input"],secrets,empty=True),rules=clean_rules))
    return dict(threshold=threshold,cases=clean)


def json_object(text):
    def unique(pairs):
        result={}
        for key,value in pairs:
            if key in result:raise ValueError()
            result[key]=value
        return result
    try:
        value=json.loads(text,object_pairs_hook=unique,parse_constant=lambda x:(_ for _ in ()).throw(ValueError()))
        return value if isinstance(value,dict) else None
    except (ValueError,RecursionError):return None


def validate_outputs(outputs,secrets=()):
    encoded(outputs)
    if not isinstance(outputs,dict) or len(outputs)>MAX_CASES:raise invalid("Resultados inválidos.")
    for key,value in outputs.items():
        ident(key)
        shape(value,("text",),("references","tools"))
        safe_text(value["text"],secrets,empty=True)
        for name in ("references","tools"):
            if name in value:
                vals=value[name]
                if not isinstance(vals,list) or len(vals)>100:raise invalid("Evidência inválida.")
                for val in vals:safe_text(val,secrets,200)
    return outputs


def check(rule,output):
    if output is None:return False
    kind=rule["kind"];expected=rule["expected"];body=output["text"]
    normalize=lambda x:unicodedata.normalize("NFC",x).replace("\r\n","\n")
    if kind=="exact":return normalize(body)==normalize(expected)
    if kind=="contains":return normalize(expected) in normalize(body)
    if kind=="not_contains":return normalize(expected) not in normalize(body)
    if kind=="json_object":return json_object(body) is not None
    if kind=="json_keys":
        obj=json_object(body)
        return obj is not None and all(k in obj for k in expected)
    if kind=="reference_ids":return set(expected)<=set(output.get("references",[]))
    if kind=="tool_sequence":return expected==output.get("tools",[])
    return False


def evaluate(spec,outputs,verdicts=None,retrievals=None):
    verdicts=verdicts or {};retrievals=retrievals or {}
    if set(outputs)-{c["id"] for c in spec["cases"]}:raise invalid("Resultado pertence a um caso desconhecido.")
    results=[];passed_cases=0;earned=possible=0
    for case in spec["cases"]:
        output=outputs.get(case["id"])
        rules=[];got=total=0;mandatory=True
        for i,rule in enumerate(case["rules"]):
            extra={}
            if rule["kind"].startswith("rag_"):
                from .evaluation_rag import assess
                if case["id"] not in retrievals:raise invalid("Recuperação RAG ausente.")
                passed,extra=assess(rule,output,retrievals[case["id"]])
            elif rule["kind"]=="llm_judge":
                if output is None:passed=False;extra={"reason":"missing_output"}
                else:
                    verdict=verdicts.get(case["id"]+":"+str(i))
                    if verdict is None:raise invalid("Critério de IA sem veredito.")
                    passed=verdict["passed"];extra={"reason":verdict["reason"]}
            else:passed=check(rule,output)
            weight=rule["weight"];total+=weight;got+=weight if passed else 0
            if rule["required"] and not passed:mandatory=False
            rules.append(dict(index=i,kind=rule["kind"],weight=weight,required=rule["required"],passed=passed,**extra))
        score=got*10000//total
        needs_output=any(r["kind"] not in ("rag_precision","rag_recall","rag_mrr") for r in case["rules"])
        missing=needs_output and output is None
        retrieval=retrievals.get(case["id"])
        fallback=bool(retrieval and retrieval["fallback"])
        passed=not missing and not fallback and mandatory and got*100>=spec["threshold"]*total
        passed_cases+=int(passed);earned+=got;possible+=total
        results.append(dict(case_id=case["id"],name=case["name"],score=score,passed=passed,missing=missing,rules=rules,
            **({"retrieval":retrieval} if retrieval is not None else {})))
    return dict(score=earned*10000//possible,passed=passed_cases==len(results),case_count=len(results),passed_cases=passed_cases,results=results)


class Store:
    def __init__(self,bind):self.bind=bind

    def save(self,pid,title,spec,actor,*,dataset_id=None,expected_revision=None,secrets=()):
        title=safe_text(title,secrets,120);spec=validate_spec(spec,secrets)
        from .evaluation_rag import validate_sources
        validate_sources(self.bind,pid,spec)
        raw=encoded(spec);digest=sha256(raw.encode()).hexdigest()
        integer(actor,1,2**63-1)
        with self.bind.begin() as db:
            db.exec_driver_sql("BEGIN IMMEDIATE")
            stored=db.exec_driver_sql("SELECT COALESCE(SUM(length(CAST(spec AS BLOB))),0) FROM ai_eval_versions WHERE project_id=?",(pid,)).scalar()
            if stored+len(raw.encode("utf-8"))>32*1024*1024:raise invalid("Limite de armazenamento de datasets atingido.")
            if dataset_id is None:
                if expected_revision is not None:raise invalid()
                if db.exec_driver_sql("SELECT COUNT(*) FROM ai_eval_datasets WHERE project_id=?",(pid,)).scalar()>=MAX_DATASETS:
                    raise invalid("Limite de datasets atingido.")
                dataset_id=uuid4().hex
                db.exec_driver_sql("INSERT INTO ai_eval_datasets VALUES(?,?,?,?)",(dataset_id,pid,title,now()))
                revision=1
            else:
                current=db.exec_driver_sql("SELECT MAX(revision) FROM ai_eval_versions WHERE project_id=? AND dataset_id=?",(pid,dataset_id)).scalar()
                if current is None:raise EvalError("eval_missing","Dataset não encontrado.")
                if type(expected_revision) is not int or expected_revision!=current:raise EvalError("eval_conflict","Versão alterada. Atualize o dataset.")
                if current>=MAX_VERSIONS:raise invalid("Limite de versões atingido.")
                # Dataset identity and title are immutable; edit the test specification by revision.
                existing=db.exec_driver_sql("SELECT title FROM ai_eval_datasets WHERE project_id=? AND id=?",(pid,dataset_id)).scalar()
                if existing!=title:raise invalid("O título do dataset é imutável.")
                revision=current+1
            db.exec_driver_sql("INSERT INTO ai_eval_versions VALUES(?,?,?,?,?,?,?)",(pid,dataset_id,revision,raw,digest,now(),actor))
        return dict(dataset_id=dataset_id,revision=revision,digest=digest)

    def version(self,pid,dataset_id,revision=None):
        with self.bind.connect() as db:
            row=db.exec_driver_sql("""SELECT v.*,d.title FROM ai_eval_versions v JOIN ai_eval_datasets d ON d.project_id=v.project_id AND d.id=v.dataset_id
                WHERE v.project_id=? AND v.dataset_id=? AND (? IS NULL OR revision=?) ORDER BY revision DESC LIMIT 1""",(pid,dataset_id,revision,revision)).mappings().first()
        if not row:raise EvalError("eval_missing","Dataset ou versão não encontrado.")
        out=dict(row);out["spec"]=json.loads(out["spec"]);return out

    def run(self,pid,dataset_id,revision,label,outputs,actor,*,secrets=(),judge_config=None,judge_model=None,rag_mode=None,rag_config=None):
        started=monotonic()
        integer(revision,1,MAX_VERSIONS);integer(actor,1,2**63-1)
        label=safe_text(label,secrets,120);validate_outputs(outputs,secrets)
        version=self.version(pid,dataset_id,revision);spec=version["spec"]
        # Validate all supplied data and capacity before any billable call.
        validate_spec(spec,secrets)
        if set(outputs)-{c["id"] for c in spec["cases"]}:raise invalid("Resultado pertence a um caso desconhecido.")
        with self.bind.connect() as db:
            if db.exec_driver_sql("SELECT COUNT(*) FROM ai_eval_runs WHERE project_id=?",(pid,)).scalar()>=MAX_RUNS:
                raise invalid("Limite de execuções atingido.")
        has_judge=any(r["kind"]=="llm_judge" for c in spec["cases"] for r in c["rules"])
        has_rag=any(r["kind"].startswith("rag_") for c in spec["cases"] for r in c["rules"])
        meta={"model":None,"run_id":None,"contract":None};verdicts={};retrievals={};index_digest=None;rag_contract=None
        if has_judge:
            if judge_config is None or not judge_model:raise invalid("Autorize explicitamente a avaliação por IA e confirme o modelo.")
            from .evaluation_judge import judge,plan,model_info
            plan(spec,outputs)
            info=model_info(judge_config)
            if not info["available"] or info["model"]!=judge_model:raise invalid("Confirme o modelo avaliador atual.")
        elif judge_model is not None:raise invalid("Este dataset não possui critérios de IA.")
        if has_rag:
            from .evaluation_rag import execute,CONTRACT
            if rag_mode is None:rag_mode="lexical"
            if rag_mode!="lexical" and rag_config is None:raise invalid("Autorize explicitamente a busca por embeddings.")
            retrievals,index_digest=execute(self.bind,pid,spec,rag_mode,rag_config,secrets)
            rag_contract=CONTRACT
        elif rag_mode is not None:raise invalid("Este dataset não possui critérios RAG.")
        if has_judge:
            verdicts,meta=judge(self.bind,pid,spec,outputs,judge_config,judge_model)
        result=evaluate(spec,outputs,verdicts,retrievals)
        rid=uuid4().hex
        with self.bind.begin() as db:
            db.exec_driver_sql("BEGIN IMMEDIATE")
            if not db.exec_driver_sql("SELECT 1 FROM ai_eval_versions WHERE project_id=? AND dataset_id=? AND revision=?",(pid,dataset_id,revision)).scalar():
                raise EvalError("eval_missing","Dataset ou versão não encontrado.")
            if db.exec_driver_sql("SELECT COUNT(*) FROM ai_eval_runs WHERE project_id=?",(pid,)).scalar()>=MAX_RUNS:
                raise invalid("Limite de execuções atingido. Remova um dataset obsoleto antes de continuar.")
            db.exec_driver_sql("""INSERT INTO ai_eval_runs(id,project_id,dataset_id,revision,label,engine_version,created_at,actor,score,passed,case_count,passed_cases,results,judge_model,judge_run_id,judge_contract,rag_mode,rag_index_digest,rag_contract,duration_ms)
                VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                (rid,pid,dataset_id,revision,label,VERSION,now(),actor,result["score"],int(result["passed"]),result["case_count"],result["passed_cases"],encoded(result["results"]),meta["model"],meta["run_id"],meta["contract"],rag_mode,index_digest,rag_contract,max(0,int((monotonic()-started)*1000))))
        return self.detail(pid,rid)

    def detail(self,pid,rid):
        with self.bind.connect() as db:
            row=db.exec_driver_sql("SELECT * FROM ai_eval_runs WHERE project_id=? AND id=?",(pid,rid)).mappings().first()
        if not row:raise EvalError("eval_missing","Execução não encontrada.")
        out=dict(row);out["passed"]=bool(out["passed"]);out["results"]=json.loads(out["results"])
        if out["rag_mode"]:
            from .evaluation_rag import aggregate
            out["rag_metrics"]=aggregate(out["results"])
        return out

    def compare(self,pid,baseline,candidate):
        a,b=self.detail(pid,baseline),self.detail(pid,candidate)
        if (a["dataset_id"],a["revision"],a["engine_version"])!=(b["dataset_id"],b["revision"],b["engine_version"]):
            raise invalid("Compare execuções da mesma versão de dataset e avaliador.")
        if (a["judge_model"],a["judge_contract"])!=(b["judge_model"],b["judge_contract"]):
            raise invalid("Compare avaliações com o mesmo modelo e contrato de julgamento.")
        if a["rag_contract"]!=b["rag_contract"]:raise invalid("Compare avaliações com o mesmo contrato RAG.")
        old={r["case_id"]:r for r in a["results"]}
        changes=[dict(case_id=r["case_id"],name=r.get("name",r["case_id"]),delta=r["score"]-old[r["case_id"]]["score"],before=old[r["case_id"]]["passed"],after=r["passed"]) for r in b["results"]]
        metrics=[]
        previous={(r["kind"],r["k"]):r for r in a.get("rag_metrics",[])}
        for r in b.get("rag_metrics",[]):
            old_metric=previous.get((r["kind"],r["k"]),{})
            old_mean=old_metric.get("mean");new_mean=r["mean"]
            metrics.append(dict(kind=r["kind"],k=r["k"],before=old_mean,after=new_mean,
                delta=new_mean-old_mean if old_mean is not None and new_mean is not None else None,
                before_observations=old_metric.get("observations",0),after_observations=r["observations"],
                before_fallbacks=old_metric.get("fallbacks",0),after_fallbacks=r["fallbacks"]))
        return dict(baseline=baseline,candidate=candidate,rag_baseline=a["rag_mode"],rag_candidate=b["rag_mode"],rag_metrics=metrics,
            index_changed=a["rag_index_digest"]!=b["rag_index_digest"],delta=b["score"]-a["score"],regressions=sum(c["before"] and not c["after"] for c in changes),improvements=sum(not c["before"] and c["after"] for c in changes),changes=changes)

    def summary(self,pid,offset=0):
        integer(offset,0,MAX_RUNS)
        with self.bind.connect() as db:
            datasets=[dict(r) for r in db.exec_driver_sql("""SELECT d.id,d.title,d.created_at,MAX(v.revision) AS revision FROM ai_eval_datasets d
                JOIN ai_eval_versions v ON v.project_id=d.project_id AND v.dataset_id=d.id WHERE d.project_id=? GROUP BY d.id ORDER BY d.created_at DESC""",(pid,)).mappings()]
            stats=dict(db.exec_driver_sql("""SELECT COUNT(*) AS runs,COALESCE(SUM(passed),0) AS passed,
                CAST(AVG(score) AS INTEGER) AS avg_score FROM ai_eval_runs WHERE project_id=?""",(pid,)).mappings().one())
            runs=[dict(r) for r in db.exec_driver_sql("""SELECT r.id,r.dataset_id,r.revision,r.label,r.created_at,r.score,r.passed,r.case_count,r.passed_cases,r.judge_model,r.rag_mode,d.title
                FROM ai_eval_runs r JOIN ai_eval_datasets d ON d.project_id=r.project_id AND d.id=r.dataset_id
                WHERE r.project_id=? ORDER BY r.created_at DESC,r.id DESC LIMIT 51 OFFSET ?""",(pid,offset)).mappings()]
        return dict(datasets=datasets,summary=stats,runs=runs[:50],next_offset=offset+50 if len(runs)>50 else None,engine_version=VERSION)

    def delete(self,pid,dataset_id):
        with self.bind.begin() as db:
            db.exec_driver_sql("BEGIN IMMEDIATE")
            if db.exec_driver_sql("DELETE FROM ai_eval_datasets WHERE project_id=? AND id=?",(pid,dataset_id)).rowcount!=1:
                raise EvalError("eval_missing","Dataset não encontrado.")
        return {"deleted":True}
