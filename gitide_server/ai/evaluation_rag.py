"""Evaluation against actual, project-scoped Knowledge Engine retrieval.
Metrics use distinct relevant sources in the first K ranked chunks.
No source text or candidate output is persisted in evaluation reports.
"""
from hashlib import sha256
import json
import re
from .evaluation import EvalError, invalid, integer, shape, safe_text
from .knowledge import Knowledge, KnowledgeError, MAX_RESULTS
from .knowledge_vectors import VectorKnowledge, OpenAIEmbeddings
from .observability import observe_knowledge

KINDS=("rag_precision","rag_recall","rag_mrr","rag_citations")
METRICS=KINDS[:3]
CONTRACT=1
CITATION=re.compile(r"(?<![A-Za-z0-9_-])K-[a-fA-F0-9]{24}(?![A-Za-z0-9_-])")


def validate_expected(kind,value,secrets):
    shape(value,("k",) if kind=="rag_citations" else ("k","sources","minimum"))
    result={"k":integer(value["k"],1,MAX_RESULTS)}
    if kind in METRICS:
        sources=value["sources"]
        if not isinstance(sources,list) or not 1<=len(sources)<=50:
            raise invalid("Selecione de 1 a 50 fontes relevantes.")
        for sid in sources:
            if not re.fullmatch(r"[a-f0-9]{32}",safe_text(sid,secrets,32)):
                raise invalid("Identificador de fonte inválido.")
        if len(set(sources))!=len(sources):raise invalid("Fontes duplicadas.")
        result.update(sources=sorted(sources),minimum=integer(value["minimum"],1,100))
    return result


def validate_sources(bind,pid,spec):
    expected={sid for case in spec["cases"] for rule in case["rules"] if rule["kind"] in METRICS for sid in rule["expected"]["sources"]}
    if not expected:return
    with bind.connect() as db:
        actual={r[0] for r in db.exec_driver_sql("SELECT source_id FROM ai_knowledge_sources WHERE project_id=?",(pid,))}
    if not expected<=actual:raise invalid("Uma fonte esperada não pertence ao projeto ativo.")


def catalog(bind,pid,secrets=()):
    from .policy import redact
    try:
        rows=Knowledge(bind).list(pid)
        mode=VectorKnowledge(bind).status(pid)["mode"]
    except KnowledgeError as exc:raise EvalError(exc.code,str(exc)) from None
    return {"mode":mode,"sources":[{"id":r["source_id"],"path":r["relative_path"],"status":r["status"]}
        for r in rows if redact(r["relative_path"],secrets)==r["relative_path"]]}


def citation(pid,hit):
    return "K-"+sha256(json.dumps([pid,hit["source_id"],hit["revision"],hit["ordinal"],hit["chunk_hash"]]).encode("utf-8")).hexdigest()[:24]


def snapshot(bind,pid):
    # Fingerprint index metadata, not a filesystem snapshot or a guarantee of reproducibility.
    with bind.connect() as db:
        db.exec_driver_sql("BEGIN")
        sources=[list(r) for r in db.exec_driver_sql("""SELECT source_id,revision,enabled,content_hash,parser_version,chunk_count
            FROM ai_knowledge_sources WHERE project_id=? ORDER BY source_id""",(pid,))]
        vectors=[list(r) for r in db.exec_driver_sql("""SELECT c.source_id,c.ordinal,v.profile,v.chunk_hash
            FROM ai_knowledge_vectors v JOIN ai_knowledge_chunks c ON c.id=v.chunk_id
            WHERE c.project_id=? ORDER BY c.source_id,c.ordinal""",(pid,))]
    return sha256(json.dumps([sources,vectors],separators=(",",":")).encode()).hexdigest()


@observe_knowledge("retrieval")
def retrieve(bind,pid,query,k,mode,config,secrets):
    if mode=="lexical":
        return Knowledge(bind).search(pid,query,limit=k,secrets=secrets),{"mode":"lexical","provider_called":False}
    return VectorKnowledge(bind).search(pid,query,OpenAIEmbeddings(config),limit=k,secrets=secrets,expected_mode=mode)


def execute(bind,pid,spec,mode,config,secrets):
    cases=[c for c in spec["cases"] if any(r["kind"] in KINDS for r in c["rules"])]
    if mode not in ("lexical","semantic","hybrid"):raise invalid("Selecione o modo de recuperação do teste.")
    if len(cases)>(20 if mode=="lexical" else 5):raise invalid("Use até 20 casos RAG locais ou 5 casos com embeddings por execução.")
    for c in cases:
        if not c["input"].strip() or len(c["input"])>500 or not re.search(r"[^\W_]",c["input"]):
            raise invalid("Cada caso RAG requer uma consulta de 1 a 500 caracteres com termos de busca.")
    if mode!="lexical" and VectorKnowledge(bind).status(pid)["mode"]!=mode:
        raise invalid("O modo vetorial confirmado não corresponde à configuração do projeto.")
    before=snapshot(bind,pid);results={}
    for c in cases:
        k=max(r["expected"]["k"] for r in c["rules"] if r["kind"] in KINDS)
        try: hits,meta=retrieve(bind,pid,c["input"],k,mode,config,secrets)
        except KnowledgeError as exc:raise EvalError(exc.code,str(exc)) from None
        results[c["id"]]={"requested_mode":mode,"mode":meta["mode"],"provider_called":bool(meta["provider_called"]),
            "fallback":meta.get("fallback"),"hits":[{"source_id":h["source_id"],"revision":h["revision"],
                "ordinal":h["ordinal"],"chunk_hash":h["chunk_hash"],"citation":citation(pid,h)} for h in hits]}
    after=snapshot(bind,pid)
    if before!=after:raise EvalError("eval_conflict","O índice mudou durante a avaliação. Execute novamente após estabilizar o conhecimento.")
    return results,before


def aggregate(results):
    # Group by metric and cutoff. Fallback observations are reported separately,
    # never averaged into scores claimed for the requested retrieval mode.
    groups={}
    for case in results:
        retrieval=case.get("retrieval")
        if not retrieval:continue
        for rule in case["rules"]:
            if rule["kind"] not in KINDS:continue
            key=(rule["kind"],rule["k"])
            group=groups.setdefault(key,{"kind":key[0],"k":key[1],"sum":0,"observed":0,"fallbacks":0})
            if retrieval["fallback"] or retrieval["mode"]!=retrieval["requested_mode"]:
                group["fallbacks"]+=1
            else:
                group["sum"]+=rule["metric"];group["observed"]+=1
    return [dict(kind=g["kind"],k=g["k"],observations=g["observed"],fallbacks=g["fallbacks"],
                mean=g["sum"]//g["observed"] if g["observed"] else None) for _,g in sorted(groups.items())]


def assess(rule,output,retrieval):
    kind=rule["kind"];expected=rule["expected"];k=expected["k"];hits=retrieval["hits"][:k]
    if kind=="rag_citations":
        used=set(CITATION.findall(output["text"])) if output else set()
        allowed={h["citation"] for h in hits}
        metric=10000*len(used&allowed)//len(used) if used else 0
        passed=bool(used) and used<=allowed
        extra={"metric":metric,"k":k,"cited":len(used),"verified":len(used&allowed)}
    else:
        relevant=set(expected["sources"]);found={h["source_id"] for h in hits}&relevant
        first=next((i for i,h in enumerate(hits,1) if h["source_id"] in relevant),None)
        metric=(len(found)*10000//k if kind=="rag_precision" else
                len(found)*10000//len(relevant) if kind=="rag_recall" else 10000//first if first else 0)
        passed=metric>=expected["minimum"]*100
        extra={"metric":metric,"k":k,"relevant_found":len(found),"expected_count":len(relevant)}
    # Do not approve a vector evaluation using lexical fallback.
    if retrieval["fallback"] or retrieval["mode"]!=retrieval["requested_mode"]:
        passed=False;extra["reason"]="retrieval_fallback"
    return passed,extra
