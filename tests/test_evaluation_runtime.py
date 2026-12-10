"""Actual runtime text quality checks, pinned bindings and fail-closed advancement."""
import asyncio
import json
import pytest
from test_evaluation import corpus, rule
from test_workflow_execution import graph
from gitide_server.ai import evaluation as e, evaluation_gates as g, evaluation_runtime as r, gateway
from gitide_server import agentflow as af, workflow_execution as wf
from okestre_desktop.builder_gateway import BuilderGateway


def setup(corpus,target,node=None):
    engine,s=corpus
    spec=dict(threshold=100,cases=[dict(id="a",name="Final",input="",rules=[rule("contains","READY")])])
    dataset=s.save(1,"Runtime",spec,7)["dataset_id"]
    baseline=s.run(1,dataset,1,"Baseline",{"a":{"text":"READY"}},7)
    gate=g.Store(engine).save(1,"Runtime gate",baseline["id"],g.DEFAULT_POLICY,7)
    quality=r.Store(engine)
    binding=quality.configure(1,target,gate["id"],1,node,0,7)
    return quality,binding,gate,dataset


def test_runtime_binding_and_provenance(corpus):
    engine,s=corpus
    quality,binding,gate,dataset=setup(corpus,"agentflow","n_yes")
    assert quality.snapshot(1,"agentflow")==binding
    assert quality.check(1,"agentflow",binding,"run", "no",node_id="n_no",actor=7) is None
    d=quality.check(1,"agentflow",binding,"run","READY actual content",node_id="n_yes",actor=7)
    assert d["outcome"]=="approved" and d["runtime"]["node_id"]=="n_yes"
    assert "actual content" not in json.dumps(d) and "actual content" not in json.dumps(s.detail(1,d["candidate"]))
    assert quality.check(1,"agentflow",binding,"run2","NOT APPROVED",node_id="n_yes",actor=7)["outcome"]=="blocked"
    with pytest.raises(e.EvalError):quality.check(1,"agentflow",binding,"run3","x"*12001,node_id="n_yes",actor=7)
    with pytest.raises(e.EvalError):quality.configure(2,"agentflow",gate["id"],1,None,0,7)
    with pytest.raises(e.EvalError):quality.configure(1,"builder",gate["id"],1,"n_yes",0,7)
    with pytest.raises(e.EvalError):quality.check(2,"agentflow",binding,"run4","READY",node_id="n_yes",actor=7)
    updated=g.Store(engine).save(1,"Runtime gate",gate["baseline"],g.DEFAULT_POLICY,7,gate_id=gate["id"],expected_revision=1)
    assert updated["revision"]==2
    with pytest.raises(e.EvalError):quality.snapshot(1,"agentflow")
    with pytest.raises(e.EvalError):quality.check(1,"agentflow",binding,"run4","READY",node_id="n_yes",actor=7)
    newer=quality.configure(1,"agentflow",gate["id"],2,"n_yes",1,7)
    with pytest.raises(e.EvalError):quality.check(1,"agentflow",binding,"run5","READY",node_id="n_yes",actor=7)
    s.delete(1,dataset)
    with pytest.raises(e.EvalError):quality.snapshot(1,"agentflow")
    disabled=quality.configure(1,"agentflow",None,None,None,newer["revision"],7)
    assert quality.check(1,"agentflow",disabled,"run6",None,node_id="n_yes",actor=7) is None
    with engine.connect() as db:assert not db.exec_driver_sql("PRAGMA foreign_key_check").all()


def test_agentflow_gate_blocks_next_stage_and_resume(corpus,tmp_path):
    quality,binding,gate,_=setup(corpus,"agentflow","n_yes")
    config={"provider":"codex-cli","enabled_tools":["read_file","write_file"]}
    store=wf.Store(tmp_path,1,7,"secret");flow=graph();calls=[]
    async def stage(*args):
        calls.append(1)
        yield 'data: '+json.dumps({"type":"final","content":"not ready"})+'\n\n'
    def check(pinned,rid,node,final):
        return quality.check(1,"agentflow",pinned,rid,final,node_id=node,actor=7)
    row=af.begin(store,flow,"sim",config,quality_binding=binding)
    asyncio.run(af.execute(store,flow,row,config,stage,quality_check=check))
    assert row["status"]=="interrupted" and row["quality_stop"] and row["current"]=="n_yes"
    assert len(calls)==1 and row["quality_decisions"]["n_yes"]["outcome"]=="blocked"
    assert "n_yes" not in row["outputs"]
    assert store.load(row["id"])["quality_stop"]
    for action in ("resume","approve"):
        with pytest.raises(wf.wf.WorkflowError):af.begin(store,flow,"sim",config,row["id"],action,quality_binding=binding)
    async def good(*args):
        yield 'data: {"type":"final","content":"READY"}\n\n'
    row=af.begin(store,flow,"sim",config,quality_binding=binding)
    asyncio.run(af.execute(store,flow,row,config,good,quality_check=check))
    assert row["status"]=="waiting_approval" and row["quality_decisions"]["n_yes"]["outcome"]=="approved"
    row=af.begin(store,flow,"sim",config,row["id"],"approve",quality_binding=binding)
    asyncio.run(af.execute(store,flow,row,config,good,quality_check=check))
    assert row["status"]=="completed"


def test_builder_finish_rejects_actual_output(corpus,monkeypatch):
    engine,s=corpus
    quality,binding,gate,_=setup(corpus,"builder")
    monkeypatch.setattr(gateway,"ADMISSION",gateway.Admission(2,1))
    cfg=lambda:{"model":"test-model","api_key":"fake-key"}
    channel=BuilderGateway(1,cfg,bind=engine)
    try:
        rid=channel.handle({"action":"begin","provider":"codex-cli"})["run_id"]
        result=channel.handle({"action":"finish","run_id":rid,"outcome":"completed","final_text":"not ready"})
        assert result["quality"]["outcome"]=="blocked" and channel.run is None
        with engine.connect() as db:
            assert db.exec_driver_sql("SELECT outcome FROM ai_traces WHERE run_id=?",(rid,)).scalar()=="quality_blocked"
        rid=channel.handle({"action":"begin","provider":"codex-cli"})["run_id"]
        assert channel.handle({"action":"finish","run_id":rid,"outcome":"completed","final_text":"READY"})["quality"]["outcome"]=="approved"
        rid=channel.handle({"action":"begin","provider":"codex-cli"})["run_id"]
        with pytest.raises(gateway.GatewayError) as exc:channel.handle({"action":"finish","run_id":rid,"outcome":"completed"})
        assert exc.value.code=="quality_unavailable" and channel.run is None
        rid=channel.handle({"action":"begin","provider":"codex-cli"})["run_id"]
        quality.configure(1,"builder",None,None,None,binding["revision"],7)
        with pytest.raises(gateway.GatewayError):channel.handle({"action":"finish","run_id":rid,"outcome":"completed","final_text":"READY"})
        rid=channel.handle({"action":"begin","provider":"codex-cli"})["run_id"]
        assert channel.handle({"action":"finish","run_id":rid,"outcome":"completed"})["quality"] is None
    finally:channel.close()
