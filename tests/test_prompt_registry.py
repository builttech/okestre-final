"""Prompt Registry: migration, scope, immutable history, rollback and run attribution."""
import asyncio
import json
from concurrent.futures import ThreadPoolExecutor
from types import SimpleNamespace

import pytest
from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError

from gitide_server.ai.prompt_registry import DEFAULTS, Registry, RegistryError, digest
from gitide_server.database import ActivityLog, Project, initialize_database
from gitide_server.persistence import create_sqlite_engine


@pytest.fixture
def registry(tmp_path):
    engine = create_sqlite_engine(tmp_path / "prompts.db")
    initialize_database(engine)
    with Session(engine) as db:
        db.add_all([Project(name="first", path=str(tmp_path)), Project(name="second", path=str(tmp_path / "second"))])
        db.commit()
    try:
        yield Registry(engine), engine
    finally:
        engine.dispose()


def test_default_publish_history_rollback_and_scope(registry):
    store, engine = registry
    key = "native.agent"
    default = store.resolve(1, key)
    assert default.body == DEFAULTS[key] and default.version == default.revision == 0
    a = store.publish(1, key, "Responder em português.", 0, 7)
    b = store.publish(1, key, "Responder em inglês.", 1, 7)
    assert (a.version, b.version, b.revision) == (1, 2, 2)
    assert b.sha256 == digest(b.body)
    assert store.resolve(1, key, 1) == type(a)(a.key, a.version, 2, a.body, a.sha256)
    assert store.resolve(2, key).body == default.body
    with pytest.raises(RegistryError, match="indisponível"):
        store.resolve(2, key, 1)
    with pytest.raises(RegistryError, match="indisponível"):
        store.activate(2, key, 1, 0, 7)
    with pytest.raises(RegistryError, match="mudou"):
        store.publish(1, key, "concurrent", 1, 7)
    restored = store.activate(1, key, 1, 2, 7)
    assert restored.revision == 3 and restored.body == a.body
    assert store.activate(1, key, 0, 3, 7).body == default.body
    assert store.resolve(1, key).revision == 4
    assert [v["version"] for v in store.history(1, key)["versions"]] == [2, 1, 0]
    assert store.publish(1, key, "terceira versão", 4, 7).version == 3
    assert store.resolve(1, "native.contextual").revision == 0
    with Session(engine) as db:
        logs = db.query(ActivityLog).filter_by(action_type="AI_PROMPT_VERSION").all()
        assert len(logs) == 5
        assert all("Responder" not in row.details for row in logs)
        assert all(json.loads(row.details)["actor_id"] == 7 for row in logs)


def test_concurrent_publish_is_compare_and_swap(registry):
    store, _ = registry
    def publish(body):
        try:
            return store.publish(1, "native.agent", body, 0, 7).version
        except RegistryError as exc:
            return exc.code
    with ThreadPoolExecutor(max_workers=2) as workers:
        results = list(workers.map(publish, ["primeiro", "segundo"]))
    assert sorted(map(str, results)) == ["1", "revision_conflict"]
    assert len(store.history(1, "native.agent")["versions"]) == 2


def test_immutable_history_and_project_deletion(registry):
    store, engine = registry
    store.publish(1, "native.agent", "texto", 0, 7)
    with pytest.raises(IntegrityError):
        with engine.begin() as db:
            db.exec_driver_sql("UPDATE ai_prompt_versions SET body='mutated'")
    with Session(engine) as db:
        db.delete(db.get(Project, 1))
        db.commit()
    with engine.connect() as db:
        assert db.exec_driver_sql("SELECT COUNT(*) FROM ai_prompt_heads").scalar() == 0
        assert db.exec_driver_sql("SELECT COUNT(*) FROM ai_prompt_versions").scalar() == 0
        assert db.exec_driver_sql("PRAGMA foreign_key_check").all() == []


@pytest.mark.parametrize("body", ["", "   ", "a" * 8193, "x\x00", "saved-secret",
    "sk-" + "x" * 24])
def test_reject_invalid_and_known_secrets(registry, body):
    store, _ = registry
    with pytest.raises(RegistryError):
        store.publish(1, "native.agent", body, 0, 7, secrets=("saved-secret",))
    assert store.resolve(1, "native.agent").revision == 0


def test_run_uses_pinned_template_and_records_only_reference(registry, monkeypatch):
    from gitide_server import agent
    from gitide_server.ai import runtime
    from agents.testing import ModelStep, ScriptedModel, assistant_message
    store, engine = registry
    template = store.publish(1, "native.agent", "GUIDANCE_MARKER", 0, 7)
    model = ScriptedModel([ModelStep(output=[assistant_message("ok")])])
    seen = []
    original = runtime._stream_openai
    async def capture(config, prompt, history, instructions, dispatch, **kwargs):
        seen.append(instructions)
        # Activate a different version after the request resolved the snapshot.
        store.publish(1, "native.agent", "NEXT_MARKER", 1, 7)
        async for event in original(config, prompt, history, instructions, dispatch, **kwargs):
            yield event
    monkeypatch.setattr(runtime, "_stream_openai", capture)
    monkeypatch.setattr(runtime, "model_client", lambda _: (model, None))
    async def run():
        with Session(engine) as db:
            return [json.loads(chunk[6:]) async for chunk in agent.run_agent_loop(
                db, db.get(Project, 1), {"provider":"openai","model":"test-model","api_key":"fake-test-key","enabled_tools":[]},
                "PRIVATE_INPUT", system_context="PRIVATE_CONTEXT")]
    events = asyncio.run(run())
    assert events[-1]["type"] == "final"
    assert "GUIDANCE_MARKER" in seen[0] and "NEXT_MARKER" not in seen[0]
    assert "Use chamadas nativas de ferramentas." in seen[0]
    assert "PRIVATE_CONTEXT" in seen[0]
    assert events[-1]["prompt_ref"] == template.metadata()
    with Session(engine) as db:
        details = db.query(ActivityLog).filter_by(action_type="AI_RUN",project_id=1).one().details
        assert json.loads(details)["prompt"] == template.metadata()
        assert not any(marker in details for marker in ("GUIDANCE_MARKER","PRIVATE_INPUT","PRIVATE_CONTEXT"))
    assert "PRIVATE_CONTEXT" not in json.dumps(store.history(1,"native.agent"))


def test_admin_api_scope_revision_and_validation(tmp_path, monkeypatch):
    from contextlib import closing
    from fastapi.testclient import TestClient
    from gitide_server import main
    from gitide_server.database import SessionLocal
    with SessionLocal() as db:
        db.add(Project(name="prompt-api-test",path=str(tmp_path)))
        db.commit()
        pid = db.query(Project).filter_by(name="prompt-api-test").one().id
    actor = [None]
    monkeypatch.setattr(main, "get_current_user_from_request", lambda req: actor[0])
    monkeypatch.setattr(main.agent, "load_agent_config", lambda: {"api_key":"known-secret"})
    headers = {"Authorization": f"Bearer {main.API_KEY}"}
    base = f"/api/projects/{pid}/agent/prompts"
    try:
        with closing(TestClient(main.app)) as client:
            assert client.get(base, headers=headers).status_code == 403
            actor[0] = SimpleNamespace(id=7,role="member")
            assert client.get(base,headers=headers).status_code == 403
            actor[0] = SimpleNamespace(id=7,role="root")
            response = client.get(base,headers=headers)
            assert response.status_code == 200 and response.headers["cache-control"] == "no-store"
            path = base + "/native.agent"
            assert client.post(path+"/publish",headers=headers,json={"body":"known-secret","expected_revision":0}).status_code == 422
            invalid = client.post(path+"/publish",headers=headers,json={"body":{"value":"no-echo"},"expected_revision":0})
            assert invalid.status_code == 422 and "no-echo" not in invalid.text
            payload = {"body":"Projeto: orientar respostas.", "expected_revision":0}
            assert client.post(path+"/publish",headers=headers,json=payload).status_code == 200
            assert client.post(path+"/publish",headers=headers,json=payload).status_code == 409
            assert client.get(path+"/versions/1",headers=headers).json()["body"] == payload["body"]
            assert client.post(path+"/activate",headers=headers,json={"version":0,"expected_revision":1}).json()["version"] == 0
            assert client.get(path,headers=headers).json()["active"]["revision"] == 2
    finally:
        with SessionLocal() as db:
            db.delete(db.get(Project,pid));db.commit()


def test_schema3_upgrade_preserves_versions(tmp_path, monkeypatch):
    from gitide_server import database
    engine = create_sqlite_engine(tmp_path / "upgrade.db")
    try:
        monkeypatch.setattr(database, "SCHEMA_VERSION", 3)
        # Build the exact schema-3 migration independently of the current
        # initializer's schema-4 branch.
        from gitide_server.ai.prompt_registry import install
        with engine.begin() as db:
            database.Base.metadata.create_all(db)
            db.exec_driver_sql("CREATE TABLE okestre_schema_migrations(version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)")
            db.exec_driver_sql("INSERT INTO okestre_schema_migrations VALUES (1,CURRENT_TIMESTAMP),(2,CURRENT_TIMESTAMP),(3,CURRENT_TIMESTAMP)")
            install(db)
            db.exec_driver_sql("INSERT INTO projects(id,name,path,storage_kind,created_at) VALUES(1,'existing','project','server',CURRENT_TIMESTAMP)")
        store = Registry(engine)
        before = store.publish(1,"native.agent","Preserve me",0,7)
        monkeypatch.setattr(database, "SCHEMA_VERSION", 4)
        initialize_database(engine)
        initialize_database(engine)
        assert store.resolve(1,"native.agent")==before
        assert store.resolve(1,"builder.visual").version==0
        assert store.resolve(1,"completion.guidance").body==""
    finally:
        engine.dispose()


def test_completion_guidance_openai_and_codex(registry, monkeypatch):
    from gitide_server import database
    from gitide_server.ai import gateway, codex
    store, engine = registry
    monkeypatch.setattr(database,"engine",engine)
    template = store.publish(1,"completion.guidance","GUIDANCE_COMPLETION",0,7)
    calls=[]
    class Client:
        def __init__(self, **kwargs):
            self.chat=SimpleNamespace(completions=SimpleNamespace(create=self.create))
        def __enter__(self): return self
        def __exit__(self,*args): pass
        def create(self,**kwargs):
            calls.append(kwargs)
            return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content='{"ok":true}'))])
    monkeypatch.setattr("openai.OpenAI",Client)
    scope=gateway.Scope(1,"completion")
    assert gateway.complete_text("openai","test","fake",[{"role":"user","content":"INPUT_MARKER"}],"JSON_CONTRACT",scope=scope)=='{"ok":true}'
    assert "GUIDANCE_COMPLETION" in calls[0]["messages"][0]["content"]
    assert "JSON_CONTRACT" in calls[0]["messages"][1]["content"]
    assert calls[0]["response_format"]=={"type":"json_object"}
    seen=[]
    async def fake_codex(config,prompt,history,instructions,dispatch):
        seen.append(instructions)
        yield 'data: '+json.dumps({"type":"final","content":"ok"})+'\n\n'
    monkeypatch.setattr(codex,"stream_codex",fake_codex)
    assert gateway.complete_text("codex-cli","","",[{"role":"user","content":"INPUT_MARKER"}],"JSON_CONTRACT",scope=scope)=="ok"
    assert "GUIDANCE_COMPLETION" in seen[0] and "JSON_CONTRACT" in seen[0]
    with Session(engine) as db:
        rows=db.query(ActivityLog).filter_by(action_type="AI_RUN").all()
        assert len(rows)==2
        assert all(json.loads(row.details)["prompt"]==template.metadata() for row in rows)
        assert all("GUIDANCE_COMPLETION" not in row.details and "INPUT_MARKER" not in row.details for row in rows)
