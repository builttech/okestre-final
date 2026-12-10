import asyncio,json
import pytest
from test_evaluation import corpus
from test_agent_studio import definition
from test_agent_studio_extensions import extend,ref
from test_agent_memory import make
from test_agent_playground import event
from gitide_server.ai import agent_chat as chat, agent_studio as studio, agent_episodes as ep, agent_shared_memory as shared
from gitide_server.ai.evaluation import EvalError

CFG={"provider":"codex-cli","enabled_tools":["read_file","write_file","search_knowledge","git_status"]}

def test_explicit_selection_and_permissions(corpus):
    engine,_=corpus
    a=studio.Store(engine).save(1,"Analista",definition(tools="read_file,write_file,search_knowledge,git_status"),7)
    assert chat.parse("/agente "+ref(a)+" analise")== (ref(a),"analise")
    assert chat.parse("analise",ref(a))==(ref(a),"analise")
    assert chat.parse("analise")== (None,"analise")
    for prompt,selected in [("/agente",None),("/agente fake pedido",None),("/agente "+ref(a)+" pedido",ref(a))]:
        with pytest.raises(EvalError):chat.parse(prompt,selected)
    stages,_=chat.prepare(engine,1,ref(a),CFG)
    assert stages[0][1]["enabled_tools"]==["git_status","read_file","search_knowledge"]
    assert stages[0][2]==["write_file"]
    stages,_=chat.prepare(engine,1,ref(a),CFG,page_tools=["read_file","search_knowledge"])
    assert stages[0][1]["enabled_tools"]==["read_file"]
    with pytest.raises(EvalError):chat.prepare(engine,2,ref(a),CFG)

def test_chat_delegation_and_automatic_memory(corpus,tmp_path):
    engine,_=corpus
    s=studio.Store(engine)
    child=make(engine)
    parent=s.save(1,"Principal",extend(definition(),memory={"mode":"persistent"},subagents={"first":ref(child),"second":"","when":"pedido contém: cliente"}),7)
    calls=[]
    async def stage(cfg,context,final):
        calls.append((cfg,json.loads(context.split("\n")[-1]),final))
        yield event("final",content="Resposta principal" if final else "Evidência delegada")
    async def run():
        return [json.loads(x.removeprefix("data: ")) async for x in chat.stream(engine,1,7,tmp_path,chat.prepare(engine,1,ref(parent),CFG),"Cliente relatório",stage)]
    first=asyncio.run(run())
    assert [x["name"] for x in first if x["type"]=="agent_selected"]==[child["name"],parent["name"]]
    assert [x["content"] for x in first if x["type"]=="final"]==["Resposta principal"]
    assert calls[1][1]["delegated_results"]==[{"agent_ref":ref(child),"result":"Evidência delegada"}]
    assert len([x for x in first if x["type"]=="agent_chat_learning" and x["status"]=="recorded"])==2
    second=asyncio.run(run())
    assert calls[3][1]["private_memories"][0]["source"]=="chat"
    assert ep.Store(engine).list(1,parent["agent_id"],7)[0]["outcome"]=="unverified"
    shared.Store(engine).create(1,7,parent["agent_id"],child["agent_id"])
    assert shared.Store(engine).retrieve(1,7,child["agent_id"],"cliente")==[]

def test_failed_condition_never_returns_final_or_learns(corpus,tmp_path):
    engine,_=corpus
    a=studio.Store(engine).save(1,"Bloqueado",extend(definition(),memory={"mode":"persistent"},condition={"before":"","after":"pedido contém: impossível"}),7)
    async def stage(cfg,context,final):
        yield event("final",content="Resultado")
    async def run():
        return [json.loads(x.removeprefix("data: ")) async for x in chat.stream(engine,1,7,tmp_path,chat.prepare(engine,1,ref(a),CFG),"cliente",stage)]
    events=asyncio.run(run())
    assert events[-1]["type"]=="error"
    assert not any(x["type"]=="final" for x in events)
    assert ep.Store(engine).list(1,a["agent_id"],7)==[]
