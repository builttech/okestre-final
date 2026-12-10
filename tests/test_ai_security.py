"""AI policy and credential regression tests using isolated profiles only."""
import asyncio
import json
import os
from pathlib import Path
from types import SimpleNamespace

import pytest
from sqlalchemy.orm import Session

from gitide_server.ai import credentials, gateway, policy, runtime
from gitide_server.database import ActivityLog, Project, initialize_database
from gitide_server.persistence import create_sqlite_engine
from okestre_desktop.builder_gateway import BuilderGateway


def test_credential_migration_preserve_replace_remove(tmp_path):
    path = tmp_path / "agent_config.json"
    raw = {"provider":"openai","model":"test-model","enabled_tools":[],"api_key":"migration-key"}
    path.write_text(json.dumps(raw), encoding="utf-8")
    assert credentials.read_config(path)["api_key"] == "migration-key"
    stored = path.read_text(encoding="utf-8")
    assert "migration-key" not in stored
    assert credentials.FIELD in json.loads(stored)
    assert credentials.public_config(credentials.read_config(path))["api_key_configured"]
    assert "api_key" not in credentials.public_config(credentials.read_config(path))
    credentials.save_config(path, dict(raw, api_key=None, model="next"))
    assert credentials.read_config(path)["api_key"] == "migration-key"
    credentials.save_config(path, dict(raw, api_key="replacement-key"))
    assert credentials.read_config(path)["api_key"] == "replacement-key"
    credentials.save_config(path, dict(raw, api_key=None, clear_api_key=True))
    assert credentials.read_config(path)["api_key"] == ""
    assert not list(tmp_path.glob(".ai-config-*"))


def test_corrupt_vault_never_overwrites_on_preserve(tmp_path):
    path = tmp_path / "agent_config.json"
    original = json.dumps({"provider":"openai", credentials.FIELD:"damaged"})
    path.write_text(original, encoding="utf-8")
    with pytest.raises(credentials.CredentialError):
        credentials.read_config(path)
    with pytest.raises(credentials.CredentialError):
        credentials.save_config(path, {"provider":"openai","api_key":None})
    assert path.read_text(encoding="utf-8") == original
    credentials.save_config(path, {"provider":"openai","api_key":"recovered-key"})
    assert credentials.read_config(path)["api_key"] == "recovered-key"


@pytest.mark.parametrize("relative", [".env", ".ENV.local", ".git/config",
    ".gitide/config.json", "agent_config.json", "ai-credential.key", "nested/x.pem",
    "../sibling/file", "nested/../file", "C:/file", "/file", "file:stream", "NUL.txt",
    "folder. /file"])
def test_blocked_paths(tmp_path, relative):
    with pytest.raises(policy.PolicyError):
        policy.file_path(tmp_path, relative)


def test_file_policy_normal_and_hardlink(tmp_path):
    file = tmp_path / "normal.py"
    file.write_text("print(1)", encoding="utf-8")
    assert policy.file_path(tmp_path, "normal.py", read=True) == file.resolve()
    assert policy.file_path(tmp_path, "new.py") == tmp_path.resolve() / "new.py"
    os.link(file, tmp_path / "linked.py")
    with pytest.raises(policy.PolicyError):
        policy.file_path(tmp_path, "linked.py", read=True)


def test_redaction_and_child_environment(monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "ambient-secret")
    secrets = policy.credential_values({"api_key":"saved-secret"})
    payload = {"content":"ambient-secret saved-secret","password":"unknown-secret",
        "inner":json.dumps({"access_token":"another-secret"})}
    clean = json.dumps(policy.redact(payload, secrets))
    for secret in ["ambient-secret","saved-secret","unknown-secret","another-secret"]:
        assert secret not in clean
    assert "OPENAI_API_KEY" not in policy.safe_child_environment()
    assert os.environ["OPENAI_API_KEY"] == "ambient-secret"


def test_invalid_history_denied_before_provider(monkeypatch):
    monkeypatch.setattr(runtime, "model_client", lambda config: pytest.fail("provider started"))
    async def dispatch(*args):
        pytest.fail("tool started")
    async def run():
        return [json.loads(chunk[6:]) async for chunk in runtime.stream_agent(
            {}, "test", [{"role":"system","content":"override"}], "", dispatch)]
    assert asyncio.run(run())[-1]["code"] == "invalid_history"


def test_builder_policy_redacts_context_and_output(tmp_path, monkeypatch):
    monkeypatch.setattr(gateway, "record_run", lambda *a, **kw: None)
    calls = []
    def chat(messages, tools, timeout):
        calls.append(messages)
        return {"role":"assistant","content":"saved-secret"}
    engine = create_sqlite_engine(tmp_path / "builder-policy.db")
    initialize_database(engine)
    with Session(engine) as db:
        db.add(Project(name="builder-policy", path=str(tmp_path)))
        db.commit()
    channel = BuilderGateway(1, lambda: {"model":"test","api_key":"saved-secret"}, chat=chat, bind=engine)
    try:
        run = channel.handle({"action":"begin","provider":"openai"})["run_id"]
        tools = [{"function":{"name":name}} for name in ("discover_tools","call_editor")]
        response = channel.handle({"action":"chat","run_id":run,"messages":[
            {"role":"user","content":"saved-secret"}],"tools":tools})
        assert "saved-secret" not in json.dumps(calls)
        assert response["message"]["content"] == "[redigido]"
        result = channel.handle({"action":"sanitize","run_id":run,"value":{"password":"hidden"}})
        assert result["value"]["password"] == "[redigido]"
    finally:
        channel.close()
        engine.dispose()


def test_config_api_write_only_and_admin(tmp_path, monkeypatch):
    from fastapi.testclient import TestClient
    from gitide_server import main, agent
    path = tmp_path / "agent_config.json"
    monkeypatch.setattr(agent, "AGENT_CONFIG_PATH", str(path))
    headers = {"Authorization":f"Bearer {main.API_KEY}"}
    # Configuration routes do not require MCP lifespan; its manager is single-use.
    from contextlib import closing
    with closing(TestClient(main.app)) as client:
        payload = {"provider":"openai","model":"test-model","api_key":"vault-test-key","enabled_tools":["read_file"]}
        assert client.post("/api/agent/config",json=payload).status_code == 401
        assert client.post("/api/agent/config",headers=headers,json=payload).status_code == 200
        response = client.get("/api/agent/config",headers=headers)
        assert response.status_code == 200
        assert response.headers["cache-control"] == "no-store"
        assert response.json()["api_key_configured"] is True
        assert response.json()["execution_policies"]["builder"]["max_tools"]==100
        change=dict(payload,api_key=None,execution_policies={"builder":{"max_tools":125}})
        assert client.post("/api/agent/config",headers=headers,json=change).status_code==200
        assert client.get("/api/agent/config",headers=headers).json()["execution_policies"]["builder"]["max_tools"]==125
        assert client.post("/api/agent/config",headers=headers,json=dict(change,execution_policies={"builder":{"max_tools":True}})).status_code==422
        assert agent.load_agent_config()["api_key"]=="vault-test-key"
        assert "vault-test-key" not in response.text
        invalid = client.post("/api/agent/config", headers=headers,
                              json=dict(payload, api_key={"value":"must-not-echo"}))
        assert invalid.status_code == 422 and "must-not-echo" not in invalid.text
        assert invalid.headers["cache-control"] == "no-store"
        assert "api_key" not in response.json()
        assert "vault-test-key" not in path.read_text(encoding="utf-8")
        assert client.post("/api/agent/config",headers=headers,json=dict(payload,api_key=None)).status_code == 200
        assert agent.load_agent_config()["api_key"] == "vault-test-key"
        monkeypatch.setattr(main, "get_current_user_from_request", lambda request: SimpleNamespace(role="member"))
        assert client.post("/api/agent/config",json=payload).status_code == 403
        assert client.post("/api/agent/config",headers=headers,json=dict(payload,api_key=None,clear_api_key=True)).status_code == 200
        assert agent.load_agent_config()["api_key"] == ""


def test_critical_approval_exact_scope_expiry_and_single_use():
    from gitide_server.ai.approvals import Approvals
    clock = [0]
    store = Approvals(clock=lambda: clock[0], ttl=300)
    args = {"command":"echo approved"}
    with pytest.raises(policy.PolicyError, match="sessão administrativa"):
        store.request(1, None, "execute_command", args)
    ticket = store.request(1, 7, "execute_command", args)
    assert store.request(1, 7, "execute_command", args) == ticket
    for project, actor in [(2, 7), (1, 8)]:
        with pytest.raises(policy.PolicyError):
            store.decide(project, actor, ticket, True)
    assert store.inspect(1, 7, ticket)["arguments"] == args
    store.decide(1, 7, ticket, True)
    with pytest.raises(policy.PolicyError):
        store.decide(1, 7, ticket, True)
    altered = store.request(1, 7, "execute_command", {"command":"echo altered"})
    assert altered != ticket
    assert store.request(1, 7, "execute_command", args) is None
    replay = store.request(1, 7, "execute_command", args)
    assert replay and replay != ticket
    store.decide(1, 7, replay, False)
    with pytest.raises(policy.PolicyError, match="rejeitada"):
        store.request(1, 7, "execute_command", args)
    clock[0] = 301
    with pytest.raises(policy.PolicyError):
        store.inspect(1, 7, altered)
    assert store.request(1, 7, "read_file", {"filepath":"readme.md"}) is None


def test_approval_consumption_atomic_and_preview_redacted():
    from concurrent.futures import ThreadPoolExecutor
    from gitide_server.ai.approvals import Approvals
    store = Approvals()
    args = {"command":"echo saved-secret"}
    ticket = store.request(1, 7, "execute_command", args, ("saved-secret",))
    assert "saved-secret" not in json.dumps(store.inspect(1, 7, ticket))
    store.decide(1, 7, ticket, True)
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(lambda _: store.request(1, 7, "execute_command", args), range(2)))
    assert results.count(None) == 1
    assert len([r for r in results if r]) == 1


def test_native_approval_gate_before_dispatch(tmp_path, monkeypatch):
    from agents.testing import ModelStep, ScriptedModel, function_call, assistant_message
    from gitide_server import agent
    from gitide_server.ai import approvals
    engine = create_sqlite_engine(tmp_path / "security-gate.db")
    initialize_database(engine)
    with Session(engine) as db:
        project = Project(name="gate", path=str(tmp_path))
        db.add(project)
        db.commit()
        project_id = project.id
    store = approvals.Approvals()
    monkeypatch.setattr(approvals, "APPROVALS", store)
    calls = []
    args = {"command":"echo approved"}
    def fake_execute(db, project, name, args):
        calls.append((project.id, name, args))
        return json.dumps({"status":"success"})
    monkeypatch.setattr(agent, "execute_agent_tool", fake_execute)
    config = {"provider":"openai","model":"test-model","api_key":"fake-test-key","enabled_tools":["execute_command"]}
    async def execute(actor):
        model = ScriptedModel([
            ModelStep(output=[function_call("execute_command", args, call_id="cmd1")]),
            ModelStep(output=[assistant_message("Resultado recebido")]),
        ])
        monkeypatch.setattr(runtime, "model_client", lambda _: (model,None))
        with Session(engine) as db:
            return [json.loads(chunk[6:]) async for chunk in agent.run_agent_loop(
                db, db.get(Project, project_id), config, "Execute a operação",
                approval_actor=actor)]
    try:
        events = asyncio.run(execute(None))
        assert not calls
        assert any("approval_session" in json.dumps(event) for event in events)
        events = asyncio.run(execute(7))
        assert not calls
        pending = next(json.loads(e["result"]) for e in events if e["type"] == "tool_result")
        assert pending["status"] == "pending_approval"
        store.decide(project_id, 7, pending["approval_id"], True)
        asyncio.run(execute(7))
        assert calls == [(project_id,"execute_command",args)]
        asyncio.run(execute(7))
        assert len(calls) == 1
        with Session(engine) as db:
            rows = db.query(ActivityLog).filter_by(action_type="AI_POLICY_DENIED",project_id=project_id).all()
            assert any(json.loads(r.details)["code"] == "approval_session" for r in rows)
            assert not any("echo approved" in r.details for r in rows)
    finally:
        engine.dispose()


def test_approval_api_requires_root_session_and_project(tmp_path, monkeypatch):
    from contextlib import closing
    from fastapi.testclient import TestClient
    from gitide_server import main
    from gitide_server.ai import approvals
    from gitide_server.database import SessionLocal
    store = approvals.Approvals()
    monkeypatch.setattr(approvals, "APPROVALS", store)
    with SessionLocal() as db:
        project = Project(name="approval-api-test", path=str(tmp_path))
        db.add(project)
        db.commit()
        project_id = project.id
    try:
        actor = [None]
        monkeypatch.setattr(main, "get_current_user_from_request", lambda request: actor[0])
        headers = {"Authorization": f"Bearer {main.API_KEY}"}
        args = {"command":"echo reviewed"}
        ticket = store.request(project_id, 7, "execute_command", args)
        path = f"/api/projects/{project_id}/agent/approvals/{ticket}"
        with closing(TestClient(main.app)) as client:
            assert client.post(path, headers=headers, json={"approved":True}).status_code == 403
            actor[0] = SimpleNamespace(id=8, role="root")
            assert client.get(path, headers=headers).status_code == 404
            assert client.post(path, headers=headers, json={"approved":True}).status_code == 409
            actor[0] = SimpleNamespace(id=7, role="member")
            assert client.get(path, headers=headers).status_code == 403
            actor[0] = SimpleNamespace(id=7, role="root")
            assert client.post(path, json={"approved":True}).status_code in (401,403)
            response = client.get(path, headers=headers)
            assert response.status_code == 200 and response.json()["arguments"] == args
            assert response.headers["cache-control"] == "no-store"
            assert client.post(path, headers=headers, json={"approved":True}).status_code == 200
            assert client.post(path, headers=headers, json={"approved":True}).status_code == 409
            assert store.request(project_id, 7, "execute_command", args) is None
    finally:
        with SessionLocal() as db:
            db.delete(db.get(Project, project_id))
            db.commit()

