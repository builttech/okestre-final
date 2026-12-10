"""Read-only benchmarks of persisted evaluation results."""
import pytest
from test_evaluation import corpus, rule
from gitide_server.ai import evaluation as e
from gitide_server.ai.evaluation_benchmark import benchmark, paired_metrics


def test_benchmark_regressions_and_tolerance(corpus):
    engine,s=corpus
    spec=dict(threshold=80,cases=[dict(id="a",name="Case",input="",rules=[
        rule("contains","yes",weight=90),rule("contains","extra",weight=10,required=False)])])
    ds=s.save(1,"Benchmark",spec,7)["dataset_id"]
    a=s.run(1,ds,1,"Baseline",{"a":{"text":"yes extra"}},7)
    b=s.run(1,ds,1,"Candidate",{"a":{"text":"yes"}},7)
    c=s.run(1,ds,1,"Failure",{"a":{"text":"no"}},7)
    assert a["passed"] and b["passed"] and not c["passed"]
    result=benchmark(s,1,a["id"],[b["id"],c["id"]])
    assert len(result["runs"])==3 and result["comparisons"][0]["regressions"]==1
    assert result["comparisons"][0]["delta"]==-1000
    assert result["comparisons"][0]["approval_losses"]==0
    assert result["comparisons"][1]["required_losses"]==1
    assert result["runs"][0]["duration_ms"]>=0
    assert result["runs"][0]["judge_cost_brl_micro"] is None
    relaxed=benchmark(s,1,a["id"],[b["id"],c["id"]],1000)
    assert relaxed["comparisons"][0]["regressions"]==0
    assert relaxed["comparisons"][1]["regressions"]==1
    with pytest.raises(e.EvalError):benchmark(s,2,a["id"],[b["id"]])
    with pytest.raises(e.EvalError):benchmark(s,1,a["id"],[b["id"],b["id"]])
    s.save(1,"Benchmark",spec,7,dataset_id=ds,expected_revision=1)
    d=s.run(1,ds,2,"New version",{},7)
    with pytest.raises(e.EvalError):benchmark(s,1,a["id"],[d["id"]])
    assert s.summary(1)["summary"]["runs"]==4


def test_paired_rag_metrics_ignore_fallback():
    def case(cid,value,fallback=None):
        return dict(case_id=cid,retrieval=dict(fallback=fallback,mode="lexical",requested_mode="lexical"),
            rules=[dict(index=0,kind="rag_recall",k=5,metric=value)])
    a=dict(results=[case("a",10000),case("b",0)])
    b=dict(results=[case("a",8000),case("b",10000,"vector_index_unavailable")])
    m=paired_metrics(a,b)[0]
    assert (m["paired"],m["before_count"],m["after_count"],m["delta"])==(1,2,1,-2000)


def test_brl_judge_cost(corpus):
    from gitide_server.ai.finops import Store as Finance
    engine,s=corpus
    spec=dict(threshold=80,cases=[dict(id="a",name="Case",input="",rules=[rule("contains","yes")])])
    ds=s.save(1,"Costs",spec,7)["dataset_id"]
    a=s.run(1,ds,1,"A",{},7);b=s.run(1,ds,1,"B",{},7)
    f=Finance(engine);f.rate(1,"judge-test","inference",1000000,2000000)
    f.configure_fx(1,5000000,7)
    entry=f.reserve(1,"synthetic-judge","evaluation","inference","judge-test")
    f.settle(entry,dict(input_tokens=100,output_tokens=20,total_tokens=120),True)
    with engine.begin() as db:
        db.exec_driver_sql("UPDATE ai_eval_runs SET judge_model='judge-test',judge_contract=1 WHERE project_id=1")
        db.exec_driver_sql("UPDATE ai_eval_runs SET judge_run_id='synthetic-judge' WHERE id=?",(b["id"],))
    result=benchmark(s,1,a["id"],[b["id"]])
    assert result["runs"][0]["judge_cost_brl_micro"] is None
    assert result["runs"][1]["judge_cost_brl_micro"]==700
    assert result["runs"][1]["judge_tokens"]==120
    assert not result["runs"][1]["embedding_cost_included"]
    assert result["runs"][1]["judge_cost_status"]=="estimated"
