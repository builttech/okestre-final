import asyncio
import json
from datetime import timedelta
import pytest
from test_evaluation import corpus
from test_agent_memory import make
from test_agent_studio_extensions import ref
from test_agent_playground import event
from test_workflow_execution import graph
from gitide_server.ai import agent_shared_memory as sh, agent_episodes as ep, agent_memory as mem, agent_playground as pg, agent_studio as studio
from gitide_server.ai.evaluation import EvalError
from gitide_server import agentflow as af, workflow_execution as wf

def setup(corpus):
    engine,_=corpus
    a=make(engine); b=make(engine); c=make(engine)
    fields=lambda a:{"agent_ref":ref(a),"memory_mode":"persistent"}
    return engine,a,b,c,fields,sh.Store(engine),ep.Store(engine),mem.Store(engine)

def test_sharing_scope_quality_and_revoke(corpus):
    engine,a,b,c,f,s,e,m=setup(corpus)
    aid,bid,cid=[x["agent_id"] for x in (a,b,c)]
    key=e.record(1,7,f(a),"workflow","r1","n","Cliente relatório","Exemplo aprovado","approved","gate1")
    e.record(1,7,f(a),"workflow","r2","n","Cliente relatório","Falha","blocked","gate2")
    e.record(1,7,f(a),"playground","r3","n","Cliente relatório","Local","checks_passed")
    e.record(1,8,f(a),"workflow","r4","n","Cliente relatório","Outro usuário","approved","gate3")
    e.record(1,7,f(a),"workflow","r5","n","Cliente relatório","Sem decisão","approved")
    assert m.retrieve(1,7,f(b),"Cliente")==[]
    grant=s.create(1,7,aid,bid)
    with pytest.raises(EvalError):s.create(1,7,aid,bid)
    with pytest.raises(EvalError):s.create(1,7,aid,aid)
    with pytest.raises(EvalError):s.create(2,7,aid,bid)
    result=m.retrieve(1,7,f(b),"Cliente")
    assert len(result)==1 and result[0]["id"]==key and result[0]["kind"]=="shared_episode"
    assert result[0]["grant_id"]==grant["id"] and result[0]["decision_id"]=="gate1"
    assert m.retrieve(1,8,f(b),"Cliente")==[]
    assert m.retrieve(1,7,f(c),"Cliente")==[]
    assert m.retrieve(1,7,f(b),"Cliente",("Exemplo aprovado",))==[]
    assert m.retrieve(1,7,f(b),"Cliente",shared_grants=set())==[]
    s.create(1,7,bid,cid)
    assert m.retrieve(1,7,f(c),"Cliente")==[]
    assert len(s.status(1,7,aid)["outgoing"])==1
    assert len(s.status(1,7,bid)["incoming"])==1
    with pytest.raises(EvalError):s.revoke(1,8,aid,grant["id"])
    assert s.revoke(1,7,aid,grant["id"])=={"deleted":True}
    assert m.retrieve(1,7,f(b),"Cliente")==[]
    assert [x["action"] for x in s.status(1,7,aid)["audit"]]==["revoked","granted"]
    assert len(e.list(1,aid,7))==4

def test_expiration_and_source_deletion(corpus,monkeypatch):
    engine,a,b,c,f,s,e,m=setup(corpus)
    aid,bid=a["agent_id"],b["agent_id"]
    key=e.record(1,7,f(a),"workflow","r1","n","Cliente relatório","Exemplo aprovado","approved","gate1")
    grant=s.create(1,7,aid,bid,1)
    assert m.retrieve(1,7,f(b),"Cliente")
    future=sh.stamp()+timedelta(days=2)
    monkeypatch.setattr(sh,"stamp",lambda:future)
    assert not m.retrieve(1,7,f(b),"Cliente")
    assert not s.status(1,7,bid)["incoming"]
    s.create(1,7,aid,bid)
    assert m.retrieve(1,7,f(b),"Cliente")
    e.delete(1,aid,7,key)
    assert not m.retrieve(1,7,f(b),"Cliente")

def test_playground_plan_and_trace(corpus,tmp_path):
    engine,a,b,c,f,s,e,m=setup(corpus)
    cfg={"provider":"codex-cli","enabled_tools":["read_file"]}
    _,old=pg.plan(engine,1,ref(b),cfg,memory_actor=7)
    grant=s.create(1,7,a["agent_id"],b["agent_id"])
    key=e.record(1,7,f(a),"workflow","r1","n","Cliente relatório","Exemplo aprovado","approved","gate1")
    _,plan=pg.plan(engine,1,ref(b),cfg,memory_actor=7)
    assert plan[0]["shared_memory_grants"][0]["id"]==grant["id"]
    async def stage(cfg,context):
        assert json.loads(context.split("\n",1)[1])["private_memories"][0]["id"]==key
        yield event("final",content="READY")
    with pytest.raises(EvalError):
        asyncio.run(pg.execute(engine,1,tmp_path,ref(b),"Cliente",cfg,stage,confirmed_plan=old,memory_actor=7))
    report=asyncio.run(pg.execute(engine,1,tmp_path,ref(b),"Cliente",cfg,stage,confirmed_plan=plan,memory_actor=7))
    assert report["status"]=="completed"
    assert report["stages"][0]["shared_memory_refs"][0]["id"]==key
    assert not e.list(1,b["agent_id"],7)
    s.revoke(1,7,a["agent_id"],grant["id"])
    with pytest.raises(EvalError):
        asyncio.run(pg.execute(engine,1,tmp_path,ref(b),"Cliente",cfg,stage,confirmed_plan=plan,memory_actor=7))

def test_workflow_sharing_is_automatic(corpus,tmp_path):
    engine,a,b,c,f,s,e,m=setup(corpus)
    s.create(1,7,a["agent_id"],b["agent_id"])
    key=e.record(1,7,f(a),"workflow","r1","n","Cliente sim","Exemplo aprovado","approved","gate1")
    g=graph(); n=next(n for n in g["nodes"] if n["id"]=="n_yes")
    n.update(type="agent",fields={"agent_ref":ref(b),"instructions":""})
    g=studio.Store(engine).resolve(1,g)
    cfg={"provider":"codex-cli","enabled_tools":["read_file"]}
    store=wf.Store(tmp_path,1,7,"secret")
    row=af.begin(store,g,"sim cliente",cfg)
    async def stage(cfg,context):
        assert json.loads(context.split("\n",1)[1])["private_memories"][0]["id"]==key
        yield event("final",content="READY")
    asyncio.run(af.execute(store,g,row,cfg,stage,memory_lookup=lambda f,q:m.retrieve(1,7,f,q)))
    assert row["status"]=="waiting_approval"
    assert next(x for x in row["events"] if x["type"]=="memory_retrieved")["shared"][0]["id"]==key
