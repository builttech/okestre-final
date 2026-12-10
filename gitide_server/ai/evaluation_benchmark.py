"""Read-only paired benchmark of recorded evaluation runs.
No model, tool, or retrieval calls. Cost coverage is judge inference only.
"""
from .evaluation import EvalError, invalid, integer, ident
from .finops import fx_reference

MAX_CANDIDATES=9
CONTRACT=1


def compatible(a,b):
    keys=("dataset_id","revision","engine_version","judge_model","judge_contract","rag_contract")
    return all(a[k]==b[k] for k in keys)


def paired_metrics(a,b):
    def observations(run):
        result={}
        for case in run["results"]:
            retrieval=case.get("retrieval")
            if not retrieval or retrieval["fallback"] or retrieval["mode"]!=retrieval["requested_mode"]:continue
            for rule in case["rules"]:
                if "metric" in rule:
                    result[(case["case_id"],rule["index"],rule["kind"],rule["k"])]=rule["metric"]
        return result
    old,new=observations(a),observations(b)
    groups={}
    for key in old.keys()|new.keys():
        group=groups.setdefault(key[2:],{"before_count":0,"after_count":0,"paired":0,"before_sum":0,"after_sum":0})
        group["before_count"]+=int(key in old);group["after_count"]+=int(key in new)
        if key in old and key in new:
            group["paired"]+=1;group["before_sum"]+=old[key];group["after_sum"]+=new[key]
    result=[]
    for (kind,k),g in sorted(groups.items()):
        n=g["paired"]
        result.append(dict(kind=kind,k=k,paired=n,before_count=g["before_count"],after_count=g["after_count"],
            before=g["before_sum"]//n if n else None,after=g["after_sum"]//n if n else None,
            delta=(g["after_sum"]-g["before_sum"])//n if n else None))
    return result


def comparison(a,b,tolerance):
    old={c["case_id"]:c for c in a["results"]}
    if set(old)!={c["case_id"] for c in b["results"]}:raise invalid("Casos incompatíveis.")
    changes=[]
    for case in b["results"]:
        prev=old[case["case_id"]]
        if len(prev["rules"])!=len(case["rules"]):raise invalid("Critérios incompatíveis.")
        rules=[]
        for x,y in zip(prev["rules"],case["rules"]):
            if (x["index"],x["kind"],x["weight"],x["required"])!=(y["index"],y["kind"],y["weight"],y["required"]):
                raise invalid("Critérios incompatíveis.")
            if x["passed"]!=y["passed"]:
                rules.append(dict(index=y["index"],kind=y["kind"],required=y["required"],before=x["passed"],after=y["passed"]))
        delta=case["score"]-prev["score"]
        lost=prev["passed"] and not case["passed"]
        required_lost=any(r["required"] and r["before"] and not r["after"] for r in rules)
        regression=lost or required_lost or delta < -tolerance
        changes.append(dict(case_id=case["case_id"],name=case.get("name",case["case_id"]),before=prev["score"],after=case["score"],
            delta=delta,before_passed=prev["passed"],after_passed=case["passed"],regression=regression,
            approval_lost=lost,required_lost=required_lost,rule_changes=rules))
    index_changed=a["rag_index_digest"]!=b["rag_index_digest"]
    warnings=[]
    if index_changed:warnings.append("index_changed")
    if a["judge_model"]:warnings.append("probabilistic_judge")
    if a["rag_mode"]!=b["rag_mode"]:warnings.append("retrieval_mode_changed")
    if any(c.get("retrieval",{}).get("fallback") for run in (a,b) for c in run["results"]):warnings.append("retrieval_fallback")
    return dict(run_id=b["id"],delta=b["score"]-a["score"],regressions=sum(c["regression"] for c in changes),
        approval_losses=sum(c["approval_lost"] for c in changes),required_losses=sum(c["required_lost"] for c in changes),
        improvements=sum(not c["before_passed"] and c["after_passed"] for c in changes),
        score_improvements=sum(c["delta"]>tolerance for c in changes),warnings=warnings,
        paired_rag_metrics=paired_metrics(a,b),changes=changes)


def measure(db,pid,run,fx):
    judge=run["judge_run_id"]
    ledger=[]
    if judge:
        ledger=list(db.exec_driver_sql("""SELECT status,amount,total_tokens FROM ai_finops_ledger
            WHERE project_id=? AND run_id=? AND operation='evaluation' AND kind='inference'""",(pid,judge)).mappings())
    # Never infer a zero cost for an absent ledger or unknown provider usage.
    amount=sum(r["amount"] for r in ledger) if ledger and all(r["amount"] is not None and r["status"] in ("estimated","reconciled") for r in ledger) else None
    tokens=sum(r["total_tokens"] for r in ledger) if ledger and all(r["total_tokens"] is not None for r in ledger) else None
    rate=fx["brl_per_usd"] if fx else None
    brl=(amount*rate+500000)//1000000 if amount is not None and rate is not None else None
    return dict(id=run["id"],label=run["label"],created_at=run["created_at"],score=run["score"],passed=run["passed"],
        case_count=run["case_count"],passed_cases=run["passed_cases"],rag_mode=run["rag_mode"],judge_model=run["judge_model"],
        duration_ms=run["duration_ms"],judge_tokens=tokens,judge_cost_brl_micro=brl,
        judge_cost_status="reconciled" if amount is not None and all(r["status"]=="reconciled" for r in ledger) else
        "estimated" if amount is not None else "unknown" if judge else "not_called",
        embedding_cost_included=False)


def benchmark(store,pid,baseline,candidates,tolerance=0):
    ident(baseline);integer(tolerance,0,10000)
    if not isinstance(candidates,list) or not 1<=len(candidates)<=MAX_CANDIDATES:raise invalid("Selecione de 1 a 9 candidatas.")
    for rid in candidates:ident(rid)
    if baseline in candidates or len(set(candidates))!=len(candidates):raise invalid("Selecione execuções distintas.")
    # One read transaction for all run results and associated financial metadata.
    import json
    with store.bind.connect() as db:
        db.exec_driver_sql("BEGIN")
        runs=[]
        for rid in [baseline,*candidates]:
            row=db.exec_driver_sql("SELECT * FROM ai_eval_runs WHERE project_id=? AND id=?",(pid,rid)).mappings().first()
            if not row:raise EvalError("eval_missing","Execução não encontrada neste projeto.")
            run=dict(row);run["passed"]=bool(run["passed"]);run["results"]=json.loads(run["results"]);runs.append(run)
        ref=runs[0]
        if any(not compatible(ref,r) for r in runs[1:]):raise invalid("Use a mesma revisão de dataset, versão de avaliador e contrato/modelo de julgamento.")
        fx=fx_reference(db,pid)
        measurements=[measure(db,pid,r,fx) for r in runs]
        title=db.exec_driver_sql("SELECT title FROM ai_eval_datasets WHERE project_id=? AND id=?",(pid,ref["dataset_id"])).scalar()
    return dict(contract=CONTRACT,dataset_id=ref["dataset_id"],dataset_title=title,revision=ref["revision"],
        engine_version=ref["engine_version"],baseline=baseline,tolerance=tolerance,fx=fx,
        runs=measurements,comparisons=[comparison(ref,r,tolerance) for r in runs[1:]])
