"""Package orchestration, single plan approval and signed continuation."""
import asyncio
import json
from types import SimpleNamespace

import pytest

from gitide_server import harness_execution as he, harness_package as hp, main
from test_harness_execution import package, TASK, ARC, TEST, BUILD, run_tool

SECOND = "TASK-RF-0001-01-002"
CONFIG = {"provider": "openai", "model": "test",
          "enabled_tools": ["read_file", "write_file", "patch_file", "execute_command"]}
SECRET = "package-test-secret"


@pytest.fixture
def two_tasks(package):
    project, root = package
    task_path = root / he.TASK_FILE
    # Deliberately place dependent task first.
    task_path.write_text(f"- [ ] {SECOND}: Second\n- [ ] {TASK}: First\n", encoding="utf-8")
    details = root / he.DETAILS_FILE
    source = details.read_text(encoding="utf-8").replace("Critérios verificáveis", "Valor esperado confirmado")
    second = source.replace(TASK, SECOND).replace("Pré-requisitos", TASK)
    details.write_text(source.split('Aprovação única:')[0] + "\n" + second, encoding="utf-8")
    estimates = root / ".documents/estimativa/estimativas.json"
    data = json.loads(estimates.read_text(encoding="utf-8"))
    data["items"][SECOND] = dict(data["items"][TASK])
    estimates.write_text(json.dumps(data), encoding="utf-8")
    return project, root


def close(execution, project, root, value, *, reconcile=False):
    run_tool(execution, project, "write_file", {"filepath": "src.py"}, {"status": "success"},
             lambda: (root / "src.py").write_text(f"VALUE = {value}\n", encoding="utf-8"))
    for command in (TEST, BUILD):
        run_tool(execution, project, "execute_command", {"command": command}, {"exit_code": 0})
    if reconcile:
        path = root / ARC
        source = path.read_text(encoding="utf-8")
        old = "## 4. Componentes\nInformação documentada."
        new = "## 4. Componentes\nVALUE atualizado."
        run_tool(execution, project, "patch_file",
                 {"filepath": ARC, "target_content": old, "replacement_content": new},
                 {"status": "success"}, lambda: path.write_text(source.replace(old, new), encoding="utf-8"))
    return execution.finish("final")


def accept(execution, record):
    store, identity = execution.store, execution.binding.identity
    view = he.completion_preview(store, identity, record["id"])
    return he.complete(store, identity, record["id"], view["revision"],
                       {k: True for k in view["criteria"]},
                       {p: "reconciled" if v["reconciled"] else "no_impact" for p,v in view["architectures"].items()},
                       "Aceite conferido e impacto arquitetural revisado.")


def test_package_order_and_completion(two_tasks):
    project, root = two_tasks
    captured = hp.capture(project, CONFIG)
    assert captured[2]["order"] == [TASK, SECOND]
    row = hp.create(project, 9, SECRET, captured)
    pid = row["id"]
    _, first = hp.next_execution(project, 9, SECRET, pid, CONFIG)
    try:
        assert first.record["task"] == TASK
        with pytest.raises(ValueError, match="ativa"):
            hp.next_execution(project, 9, SECRET, pid, CONFIG)
        record = close(first, project, root, 2, reconcile=True)
        assert record["status"] == "awaiting_review"
        assert hp.status(project, 9, SECRET, pid)["status"] == "awaiting_acceptance"
        with pytest.raises(ValueError, match="aceite"):
            hp.next_execution(project, 9, SECRET, pid, CONFIG)
        accept(first, record)
        assert hp.status(project, 9, SECRET, pid)["completed"] == 1
        _, second = hp.next_execution(project, 9, SECRET, pid, CONFIG)
        try:
            assert second.record["task"] == SECOND
            assert second.approval["files"]["src.py"] == he.sha(root / "src.py")
            record = close(second, project, root, 3)
            accept(second, record)
        finally:
            if second.key in he.ACTIVE:
                second.finish("interrupted")
        row, execution = hp.next_execution(project, 9, SECRET, pid, CONFIG)
        assert execution is None and row["status"] == "awaiting_final_validation"
        for cmd in (TEST, BUILD):
            review = hp.final_request(row)
            assert review["command"] == cmd
            row = hp.run_final_command(project, 9, SECRET, pid, CONFIG, review, lambda _: {"exit_code": 0})
        assert row["status"] == "completed"
        assert row["final_validation"]["pending_tasks"] == 0
        assert hp.status(project, 9, SECRET, pid)["completed"] == 2
        assert "[ ]" not in (root / he.TASK_FILE).read_text(encoding="utf-8")
        assert hp.next_execution(project, 9, SECRET, pid, CONFIG)[1] is None
        assert hp.list_packages(project, 9, SECRET)["items"][0]["id"] == pid
        (root / "src.py").write_text("external", encoding="utf-8")
        assert hp.status(project, 9, SECRET, pid)["status"] == "stale"
    finally:
        if first.key in he.ACTIVE:
            first.finish("interrupted")


def test_retry_signed_source_change_and_block_unknown_edit(two_tasks):
    project, root = two_tasks
    pid = hp.create(project, 9, SECRET, hp.capture(project, CONFIG))["id"]
    _, first = hp.next_execution(project, 9, SECRET, pid, CONFIG)
    run_tool(first, project, "write_file", {"filepath": "src.py"}, {"status": "success"},
             lambda: (root / "src.py").write_text("VALUE = 7\n", encoding="utf-8"))
    first.finish("interrupted")
    assert hp.status(project, 9, SECRET, pid)["status"] == "retry_required"
    _, retry = hp.next_execution(project, 9, SECRET, pid, CONFIG)
    try:
        assert retry.record["task"] == TASK
        assert retry.record["id"] != first.record["id"]
        assert not retry.record["commands"]
        assert retry.approval["files"]["src.py"] == he.sha(root / "src.py")
        retry.finish("interrupted")
    finally:
        if retry.key in he.ACTIVE:
            retry.finish("interrupted")
    (root / "src.py").write_text("external", encoding="utf-8")
    with pytest.raises(ValueError, match="divergente"):
        hp.next_execution(project, 9, SECRET, pid, CONFIG)


@pytest.mark.parametrize("change", ["plan", "file", "provider", "identity", "actor", "tamper"])
def test_package_rejects_changed_approval(two_tasks, change):
    project, root = two_tasks
    pid = hp.create(project, 9, SECRET, hp.capture(project, CONFIG))["id"]
    actor, config = 9, CONFIG
    if change == "plan":
        path = root / he.DETAILS_FILE
        path.write_text(path.read_text(encoding="utf-8") + "\nchanged", encoding="utf-8")
    elif change == "file":
        (root / "src.py").write_text("changed", encoding="utf-8")
    elif change == "provider":
        config = dict(CONFIG, model="different")
    elif change == "identity":
        project.name = "other"
    elif change == "actor":
        actor = 10
    elif change == "tamper":
        _, store, _ = hp.stores(project, actor, SECRET)
        path = store._path(pid)
        envelope = json.loads(path.read_text(encoding="utf-8"))
        envelope["record"]["index"] = 1
        path.write_text(json.dumps(envelope), encoding="utf-8")
    with pytest.raises(ValueError):
        hp.next_execution(project, actor, SECRET, pid, config)
    assert not he.ACTIVE


def test_package_cycle_and_missing_scope(two_tasks):
    project, root = two_tasks
    path = root / he.DETAILS_FILE
    original = path.read_text(encoding="utf-8")
    path.write_text(original.replace("Pré-requisitos", SECOND), encoding="utf-8")
    with pytest.raises(ValueError, match="circulares"):
        hp.capture(project, CONFIG)
    path.write_text(original.replace("Arquivo autorizado:", "Arquivo:"), encoding="utf-8")
    with pytest.raises(ValueError, match="Arquivo autorizado"):
        hp.capture(project, CONFIG)


def test_one_package_approval_through_managed_route(two_tasks, monkeypatch):
    from gitide_server.ai.approvals import APPROVALS
    project, root = two_tasks
    actor = 991
    monkeypatch.setattr(main, "_ai_approval_actor", lambda req: actor)
    monkeypatch.setattr(main, "SESSION_SECRET", SECRET)
    monkeypatch.setattr(main.agent, "load_agent_config", lambda: CONFIG)
    executions = []
    async def provider(db, project, config, prompt, **kwargs):
        execution = kwargs["harness_execution"]
        executions.append(execution)
        for cmd in (TEST, BUILD):
            run_tool(execution, project, "execute_command", {"command": cmd}, {"exit_code": 0})
        yield 'data: ' + json.dumps({"type": "final", "content": "Validação registrada"}) + '\n\n'
    monkeypatch.setattr(main.agent, "run_agent_loop", provider)
    req = SimpleNamespace(images=[], skill_values={}, provider=None, model=None)
    async def collect(action, pid=None):
        response = main._managed_harness_response(req, None, project, None, None,
                                                  package_action=action, package_id=pid)
        return [json.loads(chunk.removeprefix("data: ")) async for chunk in response.body_iterator]
    pending = asyncio.run(collect("start"))
    assert not executions
    ticket = pending[0]["result"]["approval_id"]
    assert APPROVALS.inspect(1, actor, ticket)["tool"] == "harness_package"
    APPROVALS.decide(1, actor, ticket, True)
    events = asyncio.run(collect("start"))
    assert events[-1]["type"] == "final", events
    first = executions[0]
    pid = first.record["package_id"]
    accept(first, first.store.load(first.record["id"]))
    events = asyncio.run(collect("continue", pid))
    assert events[-1]["type"] == "final", events
    assert len(executions) == 2
    assert not any(e.get("result", {}).get("status") == "pending_approval" for e in events)
    second = executions[1]
    accept(second, second.store.load(second.record["id"]))
    monkeypatch.setattr(main.agent, "execute_agent_tool", lambda db, project, name, args: {"exit_code": 0})
    for cmd in (TEST, BUILD):
        pending = asyncio.run(collect("continue", pid))
        ticket = next(e["result"]["approval_id"] for e in pending if e.get("type") == "tool_result")
        assert APPROVALS.inspect(1, actor, ticket)["arguments"]["command"] == cmd
        APPROVALS.decide(1, actor, ticket, True)
        final = asyncio.run(collect("continue", pid))
    assert "Pacote concluído" in final[-1]["content"]
    assert main.get_harness_package(pid, None, project)["status"] == "completed"


def test_final_regression_failure_and_real_commands(two_tasks):
    import subprocess
    import sys
    project, root = two_tasks
    details = root / he.DETAILS_FILE
    # Real commands run on the final revision, not the earlier task revision.
    test_cmd = subprocess.list2cmdline([sys.executable, "-B", "-c", "from src import VALUE; assert VALUE >= 2"])
    build_cmd = subprocess.list2cmdline([sys.executable, "-B", "-c", "compile(open('src.py').read(), 'src.py', 'exec')"])
    details.write_text(details.read_text(encoding="utf-8").replace(TEST, test_cmd).replace(BUILD, build_cmd), encoding="utf-8")
    pid = hp.create(project, 9, SECRET, hp.capture(project, CONFIG))["id"]
    for value in (2, 3):
        _, execution = hp.next_execution(project, 9, SECRET, pid, CONFIG)
        try:
            run_tool(execution, project, "write_file", {"filepath": "src.py"}, {"status": "success"},
                     lambda: (root / "src.py").write_text(f"VALUE = {value}\n", encoding="utf-8"))
            for command in (test_cmd, build_cmd):
                token = execution.before(project, "execute_command", {"command": command})
                proc = subprocess.run(command, shell=True, cwd=root, capture_output=True, timeout=15)
                execution.after(token, {"exit_code": proc.returncode})
            accept(execution, execution.finish("final"))
        finally:
            if execution.key in he.ACTIVE:
                execution.finish("interrupted")
    row, child = hp.next_execution(project, 9, SECRET, pid, CONFIG)
    assert child is None and row["status"] == "awaiting_final_validation"
    request = hp.final_request(row)
    with pytest.raises(ValueError, match="desatualizada"):
        hp.run_final_command(project, 9, SECRET, pid, CONFIG, dict(request, revision="bad"), lambda _: {"exit_code": 0})
    row = hp.run_final_command(project, 9, SECRET, pid, CONFIG, request, lambda _: {"exit_code": 1})
    assert row["status"] == "awaiting_final_validation"
    assert hp.final_request(row) == request
    def dispatch(command):
        proc = subprocess.run(command, shell=True, cwd=root, capture_output=True, timeout=15)
        return {"exit_code": proc.returncode}
    row = hp.run_final_command(project, 9, SECRET, pid, CONFIG, request, dispatch)
    assert row["status"] == "awaiting_final_validation"
    row = hp.run_final_command(project, 9, SECRET, pid, CONFIG, hp.final_request(row), dispatch)
    assert row["status"] == "completed"
    assert len(row["final_validation"]["results"]) == 2
    assert all(result["exit_code"] == 0 for result in row["final_validation"]["results"].values())
