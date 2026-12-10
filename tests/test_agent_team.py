import asyncio,json
import pytest
from test_evaluation import corpus
from test_agent_studio import definition
from test_agent_studio_extensions import ref
from test_agent_playground import event
from gitide_server.ai import agent_team as team, agent_studio as studio
from gitide_server.ai.evaluation import EvalError
CFG={"provider":"codex-cli","enabled_tools":["read_file","write_file"]}

def setup(corpus):
    engine,_=corpus
    s=studio.Store(engine)
    agents=[s.save(1,name,definition(tools="read_file,write_file"),7) for name in ("Arquiteto","QA técnico","Supervisor")]
    return engine,agents,[ref(a) for a in agents]

def test_mentions_and_scope(corpus):
    engine,agents,refs=setup(corpus)
    assert team.selection(engine,1,'@Arquiteto @"QA técnico" Avalie')==(refs[:2],"Avalie")
    assert team.selection(engine,1,"@"+refs[0]+" Avalie")==(refs[0],"Avalie")
    assert team.selection(engine,1,"mail user@domain.com")== (None,"mail user@domain.com")
    for prompt in ("@Inexistente Avalie","@Arquiteto @Arquiteto Avalie","@Arquiteto","@Arquiteto @Supervisor @Arquiteto @QA Avalie"):
        with pytest.raises(EvalError):team.selection(engine,1,prompt)
    with pytest.raises(EvalError):team.selection(engine,1,"@Arquiteto Avalie",refs[0])
    with pytest.raises(EvalError):team.selection(engine,2,"@Arquiteto Avalie")
    with pytest.raises(EvalError):team.prepare(engine,2,refs,CFG)
    studio.Store(engine).save(1,"Arquiteto",definition(),7)
    with pytest.raises(EvalError):team.selection(engine,1,"@Arquiteto Avalie")
    assert all(stage[1]["enabled_tools"]==["read_file"] for plan in team.prepare(engine,1,refs,CFG) for stage in plan[0])

@pytest.mark.parametrize("mode",["sequential","parallel","supervisor"])
def test_team_orchestration(corpus,tmp_path,mode):
    engine,agents,refs=setup(corpus)
    observed=[];active=0;peak=0
    async def stage(cfg,context,final):
        nonlocal active,peak
        data=json.loads(context.split("\n")[-1])
        observed.append((data["agent_ref"],context))
        active+=1;peak=max(peak,active)
        try:
            await asyncio.sleep(.03)
            yield event("final",content="Resultado "+data["agent_ref"])
        finally:active-=1
    async def run():
        return [json.loads(e.removeprefix("data: ")) async for e in team.stream(engine,1,7,tmp_path,team.prepare(engine,1,refs,CFG),"Analise",stage,mode=mode)]
    events=asyncio.run(run())
    assert events[0]["type"]=="agent_team" and events[-1]["type"]=="final"
    assert len([e for e in events if e["type"]=="agent_selected"])==3
    assert all(a["name"] in events[-1]["content"] for a in agents)
    contexts=dict(observed)
    if mode=="parallel":
        assert peak==3 and "Resultados da equipe" not in contexts[refs[2]]
    elif mode=="sequential":
        assert peak==1 and refs[0] in contexts[refs[1]] and refs[1] in contexts[refs[2]]
    else:
        assert peak==2 and refs[0] in contexts[refs[2]] and refs[1] in contexts[refs[2]]
        assert "consolide as contribuições anteriores" in contexts[refs[2]]

def test_partial_failure(corpus,tmp_path):
    engine,agents,refs=setup(corpus)
    async def stage(cfg,context,final):
        if refs[0]==json.loads(context.split("\n")[-1])["agent_ref"]:
            yield event("error",content="Falhou")
        else:yield event("final",content="Concluído")
    async def run():
        return [json.loads(e.removeprefix("data: ")) async for e in team.stream(engine,1,7,tmp_path,team.prepare(engine,1,refs[:2],CFG),"Analise",stage,mode="parallel")]
    events=asyncio.run(run())
    assert events[-1]["type"]=="final" and "Falha: Falhou" in events[-1]["content"] and "Concluído" in events[-1]["content"]
