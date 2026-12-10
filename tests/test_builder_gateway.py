"""Builder private IPC and admission contracts; no live provider charges."""
import json
import pytest
from sqlalchemy.orm import Session
from gitide_server.ai import gateway
from gitide_server.database import ActivityLog, Project, initialize_database
from gitide_server.persistence import create_sqlite_engine
from okestre_desktop.builder_gateway import BuilderGateway


@pytest.fixture
def channels(tmp_path, monkeypatch):
    engine = create_sqlite_engine(tmp_path / "builder-gateway.db")
    initialize_database(engine)
    with Session(engine) as db:
        db.add_all([Project(name="a", path="a"), Project(name="b", path="b")])
        db.commit()
    admission = gateway.Admission(2, 1)
    monkeypatch.setattr(gateway, "ADMISSION", admission)
    config = lambda: {"model": "test-model", "api_key": "private-key"}
    calls = []
    def chat(messages, tools, timeout):
        calls.append((messages, tools, timeout))
        return {"role": "assistant", "content": "private-answer"}
    a = BuilderGateway(1, config, chat=chat, bind=engine)
    b = BuilderGateway(2, config, chat=chat, bind=engine)
    try:
        yield a, b, admission, engine, calls
    finally:
        a.close()
        b.close()
        engine.dispose()


def begin(channel, provider="codex-cli"):
    return channel.handle({"action": "begin", "provider": provider})["run_id"]


def test_shared_admission_and_scope(channels):
    a, b, admission, engine, _ = channels
    run_id = begin(a)
    with pytest.raises(gateway.GatewayError):
        begin(a)
    with pytest.raises(gateway.GatewayError):
        with admission.acquire(gateway.Run(gateway.PROVIDERS["openai"], gateway.Scope(1))):
            pytest.fail("native bypass")
    other_id = begin(b)
    with pytest.raises(gateway.GatewayError, match="indisponível"):
        b.handle({"action": "tool", "run_id": run_id})
    a.handle({"action": "tool", "run_id": run_id})
    a.handle({"action": "finish", "run_id": run_id, "outcome": "completed"})
    b.close()
    assert not admission.active
    with Session(engine) as db:
        rows = db.query(ActivityLog).filter_by(action_type="AI_RUN").all()
        by_id = {row.project_id: json.loads(row.details) for row in rows}
        assert by_id[1]["run_id"] == run_id
        assert by_id[1]["tool_calls"] == 1
        assert by_id[1]["operation"] == "builder"
        assert by_id[2]["run_id"] == other_id
        assert by_id[2]["outcome"] == "interrupted"


def test_provider_binding_and_limits(channels):
    a, b, _, _, calls = channels
    with pytest.raises(gateway.GatewayError):
        a.handle({"action":"begin","provider":"codex-cli","project_id":2})
    run_id = begin(a)
    for _ in range(150):
        a.handle({'action':'tool','run_id':run_id,'kind':'discovery'})
    with pytest.raises(gateway.GatewayError) as exc:
        a.handle({'action':'tool','run_id':run_id,'kind':'discovery'})
    assert exc.value.code == 'discovery_limit'
    assert a.run.tool_calls == 0
    for _ in range(100):
        a.handle({"action":"tool","run_id":run_id})
    with pytest.raises(gateway.GatewayError) as exc:
        a.handle({"action":"tool","run_id":run_id})
    assert exc.value.code == "tool_limit"
    with pytest.raises(gateway.GatewayError):
        a.handle({"action":"chat","run_id":run_id,"messages":[],"tools":[]})
    assert not calls
    a.close()
    run_id = begin(a)
    a.run.started -= 1801
    with pytest.raises(gateway.GatewayError) as exc:
        a.handle({"action":"tool","run_id":run_id})
    assert exc.value.code == "timeout"


def test_builder_finish_records_failure_and_clears_knowledge(channels):
    a, _, admission, engine, _ = channels
    run_id = begin(a)
    a.knowledge = object()
    a.handle({"action":"finish","run_id":run_id,"outcome":"error","failure_code":"tool_limit"})
    assert a.knowledge is None and not admission.active
    second = begin(a)
    a.handle({"action":"finish","run_id":second,"outcome":"error","failure_code":"private-content"})
    with Session(engine) as db:
        records = [json.loads(row.details) for row in db.query(ActivityLog).filter_by(action_type="AI_RUN").all()]
        first = next(row for row in records if row["run_id"] == run_id)
        other = next(row for row in records if row["run_id"] == second)
        assert first["outcome"] == "error" and first["failure_code"] == "tool_limit"
        assert "failure_code" not in other
        assert "private-content" not in json.dumps(records)


def test_openai_chat_is_pinned_and_metadata_excludes_payload(channels):
    a, _, admission, engine, calls = channels
    run_id = a.handle({"action":"begin","provider":"openai","model":"explicit-model"})["run_id"]
    assert a.model == "explicit-model"
    tools = [{"type":"function","function":{"name":name}} for name in ("discover_tools","call_editor")]
    request = {"action":"chat","run_id":run_id,"messages":[{"role":"user","content":"private-prompt"}],"tools":tools}
    result = a.handle(request)
    assert result["message"]["content"] == "private-answer"
    assert len(calls) == 1
    with pytest.raises(gateway.GatewayError):
        a.handle(dict(request, model="another-model"))
    a.handle({"action":"finish","run_id":run_id,"outcome":"completed"})
    assert a.key is None
    assert not admission.active
    with Session(engine) as db:
        details = db.query(ActivityLog).filter_by(project_id=1,action_type="AI_RUN").one().details
        assert "private-" not in details
        assert json.loads(details)["provider"] == "openai"


def test_provider_failure_sanitized_and_slot_released(channels):
    a, _, admission, _, _ = channels
    def fail(*args):
        raise RuntimeError("private-key")
    a.chat = fail
    run_id = begin(a,"openai")
    tools = [{"function":{"name":name}} for name in ("discover_tools","call_editor")]
    with pytest.raises(gateway.GatewayError) as exc:
        a.handle({"action":"chat","run_id":run_id,"messages":[],"tools":tools})
    assert exc.value.code == "provider_error"
    assert "private-key" not in str(exc.value)
    a.close("error")
    assert not admission.active


@pytest.mark.parametrize('knowledge_enabled', [False, True])
def test_real_child_ipc_with_simulated_openai(tmp_path, monkeypatch, knowledge_enabled):
    """Exercise packaged Node -> Python pipes -> fake model -> editor round trip."""
    import threading
    from concurrent.futures import ThreadPoolExecutor
    import httpx
    from okestre_desktop import builder

    root = tmp_path / "project"
    root.mkdir()
    manager = builder.BuilderManager(tmp_path / "home", "http://127.0.0.1:45678")
    admission = gateway.Admission(2, 1)
    monkeypatch.setattr(gateway, "ADMISSION", admission)
    logs, calls, edits = [], [], []
    monkeypatch.setattr(gateway, "record_run", lambda run, **kw: logs.append(run.metadata()))

    def chat(messages, tools, timeout):
        calls.append(messages)
        if len(calls) == 1 and knowledge_enabled:
            return {"role":"assistant","tool_calls":[{"id":"knowledge1","type":"function","function":{
                "name":"call_editor","arguments":json.dumps({"name":"okestre_knowledge_search","arguments":json.dumps({"query":"arquitetura"})})}}]}
        if len(calls) == (2 if knowledge_enabled else 1):
            if knowledge_enabled:
                assert "BUILDER_EVIDENCE" in messages[-1]["content"]
                assert "FOREIGN_EVIDENCE" not in messages[-1]["content"]
            return {"role":"assistant","tool_calls":[{"id":"call1","type":"function","function":{
                "name":"call_editor","arguments":json.dumps({"name":"edit_node","arguments":"{}"})}}]}
        assert messages[-1]["role"] == "tool"
        return {"role":"assistant","content":"Gateway integration confirmed" + (" K-"+"f"*24 if knowledge_enabled else "")}

    from gitide_server.ai.prompt_registry import Registry
    engine = create_sqlite_engine(tmp_path / "ipc-prompts.db")
    initialize_database(engine)
    with Session(engine) as db:
        db.add(Project(id=17, name="IPC project", path=str(root)))
        other=tmp_path/"other"
        other.mkdir()
        db.add(Project(id=18,name="Other",path=str(other)))
        db.commit()
    snapshot = Registry(engine).publish(17, "builder.visual", "IPC_GUIDANCE_MARKER", 0, 7)
    from gitide_server.ai.knowledge import Knowledge
    store=Knowledge(engine)
    for pid,folder,marker in [(17,root,"BUILDER_EVIDENCE"),(18,other,"FOREIGN_EVIDENCE")]:
        (folder/"notes.md").write_text("arquitetura "+marker,encoding="utf-8")
        src=store.register(pid,"notes.md",7)
        store.index(pid,src["source_id"],1,7)
    monkeypatch.setattr(builder, "BuilderGateway", lambda project_id, **kwargs: BuilderGateway(
        project_id, lambda: {"api_key":"fake","model":"test-model","enabled_tools":["search_knowledge"]},
        chat=chat, bind=engine, **kwargs))
    try:
        ready = manager.start(17, "IPC project", root, knowledge_allowed=knowledge_enabled)
        origin = ready["origin"]
        with httpx.Client(follow_redirects=True, timeout=15) as client:
            assert client.get(ready["url"]).status_code == 200
            cookies = dict(client.cookies)
            connected = threading.Event()
            def editor():
                with httpx.Client(cookies=cookies, timeout=15) as worker:
                    with worker.stream("GET", origin + "/bridge/events?clientId=ipc&websiteId=local") as response:
                        assert response.status_code == 200
                        for line in response.iter_lines():
                            connected.set()
                            if not line.startswith("data: "):
                                continue
                            call = json.loads(line[6:])
                            method = call["method"]
                            result = {}
                            if method == "agent.manifest":
                                result = {"tools":[{"name":"edit_node","description":"Edit","inputSchema":{"type":"object"}}]}
                            elif method == "agent.run_start":
                                result = {"runId":"editor-run"}
                            elif method == "agent.tool":
                                edits.append(call["params"])
                                result = {"content":[{"type":"text","text":"edited"}]}
                            elif method == "agent.run_end":
                                result = {"changes":[],"saved":{"ok":True}}
                            reply = worker.post(origin + "/bridge/result", json={"id":call["id"],"clientId":"ipc","result":result})
                            assert reply.status_code == 200
                            if method == "agent.run_end":
                                return
            with ThreadPoolExecutor(max_workers=1) as executor:
                future = executor.submit(editor)
                assert connected.wait(5)
                response = client.post(origin + "/api/agent/turn", json={
                    "provider":"openai","model":"test-model","clientId":"ipc","websiteId":"local",
                    "messages":[{"role":"user","content":[{"type":"text","text":"edit"}]}]})
                future.result(timeout=10)
            assert response.status_code == 200
            events = [json.loads(line[6:]) for line in response.text.splitlines() if line.startswith("data: ")]
            assert not [event for event in events if event["type"] == "error"], events
            answer=next(event["text"] for event in events if event.get("text","").startswith("Gateway integration confirmed"))
            if knowledge_enabled:
                assert "[referência não verificada]" in answer and "K-"+"f"*24 not in answer
            else:
                assert answer=="Gateway integration confirmed"
            assert len(edits) == 1 and edits[0]["runId"] == "editor-run"
            assert len(calls) == (3 if knowledge_enabled else 2)
            assert logs[-1]["project_id"] == 17
            assert logs[-1]["outcome"] == "completed"
            assert logs[-1]["tool_calls"] == (2 if knowledge_enabled else 1)
            assert logs[-1]["prompt"] == snapshot.metadata()
            assert all("IPC_GUIDANCE_MARKER" in messages[0]["content"] for messages in calls)
            assert "IPC_GUIDANCE_MARKER" not in json.dumps(logs)
            assert "BUILDER_EVIDENCE" not in json.dumps(logs)
            assert not admission.active
    finally:
        manager.close()
        engine.dispose()
