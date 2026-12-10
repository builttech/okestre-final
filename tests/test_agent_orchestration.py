import asyncio,json
import pytest
from test_evaluation import corpus
from test_agent_studio import definition
from test_agent_studio_extensions import ref,extend
from test_agent_playground import event
from gitide_server.ai import agent_orchestration as orchestration, agent_team as team, agent_chat as chat, agent_studio as studio, agent_episodes as ep, agent_playground as pg
from gitide_server.ai.evaluation import EvalError
CFG={"provider":"codex-cli","enabled_tools":["read_file","write_file","patch_file"]}

def save(s,name,memory=False):
    d=definition(tools="read_file,write_file,patch_file")
    if memory:d=extend(d,memory={"mode":"persistent"})
    return s.save(1,name,d,7)

def test_confirmed_graph_and_reflection(corpus,tmp_path,monkeypatch):
    engine,_=corpus;s=studio.Store(engine)
    a=save(s,"Arquitetura");b=save(s,"Testes");c=save(s,"Supervisor",True)
    prompt="Analise arquitetura e revise testes"
    plan=orchestration.plan(engine,1,prompt)
    assert [n["agent_ref"] for n in plan["nodes"]]==[ref(a),ref(b),ref(c)]
    assert plan["nodes"][-1]["depends_on"]==["1","2"]
    assert orchestration.validate_confirmation(engine,1,prompt,plan)==plan
    with pytest.raises(EvalError):orchestration.validate_confirmation(engine,1,prompt+" novo",plan)
    with pytest.raises(EvalError):orchestration.validate_confirmation(engine,2,prompt,plan)
    calls=[];active=0;peak=0
    monkeypatch.setattr(pg,"accounting",lambda *a:{"inference_brl_micro":125000,"cost_status":"estimated","usage":None})
    async def stage(cfg,context,final):
        nonlocal active,peak
        aid=json.loads(context.split("\n")[-1])["agent_ref"]
        calls.append((aid,context))
        assert cfg["enabled_tools"]==["read_file"]
        active+=1;peak=max(peak,active)
        try:
            await asyncio.sleep(.025)
            text="Lição reutilizável: comparar resultados de testes com evidências registradas." if aid==ref(c) else "Evidência de "+aid
            yield event("final",content=text,run_id=aid.split(":")[0])
        finally:active-=1
    async def run():
        prepared=team.prepare(engine,1,[n["agent_ref"] for n in plan["nodes"]],CFG)
        return [json.loads(e.removeprefix("data: ")) async for e in team.stream(engine,1,7,tmp_path,prepared,prompt,stage,mode="graph",graph=plan)]
    events=asyncio.run(run())
    assert peak==2 and len(calls)==3
    assert ref(a) in calls[-1][1] and ref(b) in calls[-1][1]
    assert any(x["type"]=="agent_reflection" and x["status"]=="recorded" for x in events)
    assert any("Hipótese de estratégia" in x["example"] for x in ep.Store(engine).list(1,c["agent_id"],7))
    report=next(x for x in events if x["type"]=="agent_team_report")
    assert report["known_inference_brl_micro"]==375000 and report["complete"]
    s.save(1,"Arquitetura",a["definition"],7,agent_id=a["agent_id"],expected_revision=1)
    with pytest.raises(EvalError):orchestration.validate_confirmation(engine,1,prompt,plan)

@pytest.mark.parametrize("failed",[False,True])
def test_failure_branch(corpus,tmp_path,failed):
    engine,_=corpus;s=studio.Store(engine)
    a=save(s,"Arquitetura");b=save(s,"Arquitetura especialista")
    prompt="Analise arquitetura"
    plan=orchestration.plan(engine,1,prompt)
    assert plan["nodes"][-1]["run_if"]=="dependency_failed"
    primary=plan["nodes"][0]["agent_ref"];calls=[]
    async def stage(cfg,context,final):
        aid=json.loads(context.split("\n")[-1])["agent_ref"]
        calls.append(aid)
        if aid==primary and failed:yield event("error",content="Falha")
        else:yield event("final",content="Concluído")
    async def run():
        return [json.loads(e.removeprefix("data: ")) async for e in team.stream(engine,1,7,tmp_path,team.prepare(engine,1,[n["agent_ref"] for n in plan["nodes"]],CFG),prompt,stage,mode="graph",graph=plan)]
    events=asyncio.run(run())
    assert len(calls)==(2 if failed else 1)
    assert any(x["type"]=="agent_member_skipped" for x in events)==(not failed)
    assert events[-1]["type"]=="final"
    assert next(x for x in events if x["type"]=="agent_team_report")["complete"] is False

def test_write_opt_in_and_scopes(corpus):
    engine,_=corpus;s=studio.Store(engine);a=save(s,"Editor")
    assert chat.prepare(engine,1,ref(a),CFG)[0][0][1]["enabled_tools"]==["read_file"]
    stage=chat.prepare(engine,1,ref(a),CFG,allow_write=True)[0][0][1]
    assert stage["enabled_tools"]==["patch_file","read_file","write_file"] and stage["versioned_write_ref"]==ref(a)
    stage=chat.prepare(engine,1,ref(a),CFG,allow_write=True,page_tools=CFG["enabled_tools"])[0][0][1]
    assert stage["enabled_tools"]==["read_file"] and "versioned_write_ref" not in stage


def test_write_approval_binds_revision_and_file_content(corpus,tmp_path,monkeypatch):
    from agents.testing import ModelStep, ScriptedModel, function_call, assistant_message
    from sqlalchemy.orm import Session
    from gitide_server import agent
    from gitide_server.database import Project
    from gitide_server.ai import runtime, approvals
    engine,_=corpus
    s=studio.Store(engine);a=save(s,"Editor")
    with Session(engine) as db:
        db.get(Project,1).path=str(tmp_path);db.commit()
    path=tmp_path/"sample.txt";path.write_text("original")
    store=approvals.Approvals()
    monkeypatch.setattr(approvals,"APPROVALS",store)
    calls=[];args={"filepath":"sample.txt","content":"approved"}
    def fake_execute(db,project,name,args):
        calls.append((name,args))
        path.write_text(args["content"])
        return json.dumps({"status":"success"})
    monkeypatch.setattr(agent,"execute_agent_tool",fake_execute)
    config={"provider":"openai","model":"test-model","api_key":"fake-test-key","enabled_tools":["write_file"],"versioned_write_ref":ref(a)}
    async def run():
        model=ScriptedModel([ModelStep(output=[function_call("write_file",args,call_id="w1")]),ModelStep(output=[assistant_message("Resultado observado")])])
        monkeypatch.setattr(runtime,"model_client",lambda cfg:(model,None))
        with Session(engine) as db:
            return [json.loads(x.removeprefix("data: ")) async for x in agent.run_agent_loop(db,db.get(Project,1),config,"Atualize o arquivo",approval_actor=7)]
    def pending(events):
        result=next(json.loads(e["result"]) for e in events if e["type"]=="tool_result")
        assert result["status"]=="pending_approval"
        return result["approval_id"]
    first=pending(asyncio.run(run()))
    assert not calls and path.read_text()=="original"
    assert store.inspect(1,7,first)["arguments"]["agent_ref"]==ref(a)
    store.decide(1,7,first,True)
    path.write_text("changed by user")
    second=pending(asyncio.run(run()))
    assert first!=second and not calls
    store.decide(1,7,second,True)
    asyncio.run(run())
    assert len(calls)==1 and path.read_text()=="approved"
    pending(asyncio.run(run()))
    assert len(calls)==1
