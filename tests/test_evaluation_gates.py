"""Quality gates: versioned policies, durable decisions and scope."""
import pytest
from test_evaluation import corpus, rule
from gitide_server.ai import evaluation as e
from gitide_server.ai.evaluation_gates import Store, DEFAULT_POLICY


def test_gate_outcomes_and_revision(corpus):
    engine,s=corpus
    spec=dict(threshold=80,cases=[dict(id="a",name="Case",input="",rules=[
        rule("contains","yes",weight=90),rule("contains","extra",weight=10,required=False)])])
    ds=s.save(1,"Quality",spec,7)["dataset_id"]
    a=s.run(1,ds,1,"Baseline",{"a":{"text":"yes extra"}},7)
    b=s.run(1,ds,1,"Candidate",{"a":{"text":"yes"}},7)
    c=s.run(1,ds,1,"Complete",{"a":{"text":"yes extra"}},7)
    missing=s.run(1,ds,1,"Missing",{},7)
    gates=Store(engine)
    g=gates.save(1,"Policy",a["id"],DEFAULT_POLICY,7)
    assert gates.evaluate(1,g["id"],c["id"],1,7)["outcome"]=="approved"
    result=gates.evaluate(1,g["id"],b["id"],1,7)
    assert result["outcome"]=="blocked" and result["regressions"]==1
    assert result["score"]==9000 and result["pass_rate"]==10000
    policy=dict(DEFAULT_POLICY,block_regressions=False)
    g=gates.save(1,"Policy",a["id"],policy,7,gate_id=g["id"],expected_revision=1)
    assert g["revision"]==2
    assert gates.evaluate(1,g["id"],b["id"],2,7)["outcome"]=="review"
    with pytest.raises(e.EvalError) as exc:gates.evaluate(1,g["id"],b["id"],1,7)
    assert exc.value.code=="eval_conflict"
    assert gates.evaluate(1,g["id"],missing["id"],2,7)["outcome"]=="blocked"
    history=gates.summary(1)
    assert history["summary"]==dict(approved=1,review=1,blocked=2)
    assert next(d for d in history["decisions"] if d["id"]==result["id"])["policy"]["block_regressions"] is True
    assert gates.summary(2)["gates"]==[]
    with pytest.raises(e.EvalError):gates.evaluate(2,g["id"],b["id"],2,7)
    with pytest.raises(e.EvalError):gates.save(2,"Bad",a["id"],DEFAULT_POLICY,7)
    with pytest.raises(e.EvalError):gates.evaluate(1,g["id"],a["id"],2,7)
    with pytest.raises(e.EvalError):gates.save(1,"Bad",a["id"],dict(DEFAULT_POLICY,block_required=1),7)
    s.save(1,"Quality",spec,7,dataset_id=ds,expected_revision=1)
    newer=s.run(1,ds,2,"New",{},7)
    with pytest.raises(e.EvalError):gates.evaluate(1,g["id"],newer["id"],2,7)
    with pytest.raises(e.EvalError):gates.save(1,"Policy",newer["id"],policy,7,gate_id=g["id"],expected_revision=2)
    s.delete(1,ds)
    assert gates.summary(1)["decisions"]==[] and gates.summary(1)["gates"]==[]
    with engine.connect() as db:assert not db.exec_driver_sql("PRAGMA foreign_key_check").all()


def test_gate_rag_and_judge_warnings(corpus):
    from gitide_server.ai.evaluation_gates import decide
    engine,s=corpus
    spec=dict(threshold=80,cases=[dict(id="a",name="Case",input="",rules=[rule("contains","yes")])])
    ds=s.save(1,"Quality",spec,7)["dataset_id"]
    a=s.run(1,ds,1,"A",{"a":{"text":"yes"}},7)
    b=s.run(1,ds,1,"B",{"a":{"text":"yes"}},7)
    g=Store(engine).save(1,"P",a["id"],DEFAULT_POLICY,7)
    a["judge_model"]=b["judge_model"]="test-model"
    assert decide(g,a,b)["outcome"]=="review"
    a["rag_index_digest"]="old";b["rag_index_digest"]="new"
    assert decide(g,a,b)["outcome"]=="blocked"
    g["policy"]=dict(DEFAULT_POLICY,block_index_change=False)
    assert decide(g,a,b)["outcome"]=="review"
