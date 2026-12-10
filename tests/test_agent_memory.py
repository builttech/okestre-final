import asyncio
import json
import pytest
from datetime import timedelta
from test_evaluation import corpus
from test_agent_studio import definition
from test_agent_studio_extensions import extend, ref
from test_agent_playground import event
from test_workflow_execution import graph
from gitide_server.ai import agent_memory as mem, agent_playground as pg, agent_studio as studio
from gitide_server.ai.evaluation import EvalError
from gitide_server import agentflow as af, workflow_execution as wf

def make(engine, mode="persistent", pid=1):
    return studio.Store(engine).save(pid,"Analista",extend(definition(),memory={"mode":mode}),7)

def test_scope_revision_expiry_and_delete(corpus,monkeypatch):
    engine,_=corpus
    a=make(engine); other=make(engine); external=make(engine,pid=2)
    store=mem.Store(engine)
    aid=a["agent_id"]
    first=store.add(1,aid,7,"Cliente prefere relatórios mensais",1)
    store.add(1,aid,8,"Cliente privado de outro usuário")
    store.add(1,other["agent_id"],7,"Cliente privado de outro agente")
    store.add(2,external["agent_id"],7,"Cliente de outro projeto")
    with pytest.raises(EvalError):store.add(2,aid,7,"Cliente")
    with pytest.raises(EvalError):store.add(1,aid,7,"Cliente prefere relatórios mensais")
    with pytest.raises(EvalError):store.add(1,aid,7,"segredo-test",secrets=("segredo-test",))
    with pytest.raises(EvalError):store.add(1,aid,7,"Cliente",91)
    with pytest.raises(EvalError):store.delete(1,aid,8,first["id"])
    f={"agent_ref":ref(a),"memory_mode":"persistent"}
    assert store.retrieve(1,7,f,"cliente")==[{"id":first["id"],"content":first["content"]}]
    assert store.retrieve(1,7,f,"irrelevante")==[]
    assert store.retrieve(1,7,f,"cliente",("relatórios",))==[]
    assert store.retrieve(1,7,dict(f,memory_mode="run"),"cliente")==[]
    a2=studio.Store(engine).save(1,"Analista",extend(definition(),memory={"mode":"run"}),7,agent_id=aid,expected_revision=1)
    assert store.retrieve(1,7,dict(f,agent_ref=ref(a2)),"cliente")==[]
    assert store.delete(1,aid,7,first["id"])=={"deleted":True}
    expiry=store.add(1,aid,7,"Cliente expira",1)
    future=mem.stamp()+timedelta(days=2)
    monkeypatch.setattr(mem,"stamp",lambda:future)
    assert store.list(1,aid,7)==[]
    assert store.retrieve(1,7,f,"cliente")==[]
    store.add(1,aid,7,"Cliente novo")
    with engine.connect() as db:
        assert db.exec_driver_sql("SELECT COUNT(*) FROM ai_agent_memory WHERE id=?",(expiry["id"],)).scalar()==0

def test_playground_reads_without_saving(corpus,tmp_path):
    engine,_=corpus
    a=make(engine); store=mem.Store(engine)
    entry=store.add(1,a["agent_id"],7,"Cliente prefere PDF")
    config={"provider":"codex-cli","enabled_tools":["read_file"]}
    _,plan=pg.plan(engine,1,ref(a),config)
    assert plan[0]["memory_access"]=="private_read"
    async def stage(cfg,context):
        data=json.loads(context.split("\n",1)[1])
        assert data["private_memories"]==[{"id":entry["id"],"content":entry["content"]}]
        yield event("final",content="Resultado")
    report=asyncio.run(pg.execute(engine,1,tmp_path,ref(a),"Cliente",config,stage,confirmed_plan=plan,memory_actor=7))
    assert report["status"]=="completed"
    assert report["stages"][0]["memory_ids"]==[entry["id"]]
    assert len(store.list(1,a["agent_id"],7))==1

def test_workflow_reads_saved_memory(corpus,tmp_path):
    engine,_=corpus
    a=make(engine); store=mem.Store(engine)
    entry=store.add(1,a["agent_id"],7,"Cliente sim")
    g=graph()
    n=next(n for n in g["nodes"] if n["id"]=="n_yes")
    n.update(type="agent",fields={"agent_ref":ref(a),"instructions":""})
    g=studio.Store(engine).resolve(1,g)
    config={"provider":"codex-cli","enabled_tools":["read_file"]}
    runstore=wf.Store(tmp_path,1,7,"secret")
    row=af.begin(runstore,g,"sim",config)
    calls=[]
    async def run(cfg,context):
        calls.append(json.loads(context.split("\n",1)[1]))
        yield event("final",content="Resultado")
    asyncio.run(af.execute(runstore,g,row,config,run,memory_lookup=lambda f,q:store.retrieve(1,7,f,q)))
    assert row["status"]=="waiting_approval"
    assert calls[0]["private_memories"]==[{"id":entry["id"],"content":entry["content"]}]
    assert len(store.list(1,a["agent_id"],7))==1
