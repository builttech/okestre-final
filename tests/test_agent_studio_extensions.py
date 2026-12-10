import asyncio,json
import pytest
from test_agent_studio import definition
from test_evaluation import corpus
from test_workflow_execution import graph
from gitide_server.ai import agent_studio as studio
from gitide_server.ai.evaluation import EvalError
from gitide_server import agentflow as af,workflow_execution as wf

def extend(base,**blocks):
    nodes=base["nodes"]+[dict(id=k,x=0,y=0,fields=v) for k,v in blocks.items()]
    order=[k for k in studio.ORDER if any(n["id"]==k for n in nodes)]
    return dict(nodes=nodes,edges=[dict(source=a,target=b) for a,b in zip(order,order[1:])])

def ref(a):return a["agent_id"]+":"+str(a["revision"])

def workflow(store,a):
    g=graph()
    n=next(n for n in g["nodes"] if n["id"]=="n_yes")
    n.update(type="agent",fields={"agent_ref":ref(a)})
    return store.resolve(1,g)

def test_optional_blocks_and_execution(corpus,tmp_path):
    engine,_=corpus;s=studio.Store(engine)
    child=s.save(1,"Research",definition("Research"),7)
    parent=s.save(1,"Lead",extend(definition("Lead"),memory={"mode":"none"},knowledge={"mode":"project"},
        condition={"before":"pedido contém: sim","after":""},subagents={"first":ref(child),"second":"","when":"pedido contém: sim"}),7)
    g=workflow(s,parent)
    config={"provider":"codex-cli","enabled_tools":["read_file","search_knowledge"]}
    n=next(n for n in g["nodes"] if n["id"]=="n_yes")
    assert set(n["fields"]["tools"].split(","))=={"read_file","search_knowledge"}
    with pytest.raises(wf.wf.WorkflowError):af.validate(g,dict(config,enabled_tools=["read_file"]))
    rs=wf.Store(tmp_path,1,7,"secret")
    row=af.begin(rs,g,"sim",config)
    row["outputs"]["prior"]="previous"
    calls=[]
    async def stage(cfg,context):
        calls.append((cfg,json.loads(context.split("\n",1)[1])))
        yield 'data: {"type":"final","content":"evidence"}\n\n'
    asyncio.run(af.execute(rs,g,row,config,stage))
    assert row["status"]=="waiting_approval" and len(calls)==2
    assert calls[0][0]["enabled_tools"]==["read_file"]
    assert calls[1][0]["enabled_tools"]==["read_file","search_knowledge"]
    assert calls[0][1]["previous"]==calls[1][1]["previous"]=={}
    assert calls[1][1]["delegated_results"]==[{"agent_ref":ref(child),"result":"evidence"}]
    assert any(e["type"]=="subagent_completed" for e in row["events"])
    assert all("result" not in e for e in row["events"])
    assert af.memory({"a":"1","b":"2"},"last")=={"b":"2"}

def test_reject_nested_cross_project_and_write_delegation(corpus):
    engine,_=corpus;s=studio.Store(engine)
    child=s.save(1,"Child",definition(),7)
    def with_child(a,tools="read_file"):
        return extend(definition(tools=tools),subagents={"first":ref(a),"second":"","when":""})
    parent=s.save(1,"Parent",with_child(child),7)
    with pytest.raises(EvalError):s.save(1,"Nested",with_child(parent),7)
    with pytest.raises(EvalError):s.save(2,"Foreign",with_child(child),7)
    with pytest.raises(EvalError):s.save(1,"Self",with_child(child),7,agent_id=child["agent_id"],expected_revision=1)
    writer=s.save(1,"Writer",definition(tools="write_file"),7)
    with pytest.raises(EvalError):s.save(1,"Write delegation",with_child(writer,"read_file,write_file"),7)
    with pytest.raises(EvalError):s.save(1,"No grant",with_child(child,""),7)
    with pytest.raises(EvalError):s.save(1,"Bad condition",extend(definition(),condition={"before":"python: print(1)","after":""}),7)

def test_condition_and_delegation_skip(corpus,tmp_path):
    engine,_=corpus;s=studio.Store(engine)
    child=s.save(1,"Child",definition(),7)
    parent=s.save(1,"Parent",extend(definition(tools="read_file,search_knowledge"),
        knowledge={"mode":"off"},subagents={"first":ref(child),"second":"","when":"pedido contém: extra"}),7)
    g=workflow(s,parent)
    cfg={"provider":"codex-cli","enabled_tools":["read_file"]}
    rs=wf.Store(tmp_path,1,7,"secret")
    row=af.begin(rs,g,"sim",cfg);calls=[]
    async def stage(options,context):
        calls.append(options)
        yield 'data: {"type":"final","content":"done"}\n\n'
    asyncio.run(af.execute(rs,g,row,cfg,stage))
    assert row["status"]=="waiting_approval" and len(calls)==1
    assert calls[0]["enabled_tools"]==["read_file"]
    blocked=s.save(1,"Blocked",extend(definition(),condition={"before":"pedido contém: impossible","after":""}),7)
    g=workflow(s,blocked);calls.clear();row=af.begin(rs,g,"sim",cfg)
    asyncio.run(af.execute(rs,g,row,cfg,stage))
    assert row["status"]=="interrupted" and not calls
