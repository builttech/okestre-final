import asyncio
import json
import pytest
from test_evaluation import corpus
from test_workflow_execution import graph
from gitide_server import agentflow as af, workflow_execution as wf
from gitide_server.ai import agent_studio as studio
from gitide_server.ai.evaluation import EvalError

def definition(role="Analista", tools="read_file"):
    fields=[{"role":role},{"instructions":"Analisar a solicitação."},{"provider":"codex-cli","model":"model-test"},{"tools":tools},{"format":"Relatório"}]
    return {"nodes":[dict(id=k,x=i*250,y=80,fields=f) for i,(k,f) in enumerate(zip(studio.KINDS,fields))],
            "edges":[dict(source=a,target=b) for a,b in zip(studio.KINDS,studio.KINDS[1:])]}

def test_versioned_agent_and_workflow(corpus,tmp_path):
    engine,_=corpus
    store=studio.Store(engine)
    a=store.save(1,"Analista",definition(),7)
    b=store.save(1,"Analista",definition("Revisor"),7,agent_id=a["agent_id"],expected_revision=1)
    assert b["revision"]==2 and store.get(1,a["agent_id"],1)["definition"]==definition()
    assert len(store.list(1)["agents"])==1 and len(store.list(1)["versions"])==2
    assert store.list(2)["agents"]==[]
    with pytest.raises(EvalError):store.get(2,a["agent_id"],1)
    with pytest.raises(EvalError):store.save(1,"Stale",definition(),7,agent_id=a["agent_id"],expected_revision=1)
    g=graph()
    n=next(n for n in g["nodes"] if n["id"]=="n_yes")
    n.update(type="agent",fields={"agent_ref":a["agent_id"]+":1","instructions":"Contexto da etapa","tools":"write_file"})
    resolved=store.resolve(1,g)
    f=next(n for n in resolved["nodes"] if n["id"]=="n_yes")["fields"]
    assert "Papel: Analista" in f["instructions"] and "Revisor" not in f["instructions"]
    assert f["tools"]=="read_file" and f["model"]=="model-test"
    with pytest.raises(EvalError):store.resolve(2,g)
    config={"provider":"codex-cli","enabled_tools":["read_file"]}
    runstore=wf.Store(tmp_path,1,7,"secret")
    row=af.begin(runstore,resolved,"sim",config)
    calls=[]
    async def run(cfg,context):
        calls.append((cfg,json.loads(context.split("\n",1)[1])))
        yield 'data: {"type":"final","content":"Resposta"}\n\n'
    asyncio.run(af.execute(runstore,resolved,row,config,run))
    assert row["status"]=="waiting_approval"
    assert calls[0][0]["model"]=="model-test" and calls[0][1]["node"]["type"]=="agent"
    assert calls[0][0]["enabled_tools"]==["read_file"]
    with pytest.raises(wf.wf.WorkflowError):af.begin(runstore,resolved,"sim",dict(config,enabled_tools=[]))

def test_agent_validation(corpus):
    engine,_=corpus
    s=studio.Store(engine)
    bad=definition();bad["edges"].pop()
    with pytest.raises(EvalError):s.save(1,"Broken",bad,7)
    with pytest.raises(EvalError):s.save(1,"Forbidden",definition(tools="execute_command"),7)
    with pytest.raises(EvalError):s.save(1,"Secret",definition("secret-test"),7,secrets=("secret-test",))
    assert s.list(1)["agents"]==[]


def test_catalog_authorship_uses_original_creator(corpus):
    engine,_=corpus
    store=studio.Store(engine)
    row=store.save(1,"Original",definition(),7)
    store.save(1,"Revisado",definition(),8,agent_id=row["agent_id"],expected_revision=1)
    assert store.list(1,actor=7)["agents"][0]["created_by_me"] is True
    assert store.list(1,actor=8)["agents"][0]["created_by_me"] is False
