import asyncio
import json

import pytest
from agents.testing import ModelStep, ScriptedModel, assistant_message, function_call
from pydantic import ValidationError

from gitide_server.ai.runtime import public_value, stream_agent
from gitide_server.ai.tools import CONTRACTS, build_tools


def collect(model, dispatch, tools=("read_file",), **settings):
    async def run():
        return [json.loads(chunk.removeprefix("data: ")) async for chunk in stream_agent(
            {"enabled_tools": list(tools), **settings}, "Leia exemplo.txt", [], "Use ferramentas.", dispatch,
            model_override=model)]
    return asyncio.run(run())


def test_sdk_executes_tool_and_receives_real_output(tmp_path):
    (tmp_path / "exemplo.txt").write_text("conteudo conferido", encoding="utf-8")
    calls = []

    async def dispatch(name, args):
        calls.append((name, args))
        return (tmp_path / args["filepath"]).read_text(encoding="utf-8")

    model = ScriptedModel([
        ModelStep(output=[function_call("read_file", {"filepath": "exemplo.txt"}, call_id="call-1")]),
        ModelStep(output=[assistant_message("Leitura concluída.")]),
    ])
    events = collect(model, dispatch)
    assert len(calls) == 1
    assert [e["type"] for e in events] == ["start", "status", "tool_call", "tool_result", "final"]
    assert events[-2]["tool"] == "read_file"
    assert events[-2]["result"] == "conteudo conferido"
    assert events[-1]["content"] == "Leitura concluída."
    assert "conteudo conferido" in str(model.calls[-1].input)


def test_disabled_extra_tool_never_dispatches():
    calls = []

    async def dispatch(name, args):
        calls.append(name)

    model = ScriptedModel([ModelStep(output=[function_call("ops_infra_bootstrap_vm", {}, call_id="call-2")])])
    events = collect(model, dispatch)
    assert calls == []
    assert events[-1]["type"] == "error"
    assert not any(e["type"] == "final" for e in events)


def test_invalid_tool_arguments_rejected_before_effect():
    calls = []

    async def dispatch(name, args):
        calls.append(name)

    tool = build_tools(["write_file"], dispatch)[0]
    with pytest.raises(ValidationError):
        asyncio.run(tool.on_invoke_tool(None, '{"filepath":"x", "content":12}'))
    with pytest.raises(ValidationError):
        asyncio.run(tool.on_invoke_tool(None, '{"filepath":"x", "content":"ok", "project_id":2}'))
    assert not calls


def test_sdk_turn_limit_is_error_not_success():
    async def dispatch(name, args):
        return "lido"
    model = ScriptedModel([ModelStep(output=[function_call("read_file", {"filepath": "x"}, call_id="call-3")])])
    events = collect(model, dispatch, max_turns=1)
    assert events[-1]["code"] == "max_turns"
    assert not any(e["type"] == "final" for e in events)


def test_provider_failure_does_not_expose_secrets():
    async def dispatch(name, args):
        pytest.fail("No tools expected")
    model = ScriptedModel([ModelStep(error=RuntimeError("private-provider-response"))])
    events = collect(model, dispatch)
    assert events[-1]["type"] == "error"
    assert "private-provider-response" not in str(events)


def test_timeout_stops_run():
    async def dispatch(name, args):
        await asyncio.sleep(10)
    model = ScriptedModel([ModelStep(output=[function_call("read_file", {"filepath": "x"}, call_id="call-4")])])
    events = collect(model, dispatch, timeout_seconds=0.05)
    assert events[-1]["code"] == "timeout"


def test_redaction_handles_nested_secret_values():
    assert public_value({"secret": True, "value": "hidden"})["value"] == "[redigido]"
    assert "hidden" not in public_value('{"connection_string":"hidden"}')
    assert public_value("token=hidden", ["hidden"]) == "token=[redigido]"


def test_all_contracts_have_strict_schemas():
    async def dispatch(name, args):
        return "ok"
    tools = build_tools(CONTRACTS, dispatch)
    assert len(tools) == len(CONTRACTS)
    assert {tool.name for tool in tools} == set(CONTRACTS)
    assert any(t.name == 'search_knowledge' for t in tools)
    for tool in tools:
        schema = tool.params_json_schema
        assert schema["additionalProperties"] is False
        assert set(schema["required"]) == set(schema["properties"])


def test_actual_api_stream_writes_snapshot_and_blocks_traversal(tmp_path, monkeypatch):
    monkeypatch.setenv("GITIDE_DATA_DIR", str(tmp_path / "metadata"))
    from fastapi.testclient import TestClient
    from gitide_server import main
    from gitide_server.ai import runtime
    from gitide_server.database import FileSnapshot, Project, SessionLocal, engine

    root = tmp_path / "project"
    root.mkdir()
    model = ScriptedModel([
        ModelStep(output=[function_call("write_file", {"filepath": "proof.txt", "content": "verified"}, call_id="write-1")]),
        ModelStep(output=[function_call("read_file", {"filepath": "../outside.txt"}, call_id="read-2")]),
        ModelStep(output=[assistant_message("Arquivo salvo; leitura externa bloqueada.")]),
    ])
    monkeypatch.setattr(runtime, "model_client", lambda config: (model, None))
    monkeypatch.setattr(main.agent, "load_agent_config", lambda: {"model":"test-model","api_key":"fake-test-key","enabled_tools": ["write_file", "read_file"]})
    try:
        with SessionLocal() as db:
            project = Project(name="sdk-api-test", path=str(root))
            db.add(project)
            db.commit()
            project_id = project.id
        from contextlib import closing
        with closing(TestClient(main.app)) as client:
            response = client.post(f"/api/projects/{project_id}/agent/run",
                headers={"Authorization": f"Bearer {main.API_KEY}"}, json={"prompt": "Execute o teste"})
            assert response.status_code == 200
            events = [json.loads(line[6:]) for line in response.text.splitlines() if line.startswith("data: ")]
            assert events[-1]["type"] == "final", events
            results = [json.loads(e["result"]) for e in events if e["type"] == "tool_result"]
            assert results[1]["status"] == "error"
            assert (root / "proof.txt").read_text() == "verified"
            with SessionLocal() as db:
                assert db.query(FileSnapshot).filter_by(project_id=project_id).count() == 1
            settings = client.get("/api/agent/config", headers={"Authorization": f"Bearer {main.API_KEY}"}).json()
            assert settings["engine"] == "openai-agents"
            assert {t["name"] for t in settings["available_tools"]} == set(CONTRACTS)
    finally:
        engine.dispose()


def test_native_agent_automatically_discovers_saved_database_without_credentials(tmp_path, monkeypatch):
    from types import SimpleNamespace
    from unittest.mock import patch
    from fastapi.testclient import TestClient
    from gitide_server import main
    from gitide_server.ai import runtime
    from gitide_server.database import Project, SessionLocal
    from gitide_server.database_connections import DatabaseConnections
    from gitide_server.mcp_oauth import OAuthStore

    service = DatabaseConnections(OAuthStore(tmp_path / 'connections.db', 'testing'))
    with SessionLocal() as db:
        project = Project(name='database-sdk-test', path=str(tmp_path))
        db.add(project); db.commit(); project_id = project.id
    with patch.object(service, '_query', return_value={'columns':['total'], 'rows':[[3]]}):
        saved = service.save_direct(dict(provider='postgresql', name='Analytics', host='localhost',
            database='example', username='private-reader', password='private-password', local_no_tls=True), 100, project_id)
    model = ScriptedModel([
        ModelStep(output=[function_call('list_database_connections', {}, call_id='db-list')]),
        ModelStep(output=[function_call('database_schema', {'connection_id':saved['id']}, call_id='db-schema')]),
        ModelStep(output=[function_call('query_database', {'connection_id':saved['id'], 'query':'SELECT count(*) FROM customers'}, call_id='db-query')]),
        ModelStep(output=[assistant_message('Existem 3 clientes.')]),
    ])
    monkeypatch.setattr(main, 'database_connections', service)
    monkeypatch.setattr(main, 'get_current_user_from_request', lambda request: SimpleNamespace(id=100, role='root'))
    monkeypatch.setattr(main.agent, 'load_agent_config', lambda: {'model':'test-model','api_key':'fake-test-key','enabled_tools':['read_file','execute_db_query']})
    monkeypatch.setattr(runtime, 'model_client', lambda config: (model, None))
    client = TestClient(main.app)  # Native route needs no second MCP lifespan startup.
    with patch.object(service, '_query', return_value={'columns':['total'], 'rows':[[3]]}) as query:
        response = client.post(f'/api/projects/{project_id}/agent/run', json={'prompt':'Quantos clientes temos no banco conectado?'})
    assert response.status_code == 200
    events = [json.loads(line[6:]) for line in response.text.splitlines() if line.startswith('data: ')]
    assert events[-1]['type'] == 'final', events
    assert query.call_count == 2
    assert query.call_args.args[0]['id'] == saved['id']
    assert query.call_args.args[1] == 'SELECT count(*) FROM customers'
    for call in model.calls:
        assert 'private-password' not in str(call.input)
        assert 'private-reader' not in str(call.input)
    with SessionLocal() as db:
        db.delete(db.get(Project, project_id)); db.commit()


def test_harness_workflow_sdk_document_boundary(tmp_path, monkeypatch):
    monkeypatch.setenv("GITIDE_DATA_DIR", str(tmp_path / "metadata"))
    from fastapi.testclient import TestClient
    from gitide_server import main, agent_skills
    from gitide_server.ai import runtime
    from gitide_server.database import Project, SessionLocal

    root = tmp_path / "workflow"
    root.mkdir()
    agent_skills.save(root, agent_skills.SkillUpdate(
        revision=agent_skills.load(root)["revision"], skills=[
            agent_skills.Skill(name="harness", content="Prepare o plano.", workflow={"mode": "harness"})
        ]))
    models = [
        ScriptedModel([
            ModelStep(output=[function_call("write_file", {"filepath": ".documents/project-charter.md", "content": "# TAP"}, call_id="tap")]),
            ModelStep(output=[assistant_message("TAP gerada; requisitos ainda em revisão.")]),
        ]),
        ScriptedModel([
            ModelStep(output=[function_call("write_file", {"filepath": "forbidden.py", "content": "forbidden"}, call_id="forbidden")]),
            ModelStep(output=[assistant_message("Não foi possível escrever o código.")]),
        ]),
    ]
    monkeypatch.setattr(runtime, "model_client", lambda config: (models.pop(0), None))
    monkeypatch.setattr(main.agent, "load_agent_config", lambda: {
        "model":"test-model","api_key":"fake-test-key","enabled_tools": ["read_file", "write_file", "patch_file", "execute_command"]})
    with SessionLocal() as db:
        project = Project(name="harness-sdk-test", path=str(root))
        db.add(project)
        db.commit()
        project_id = project.id
    try:
        client = TestClient(main.app)
        response = client.post(f"/api/projects/{project_id}/agent/run",
                               headers={"Authorization": f"Bearer {main.API_KEY}"},
                               json={"prompt": "/harness"})
        assert response.status_code == 200, response.text
        events = [json.loads(line[6:]) for line in response.text.splitlines() if line.startswith("data: ")]
        assert events[-1]["type"] == "error", events
        assert (root / ".documents" / "project-charter.md").read_text() == "# TAP"
        assert not (root / "forbidden.py").exists()
        trace = [item for item in events if item["type"] == "skills_activated"][-1]["skills"][0]
        assert [step["status"] for step in trace["workflow"]["steps"]] == ["returned", "failed", "pending"]
        assert not models
    finally:
        with SessionLocal() as db:
            db.delete(db.get(Project, project_id))
            db.commit()
