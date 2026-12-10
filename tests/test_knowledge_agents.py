"""Real local retrieval through the native SDK and simulated Codex wire."""
import asyncio
import json

import pytest
from agents.testing import ModelStep, ScriptedModel, assistant_message, function_call
from sqlalchemy.orm import Session

from gitide_server import agent, agentflow
from gitide_server.ai import runtime
from gitide_server.ai.knowledge_context import KnowledgeSession
from gitide_server.ai.policy import PolicyError
from gitide_server.database import ActivityLog, Project
from test_knowledge import corpus
from test_codex_consumption import FakeProcess, DONE


def seed(corpus):
    store, engine, root, other = corpus
    for pid, folder, marker in [(1, root, "LOCAL_EVIDENCE"), (2, other, "FOREIGN_EVIDENCE")]:
        (folder / "notes.md").write_text("arquitetura " + marker, encoding="utf-8")
        source = store.register(pid, "notes.md", 7)
        store.index(pid, source["source_id"], 1, 7)
    return engine


def collect(engine, config, **kwargs):
    async def run():
        with Session(engine) as db:
            return [json.loads(chunk[6:]) async for chunk in agent.run_agent_loop(
                db, db.get(Project, 1), config, "Consultar arquitetura", **kwargs)]
    return asyncio.run(run())


def test_openai_retrieval_is_scoped_and_not_logged(corpus, monkeypatch):
    engine = seed(corpus)
    model = ScriptedModel([
        ModelStep(output=[function_call("search_knowledge", {"query":"arquitetura"}, call_id="k1")]),
        ModelStep(output=[assistant_message("Consulta concluída. K-"+"f"*24)]),
    ])
    monkeypatch.setattr(runtime,"model_client",lambda cfg:(model,None))
    events = collect(engine, {"provider":"openai","model":"test-model","api_key":"fake-test-key","enabled_tools":["search_knowledge"]},knowledge_actor=7)
    assert events[-1]["type"] == "final", events
    assert "[referência não verificada]" in events[-1]["content"]
    result = next(e["result"] for e in events if e["type"]=="tool_result")
    assert "LOCAL_EVIDENCE" in result and "FOREIGN_EVIDENCE" not in result
    entry = json.loads(result)["evidence"][0]
    assert entry["citation"].startswith("K-") and entry["path"]=="notes.md"
    assert "LOCAL_EVIDENCE" in str(model.calls[-1].input)
    with Session(engine) as db:
        logs = db.query(ActivityLog).filter_by(action_type="AI_RUN").all()
        assert len(logs)==1 and "LOCAL_EVIDENCE" not in logs[0].details


@pytest.mark.parametrize("kwargs,enabled", [
    ({}, ["search_knowledge"]),
    ({"knowledge_actor":7,"contextual_page":"tab-documents"}, ["search_knowledge"]),
    ({"knowledge_actor":7}, []),
])
def test_no_retrieval_without_authorization(corpus, monkeypatch, kwargs, enabled):
    engine = seed(corpus)
    model = ScriptedModel([ModelStep(output=[function_call("search_knowledge",{"query":"arquitetura"},call_id="denied")])])
    monkeypatch.setattr(runtime,"model_client",lambda cfg:(model,None))
    events = collect(engine,{"provider":"openai","model":"test-model","api_key":"fake-test-key","enabled_tools":enabled},**kwargs)
    assert events[-1]["type"]=="error"
    assert "LOCAL_EVIDENCE" not in str(events)


def test_codex_retrieval_wire(corpus, monkeypatch):
    engine=seed(corpus)
    notifications=[
        {"id":"k1","method":"item/tool/call","params":{"tool":"search_knowledge","arguments":{"query":"arquitetura"}}},
        {"method":"item/agentMessage/delta","params":{"delta":"Consulta concluída."}},
        DONE,
    ]
    processes=[]
    async def spawn(*args,**kwargs):
        proc=FakeProcess(notifications)
        processes.append(proc)
        return proc
    monkeypatch.setattr("gitide_server.ai.codex.executable",lambda:"fake-codex")
    monkeypatch.setattr("gitide_server.ai.codex.asyncio.create_subprocess_exec",spawn)
    events=collect(engine,{"provider":"codex-cli","enabled_tools":["search_knowledge"]},knowledge_actor=7)
    assert events[-1]["type"]=="final", events
    reply=next(r for r in processes[0].requests if r.get("id")=="k1" and "result" in r)
    result=json.loads(reply["result"]["contentItems"][0]["text"])
    assert result["evidence"][0]["text"]=="arquitetura LOCAL_EVIDENCE"
    assert "FOREIGN_EVIDENCE" not in str(reply)
    assert processes[0].returncode==0


def test_session_budget_and_agentflow_opt_in(corpus):
    engine=seed(corpus)
    session=KnowledgeSession(engine,1,{})
    assert json.loads(session.query("arquitetura"))["status"]=="ok"
    assert json.loads(session.query("absent"))["status"]=="no_evidence"
    with pytest.raises(PolicyError,match="duas consultas"):
        session.query("arquitetura")
    node={"fields":{"tools":"search_knowledge"}}
    assert agentflow.tools_for(node,{"enabled_tools":["search_knowledge"]})==["search_knowledge"]
    with pytest.raises(ValueError,match="desabilitadas"):
        agentflow.tools_for(node,{"enabled_tools":[]})


def test_agentflow_stage_retrieves_evidence_with_read_only_permission(corpus, monkeypatch):
    from gitide_server import workflow_execution
    from test_workflow_execution import graph
    engine=seed(corpus)
    root=corpus[2]
    flow=graph()
    for node in flow["nodes"]:
        if node["type"] in ("stage","test","end"):
            node["fields"]["tools"]="search_knowledge"
    config={"provider":"openai","model":"test-model","api_key":"fake-test-key","enabled_tools":["search_knowledge"]}
    store=workflow_execution.Store(root,1,7,"test-secret")
    row=agentflow.begin(store,flow,"sim",config)
    retrieved=[]
    async def stage(cfg,context):
        model=ScriptedModel([
            ModelStep(output=[function_call("search_knowledge",{"query":"arquitetura"},call_id="stage-k")]),
            ModelStep(output=[assistant_message("Evidência localizada.")]),
        ])
        monkeypatch.setattr(runtime,"model_client",lambda cfg:(model,None))
        with Session(engine) as db:
            async for chunk in agent.run_agent_loop(db,db.get(Project,1),cfg,"Consultar arquitetura",
                    system_context=context,knowledge_actor=7):
                event=json.loads(chunk[6:])
                if event["type"]=="tool_result":
                    retrieved.append(event["result"])
                yield chunk
    asyncio.run(agentflow.execute(store,flow,row,config,stage))
    assert row["status"]=="waiting_approval"
    assert retrieved and "LOCAL_EVIDENCE" in retrieved[0]
    assert "FOREIGN_EVIDENCE" not in str(retrieved)
    assert "LOCAL_EVIDENCE" not in json.dumps(row)
    row=agentflow.begin(store,flow,"sim",config,row["id"],"approve")
    asyncio.run(agentflow.execute(store,flow,row,config,stage))
    assert row["status"]=="completed" and len(retrieved)==2


def test_citation_identity_validation(corpus):
    engine=seed(corpus)
    session=KnowledgeSession(engine,1,{})
    evidence=json.loads(session.query("arquitetura"))["evidence"]
    valid=evidence[0]["citation"]
    invented="K-"+"f"*24
    assert session.validate_answer(valid)==valid
    result=session.validate_answer("Fonte: "+valid+" e "+invented)
    assert valid in result and invented not in result and "[referência não verificada]" in result
    assert "não identificou" in session.validate_answer("Resposta sem referência")
    assert invented not in KnowledgeSession(engine,2,{}).validate_answer(invented)
