import asyncio,json
import pytest
from test_agent_studio import definition
from test_agent_studio_extensions import extend,ref
from test_evaluation import corpus
from gitide_server.ai.agent_studio import Store
from gitide_server.ai import agent_playground as pg
from gitide_server.ai.evaluation import EvalError

def event(kind,**data):
    return "data: "+json.dumps(dict(type=kind,**data))+"\n\n"

def test_plan_and_readonly_execution(corpus,tmp_path):
    engine,_=corpus;s=Store(engine)
    child=s.save(1,"Research",definition("Research"),7)
    parent=s.save(1,"Lead",extend(definition("Lead","read_file,write_file"),
        knowledge={"mode":"project"},subagents={"first":ref(child),"second":"","when":""}),7)
    cfg={"provider":"codex-cli","model":"test","enabled_tools":["read_file","write_file","search_knowledge"]}
    _,plan=pg.plan(engine,1,ref(parent),cfg)
    assert len(plan)==2 and plan[-1]["excluded_writes"]==["write_file"]
    calls=[];cid="K-"+"a"*24
    async def stage(config,context):
        calls.append((config,json.loads(context.split("\n",1)[1])))
        assert "write_file" not in config["enabled_tools"]
        if "search_knowledge" in config["enabled_tools"]:
            yield event("tool_call",tool="search_knowledge",args={"query":"test"})
            yield event("tool_result",tool="search_knowledge",result=json.dumps({"evidence":[{"citation":cid,"path":"sample.md","text":"raw evidence","start_line":1,"end_line":2}]}))
            yield event("final",content='{"answer":"READY"}')
        else:yield event("final",content="child result")
    with pytest.raises(EvalError):asyncio.run(pg.execute(engine,1,tmp_path,ref(parent),"test",cfg,stage,confirmed_plan=[]))
    assert not calls
    report=asyncio.run(pg.execute(engine,1,tmp_path,ref(parent),"test",cfg,stage,expected="READY",json_required=True,confirmed_plan=plan))
    assert report["status"]=="completed" and report["quality"]["passed"]
    assert calls[1][1]["delegated_results"]==[{"agent_ref":ref(child),"result":"child result"}]
    assert report["references"][0]["citation"]==cid and report["references"][0]["mode"]=="lexical"
    assert len(report["events"])==2
    assert "raw evidence" not in json.dumps(report) and '"args"' not in json.dumps(report)
    assert report["stages"][0]["inference_brl_micro"] is None
    assert not report["embedding_cost_included"] and not pg.ACTIVE
    with pytest.raises(EvalError):pg.plan(engine,2,ref(parent),cfg)

def test_conditions_and_errors(corpus,tmp_path):
    engine,_=corpus;s=Store(engine)
    a=s.save(1,"Test",extend(definition(),condition={"before":"pedido contém: sim","after":""}),7)
    cfg={"provider":"codex-cli","enabled_tools":["read_file"]}
    _,plan=pg.plan(engine,1,ref(a),cfg)
    calls=[]
    async def stage(config,context):
        calls.append(config)
        yield event("error",content="private raw diagnostic")
        yield event("final",content="READY")
    r=asyncio.run(pg.execute(engine,1,tmp_path,ref(a),"no",cfg,stage,confirmed_plan=plan))
    assert r["status"]=="interrupted" and not calls
    r=asyncio.run(pg.execute(engine,1,tmp_path,ref(a),"sim",cfg,stage,confirmed_plan=plan))
    assert r["status"]=="interrupted" and r["answer"] is None and "private raw diagnostic" not in json.dumps(r)
    assert not pg.ACTIVE

def test_accounting_project_scope_and_brl(corpus):
    from gitide_server.ai.finops import Store as Finance
    engine,_=corpus
    f=Finance(engine);f.rate(1,"test-model","inference",1000000,2000000)
    f.configure_fx(1,5000000,7)
    rid="a"*32
    entry=f.reserve(1,rid,"workflow","inference","test-model")
    f.settle(entry,dict(input_tokens=100,output_tokens=20,total_tokens=120),True)
    result=pg.accounting(engine,1,rid)
    assert result["inference_brl_micro"]==700 and result["usage"]["total_tokens"]==120
    assert result["cost_status"]=="estimated"
    assert pg.accounting(engine,2,rid)["inference_brl_micro"] is None
