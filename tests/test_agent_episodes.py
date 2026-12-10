import asyncio
import json
import pytest
from test_evaluation import corpus
from test_agent_memory import make
from test_agent_studio_extensions import ref
from test_agent_playground import event
from test_workflow_execution import graph
from gitide_server.ai import agent_episodes as ep, agent_memory as mem, agent_playground as pg, agent_studio as studio
from gitide_server.ai.evaluation import EvalError
from gitide_server import agentflow as af, workflow_execution as wf

def fields(a):
    return {"agent_ref":ref(a),"memory_mode":"persistent"}

def test_learning_isolation_dedup_and_quality(corpus):
    engine,_=corpus
    a=make(engine); aid=a["agent_id"]; f=fields(a); s=ep.Store(engine)
    key=s.record(1,7,f,"workflow","run1","node","Cliente PDF","Relatório mensal","approved","decision")
    assert s.record(1,7,f,"workflow","run1","node","Cliente PDF","Relatório mensal","approved","decision")==key
    s.record(1,7,f,"workflow","run2","node","Cliente PDF","Relatório mensal","approved","decision")
    blocked=s.record(1,7,f,"workflow","run3","node","Cliente PDF","Conteúdo reprovado","blocked","decision2")
    s.record(1,8,f,"workflow","run4","node","Cliente PDF","Privado","unverified")
    assert s.record(1,7,f,"workflow","run5","node","Cliente PDF","segredo-xyz","unverified",secrets=("segredo-xyz",)) is None
    assert s.record(1,7,dict(f,memory_mode="none"),"workflow","run6","node","Cliente PDF","X","unverified") is None
    rows=s.list(1,aid,7)
    assert len(rows)==3
    assert next(r for r in rows if r["id"]==blocked)["example"]==""
    result=mem.Store(engine).retrieve(1,7,f,"Cliente PDF")
    assert len(result)==2 and result[0]["occurrences"]==2 and result[0]["outcome"]=="approved"
    assert "Conteúdo reprovado" not in json.dumps(result,ensure_ascii=False)
    assert "Privado" not in json.dumps(result,ensure_ascii=False)
    assert mem.Store(engine).retrieve(1,7,f,"outro")==[]
    with pytest.raises(EvalError):s.list(2,aid,7)
    with pytest.raises(EvalError):s.delete(1,aid,8,key)
    assert s.delete(1,aid,7,key)=={"deleted":True}

def test_workflow_automatically_learns_and_reuses(corpus,tmp_path):
    engine,_=corpus; a=make(engine); s=ep.Store(engine); m=mem.Store(engine)
    g=graph(); n=next(n for n in g["nodes"] if n["id"]=="n_yes")
    n.update(type="agent",fields={"agent_ref":ref(a),"instructions":""})
    g=studio.Store(engine).resolve(1,g)
    cfg={"provider":"codex-cli","enabled_tools":["read_file"]}
    calls=[]
    async def stage(cfg,context):
        calls.append(json.loads(context.split("\n",1)[1]))
        yield event("final",content="Estratégia observada")
    def learn(f,r,n,t,o,status,d):
        return s.record(1,7,f,"workflow",r,n,t,o,status,d)
    for i in range(2):
        store=wf.Store(tmp_path,1,7,"secret")
        row=af.begin(store,g,"sim cliente",cfg)
        asyncio.run(af.execute(store,g,row,cfg,stage,memory_lookup=lambda f,q:m.retrieve(1,7,f,q),memory_learn=learn))
        assert row["status"]=="waiting_approval"
        assert any(e["type"]=="memory_learned" for e in row["events"])
    assert not calls[0]["private_memories"]
    assert "Estratégia observada" in calls[1]["private_memories"][0]["content"]
    assert len(s.list(1,a["agent_id"],7))==2

def test_playground_explicit_learning(corpus,tmp_path):
    engine,_=corpus; a=make(engine); s=ep.Store(engine)
    cfg={"provider":"codex-cli","enabled_tools":["read_file"]}
    _,plan=pg.plan(engine,1,ref(a),cfg)
    async def stage(cfg,context):
        yield event("final",content="READY")
    async def run(learn,expected):
        return await pg.execute(engine,1,tmp_path,ref(a),"Cliente PDF",cfg,stage,expected=expected,confirmed_plan=plan,memory_actor=7,learn=learn)
    assert "learning" not in asyncio.run(run(False,"READY"))
    assert not s.list(1,a["agent_id"],7)
    report=asyncio.run(run(True,"READY"))
    assert report["learning"]["outcome"]=="checks_passed"
    report=asyncio.run(run(True,"INVALID"))
    assert report["learning"]["outcome"]=="checks_failed"
    rows=s.list(1,a["agent_id"],7)
    assert len(rows)==2 and next(r for r in rows if r["outcome"]=="checks_failed")["example"]==""


def test_learning_uses_actual_quality_gate_decisions(corpus,tmp_path):
    from test_evaluation_runtime import setup
    engine,_=corpus; a=make(engine); s=ep.Store(engine)
    quality,binding,_,_=setup(corpus,"agentflow","n_yes")
    g=graph(); n=next(n for n in g["nodes"] if n["id"]=="n_yes")
    n.update(type="agent",fields={"agent_ref":ref(a),"instructions":""})
    g=studio.Store(engine).resolve(1,g)
    cfg={"provider":"codex-cli","enabled_tools":["read_file"]}
    def learn(f,r,n,t,o,status,d):
        return s.record(1,7,f,"workflow",r,n,t,o,status,d)
    def check(pinned,rid,node,final):
        return quality.check(1,"agentflow",pinned,rid,final,node_id=node,actor=7)
    store=wf.Store(tmp_path,1,7,"secret")
    for output,outcome,status in (("Resposta inválida","blocked","interrupted"),("READY","approved","waiting_approval")):
        async def stage(cfg,context):
            yield event("final",content=output)
        row=af.begin(store,g,"sim cliente",cfg,quality_binding=binding)
        asyncio.run(af.execute(store,g,row,cfg,stage,quality_check=check,memory_learn=learn))
        assert row["status"]==status
        decision=row["quality_decisions"]["n_yes"]
        episode=next(e for e in s.list(1,a["agent_id"],7) if e["run_id"]==row["id"])
        assert episode["outcome"]==outcome and episode["decision_id"]==decision["id"]
        assert episode["example"]==("READY" if outcome=="approved" else "")

def test_learning_failure_does_not_reuse_bad_output(corpus,tmp_path):
    engine,_=corpus; a=make(engine); s=ep.Store(engine)
    g=graph(); n=next(n for n in g["nodes"] if n["id"]=="n_yes")
    n.update(type="agent",fields={"agent_ref":ref(a),"instructions":""})
    g=studio.Store(engine).resolve(1,g)
    cfg={"provider":"codex-cli","enabled_tools":["read_file"]}
    store=wf.Store(tmp_path,1,7,"secret")
    row=af.begin(store,g,"sim cliente",cfg)
    async def stage(cfg,context):
        yield event("error",content="diagnóstico privado")
    def learn(f,r,n,t,o,status,d):
        return s.record(1,7,f,"workflow",r,n,t,o,status,d)
    asyncio.run(af.execute(store,g,row,cfg,stage,memory_learn=learn))
    assert row["status"]=="interrupted"
    episode=s.list(1,a["agent_id"],7)[0]
    assert episode["outcome"]=="failed" and episode["example"]==""
    assert "diagnóstico privado" not in json.dumps(episode,ensure_ascii=False)

