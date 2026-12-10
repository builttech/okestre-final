"""Offline gateway contracts; no real credentials or model charges."""
import asyncio
from contextlib import aclosing
import json
from types import SimpleNamespace

import pytest
from agents.testing import ModelStep, ScriptedModel, assistant_message, function_call
from sqlalchemy.orm import Session

from gitide_server.ai import gateway, runtime
from gitide_server.database import ActivityLog, Project, initialize_database
from gitide_server.persistence import create_sqlite_engine


def test_provider_registry_and_preflight(monkeypatch):
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    assert gateway.configured("codex-cli", "", "")
    assert not gateway.configured("openai", "test-model", "")
    monkeypatch.setenv("OPENAI_API_KEY", "dummy-key")
    assert gateway.configured("openai", "test-model", "")
    assert not gateway.configured("ollama", "test-model", "dummy-key")
    assert gateway.discovery_client({"provider": "codex-cli", "api_key": "dummy-key"}, 1) is None


@pytest.mark.parametrize("config", [
    {"provider": "unknown"}, {"provider": None}, {"provider": ""},
    {"timeout_seconds": -1}, {"max_turns": True},
    {"max_tool_calls": 0}, {"enabled_tools": ["unregistered"]},
])
def test_invalid_configuration(config):
    with pytest.raises(gateway.GatewayError):
        gateway.prepare_config(config)


def test_config_normalization_without_mutation():
    config = {"provider": "codex-cli", "timeout_seconds": 1000, "max_tool_calls": 100,
              "enabled_tools": ["read_file", "read_file"]}
    provider, normalized = gateway.prepare_config(config)
    assert provider.accounting == "codex_account"
    assert normalized["timeout_seconds"] == 1000
    assert normalized["idle_seconds"] == 180
    assert normalized["max_tool_calls"] == 60
    assert normalized["enabled_tools"] == ["read_file"]
    assert config["timeout_seconds"] == 1000


def test_admission_releases_slots_on_exception():
    admission = gateway.Admission(maximum=2, per_project=1)
    provider = gateway.PROVIDERS["openai"]
    first = gateway.Run(provider, gateway.Scope(1))
    second = gateway.Run(provider, gateway.Scope(1))
    other = gateway.Run(provider, gateway.Scope(2))
    third = gateway.Run(provider, gateway.Scope(3))
    with pytest.raises(RuntimeError):
        with admission.acquire(first):
            with pytest.raises(gateway.GatewayError, match="simultâneas"):
                with admission.acquire(second):
                    pytest.fail("same project admitted")
            with admission.acquire(other):
                with pytest.raises(gateway.GatewayError):
                    with admission.acquire(third):
                        pytest.fail("global limit ignored")
            raise RuntimeError("test cancellation")
    assert not admission.active
    with admission.acquire(second):
        assert second.id in admission.active


def test_stream_run_metadata_and_project_isolation(tmp_path):
    engine = create_sqlite_engine(tmp_path / "gateway.db")
    try:
        initialize_database(engine)
        with Session(engine) as db:
            project = Project(name="gateway", path="project")
            other = Project(name="other", path="other")
            db.add_all([project, other])
            db.flush()
            project_id, other_id = project.id, other.id
            db.commit()
        model = ScriptedModel([
            ModelStep(output=[function_call("read_file", {"filepath": "private-path"}, call_id="call-1")]),
            ModelStep(output=[assistant_message("private-answer")]),
        ])
        async def dispatch(*args):
            return "private-result"
        async def run():
            return [json.loads(chunk[6:]) async for chunk in runtime.stream_agent(
                {"provider": "openai", "enabled_tools": ["read_file"]},
                "private-prompt", [], "private-instructions", dispatch,
                model_override=model, scope=gateway.Scope(project_id, "page"), bind=engine)]
        events = asyncio.run(run())
        assert events[-1]["type"] == "final"
        assert len({e["run_id"] for e in events}) == 1
        assert {e["provider"] for e in events} == {"openai"}
        with Session(engine) as db:
            row = db.query(ActivityLog).filter_by(project_id=project_id, action_type="AI_RUN").one()
            details = json.loads(row.details)
            assert details["run_id"] == events[-1]["run_id"]
            assert details["outcome"] == "completed"
            assert details["operation"] == "page"
            assert details["tool_calls"] == 1
            assert "private-" not in row.details
            assert db.query(ActivityLog).filter_by(project_id=other_id).count() == 0
    finally:
        engine.dispose()


def test_stream_close_releases_admission(monkeypatch):
    admission = gateway.Admission(1, 1)
    monkeypatch.setattr(gateway, "ADMISSION", admission)
    model = ScriptedModel([ModelStep(output=[assistant_message("ok")])])
    async def unused(*args):
        pytest.fail("unexpected dispatch")
    async def run():
        async with aclosing(runtime.stream_agent({}, "hello", [], "", unused, model_override=model)) as stream:
            assert json.loads((await anext(stream))[6:])["type"] == "start"
            assert len(admission.active) == 1
        assert not admission.active
    asyncio.run(run())


def test_tool_limit_prevents_second_side_effect():
    calls = []
    async def dispatch(name, args):
        calls.append(args)
        return "done"
    model = ScriptedModel([
        ModelStep(output=[function_call("read_file", {"filepath": "a"}, call_id="a")]),
        ModelStep(output=[function_call("read_file", {"filepath": "b"}, call_id="b")]),
        ModelStep(output=[assistant_message("done")]),
    ])
    async def run():
        return [json.loads(chunk[6:]) async for chunk in runtime.stream_agent(
            {"enabled_tools": ["read_file"], "max_tool_calls": 1}, "test", [], "", dispatch, model_override=model)]
    events = asyncio.run(run())
    assert len(calls) == 1
    assert events[-1]["type"] == "error"
    assert events[-1]["code"] == "tool_limit"


def test_completion_uses_explicit_model_without_retry(monkeypatch, tmp_path):
    from gitide_server import database
    engine = create_sqlite_engine(tmp_path / "completion.db")
    initialize_database(engine)
    with Session(engine) as db:
        db.add(Project(name="completion", path=str(tmp_path)))
        db.commit()
    monkeypatch.setattr(database, "engine", engine)
    requests = []
    def create(**kwargs):
        requests.append(kwargs)
        return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content='{"text":"ok"}'))])
    class FakeClient:
        def __init__(self, **kwargs):
            assert kwargs["api_key"] == "dummy-key"
            assert kwargs["max_retries"] == 0
            self.chat = SimpleNamespace(completions=SimpleNamespace(create=create))
        def __enter__(self):
            return self
        def __exit__(self, *args):
            pass
    monkeypatch.setattr("openai.OpenAI", FakeClient)
    assert gateway.complete_text("openai", "chosen-model", "dummy-key", [{"role":"user","content":"hello"}], "JSON") == '{"text":"ok"}'
    assert requests[0]["model"] == "chosen-model"
    assert requests[0]["response_format"] == {"type": "json_object"}
    monkeypatch.setattr(gateway, "record_run", lambda *a, **k: None)
    client = gateway.discovery_client({"provider":"openai","model":"chosen-model","api_key":"dummy-key"}, 1)
    client.chat.completions.create(model="chosen-model", messages=[])
    assert "response_format" not in requests[-1]
    with pytest.raises(gateway.GatewayError):
        client.chat.completions.create(model="another-model", messages=[])
    assert len(requests) == 2
    engine.dispose()


def test_no_api_fallback_after_codex_failure(monkeypatch):
    async def failed(*args, **kwargs):
        yield 'data: {"type":"error","code":"unavailable","content":"Codex unavailable"}\n\n'
    monkeypatch.setattr("gitide_server.ai.codex.stream_codex", failed)
    monkeypatch.setattr("openai.OpenAI", lambda **kwargs: pytest.fail("Unexpected billable API"))
    with pytest.raises(gateway.GatewayError, match="Codex unavailable"):
        gateway.complete_text("codex-cli", "", "dummy-key", [], "test")
