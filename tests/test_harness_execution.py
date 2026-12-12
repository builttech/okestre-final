"""Managed Harness runs: revision-bound approval, evidence and reconciliation."""
import asyncio
import json
from types import SimpleNamespace

import pytest

from gitide_server import harness_execution as he, main
from gitide_server.ai.approvals import Approvals
from gitide_server.native_harness import _template
from test_native_harness import filled

TASK = "TASK-RF-0001-01-001"
ARC = ".documents/architecture/modules/ARC-0001-test.md"
TEST = "python -m pytest tests/test_example.py"
BUILD = "python -m compileall src.py"


@pytest.fixture
def package(tmp_path):
    root = tmp_path / "project"
    root.mkdir()
    details = _template("task.details.md")[0]
    details = details.replace("REQ, RF e ARC modular", "REQ-0001 / RF-0001-01 / ARC-0001")
    details = details.replace("Módulos, arquivos, APIs e dados", "Arquivo autorizado: src.py")
    details = details.replace("Testes obrigatórios", "Teste obrigatório: " + TEST +
                              "\n  Compilação obrigatória: " + BUILD)
    documents = {
        ".documents/project-charter.md": "# TAP",
        ".documents/requirements/REQ-0001-test.md": "# REQ-0001 — Test",
        ".documents/functional-requirements/RF-0001-01-test.md": "# RF-0001-01 — Test",
        ".documents/architecture/architecture.md": filled("architecture.md", "# ARC-0000 — Test") + "\nARC-0001\n",
        ARC: filled("architecture-module.md", "# ARC-0001 — Test") + "\nRF-0001-01\n",
        he.TASK_FILE: "- [ ] " + TASK + ": Test",
        he.DETAILS_FILE: details,
        ".documents/estimativa/estimativas.json": json.dumps({"items": {TASK: {"manual_hours": 2, "ai_hours": 1}}}),
        ".documents/estimativa.json": "{}",
        ".documents/estimativa.md": "# Estimativa",
        "src.py": "VALUE = 1\n",
    }
    for relative, content in documents.items():
        path = root / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(content, encoding="utf-8")
    return SimpleNamespace(id=1, name="test", path=str(root)), root


def test_exact_command_and_revision_bound_approval(package):
    project, root = package
    assert he.parse("/harness-executar " + TASK.lower()) == TASK
    assert he.parse("explain /harness-executar " + TASK) is None
    with pytest.raises(ValueError):
        he.parse("/harness-executar " + TASK + " extra")
    plan = he.prepare(project, TASK)
    approval = plan[2]
    assert set(approval["files"]) == {"src.py"}
    assert approval["validation"] == {TEST: "test", BUILD: "build"}
    service = Approvals()
    ticket = service.request(1, 9, "harness_execute", approval, force=True)
    service.decide(1, 9, ticket, True)
    path = root / he.DETAILS_FILE
    path.write_text(path.read_text(encoding="utf-8").replace("Resultado esperado", "Outro resultado"), encoding="utf-8")
    revised = he.prepare(project, TASK)
    assert revised[2]["plan_revision"] != approval["plan_revision"]
    assert service.request(1, 9, "harness_execute", revised[2], force=True) != ticket
    with pytest.raises(ValueError, match="Revisão divergente"):
        he.Execution(project, 9, "secret-test", plan)


def run_tool(execution, project, name, args, result, change=None):
    token = execution.before(project, name, args)
    if change:
        change()
    execution.after(token, result)


def test_execution_records_actual_hashes_and_history(package):
    project, root = package
    plan = he.prepare(project, TASK)
    execution = he.Execution(project, 9, "secret-test", plan)
    try:
        with pytest.raises(ValueError, match="ativa"):
            he.Execution(project, 9, "secret-test", plan)
        with pytest.raises(ValueError, match="não autorizado"):
            execution.before(project, "write_file", {"filepath": "outside.py"})
        with pytest.raises(ValueError, match="não autorizado"):
            execution.before(project, "execute_command", {"command": "echo unexpected"})
        with pytest.raises(ValueError, match="validações obrigatórias"):
            execution.before(project, "patch_file", {"filepath": ARC})
        run_tool(execution, project, "execute_command", {"command": TEST}, {"exit_code": 0})
        run_tool(execution, project, "write_file", {"filepath": "src.py"}, {"status": "success", "snapshot_id": 7},
                 lambda: (root / "src.py").write_text("VALUE = 2\n", encoding="utf-8"))
        assert not execution.tests_passed()  # previous command is stale
        run_tool(execution, project, "execute_command", {"command": TEST}, {"status": "pending_approval"})
        assert len(execution.record["commands"]) == 1
        run_tool(execution, project, "execute_command", {"command": TEST}, {"exit_code": 0, "stdout": "private-output"})
        run_tool(execution, project, "execute_command", {"command": BUILD}, {"exit_code": 1})
        assert not execution.tests_passed()
        run_tool(execution, project, "execute_command", {"command": BUILD}, {"exit_code": 0})
        assert execution.tests_passed()
        arch_path = root / ARC
        source = arch_path.read_text(encoding="utf-8")
        old = "## 4. Componentes\nInformação documentada."
        new = "## 4. Componentes\nVALUE atualizado no src.py."
        run_tool(execution, project, "patch_file", {"filepath": ARC, "target_content": old, "replacement_content": new},
                 {"status": "success"}, lambda: arch_path.write_text(source.replace(old, new), encoding="utf-8"))
        with pytest.raises(ValueError, match="reconciliação"):
            execution.before(project, "write_file", {"filepath": "src.py"})
        result = execution.finish("final", "provider-run")
    finally:
        if execution.key in he.ACTIVE:
            execution.finish("interrupted")
    assert result["status"] == "awaiting_review"
    assert result["files"]["src.py"]["after_sha256"] == he.sha(root / "src.py")
    assert result["files"]["src.py"]["snapshot_id"] == 7
    assert result["architectures"][ARC]["history_recorded"]
    assert "Execução Harness " + result["id"] in arch_path.read_text(encoding="utf-8")
    assert "[ ]" in (root / he.TASK_FILE).read_text(encoding="utf-8")
    assert "private-output" not in json.dumps(result)
    assert execution.store.load(result["id"]) == result
    with pytest.raises(ValueError):
        he.RunStore(root, 1, 10, "secret-test").load(result["id"])
    envelope = execution.store._path(result["id"])
    data = json.loads(envelope.read_text(encoding="utf-8"))
    data["record"]["status"] = "completed"
    envelope.write_text(json.dumps(data), encoding="utf-8")
    with pytest.raises(ValueError):
        execution.store.load(result["id"])


def test_no_validation_or_external_edit_never_certifies(package):
    project, root = package
    plan = he.prepare(project, TASK)
    execution = he.Execution(project, 9, "secret-test", plan)
    assert execution.finish("final")["status"] == "awaiting_validation"
    execution = he.Execution(project, 9, "secret-test", plan)
    (root / "src.py").write_text("external edit", encoding="utf-8")
    with pytest.raises(ValueError, match="Revisão divergente"):
        execution.before(project, "read_file", {"filepath": "src.py"})
    result = execution.finish("final")
    assert result["issues"] and result["status"] == "awaiting_validation"
    execution = he.Execution(project, 9, "secret-test", he.prepare(project, TASK))
    assert execution.finish("interrupted")["status"] == "interrupted"


def test_managed_route_approval_and_signed_run(package, monkeypatch):
    from gitide_server.ai.approvals import APPROVALS
    project, root = package
    monkeypatch.setattr(main, "_ai_approval_actor", lambda req: 987)
    monkeypatch.setattr(main, "SESSION_SECRET", "secret-test")
    monkeypatch.setattr(main.agent, "load_agent_config", lambda: {
        "provider": "openai", "model": "test",
        "enabled_tools": ["read_file", "write_file", "patch_file", "execute_command", "git_deploy"]})
    called = []
    async def fake_agent(db, project, config, prompt, **kwargs):
        called.append(config)
        assert kwargs["harness_execution"].record["status"] == "running"
        assert kwargs["approval_actor"] == 987
        assert "git_deploy" not in config["enabled_tools"]
        yield 'data: ' + json.dumps({"type": "final", "content": "Provider terminou", "run_id": "mock-provider"}) + '\n\n'
    monkeypatch.setattr(main.agent, "run_agent_loop", fake_agent)
    req = SimpleNamespace(images=[], skill_values={}, provider=None, model=None)
    async def collect():
        response = main._managed_harness_response(req, None, project, None, TASK)
        return [json.loads(chunk.removeprefix("data: ")) async for chunk in response.body_iterator]
    pending = asyncio.run(collect())
    assert not called
    ticket = pending[0]["result"]["approval_id"]
    APPROVALS.decide(1, 987, ticket, True)
    events = asyncio.run(collect())
    assert called
    assert "awaiting_validation" in events[-1]["content"]
    assert "[ ]" in (root / he.TASK_FILE).read_text(encoding="utf-8")
    files = list(he.RunStore(root, 1, 987, "secret-test").directory.glob("*.json"))
    assert len(files) == 1
    run = main.get_harness_run(files[0].stem, None, project)
    assert run["status"] == "awaiting_validation"
    assert run["provider_run_id"] == "mock-provider"


def test_managed_dispatch_records_real_write_and_blocks_other_files(package, monkeypatch):
    from agents.testing import ModelStep, ScriptedModel, assistant_message, function_call
    from gitide_server.ai import runtime
    from gitide_server.database import Project, SessionLocal
    from gitide_server.ai.approvals import APPROVALS
    _, root = package
    monkeypatch.setattr(main, "_ai_approval_actor", lambda req: 988)
    monkeypatch.setattr(main, "SESSION_SECRET", "secret-test")
    monkeypatch.setattr(main.agent, "load_agent_config", lambda: {
        "provider": "openai", "model": "test-model", "api_key": "fake-test-key",
        "enabled_tools": ["read_file", "write_file", "patch_file", "execute_command"]})
    model = ScriptedModel([
        ModelStep(output=[function_call("write_file", {"filepath": "other.py", "content": "NO"}, call_id="denied")]),
        ModelStep(output=[function_call("write_file", {"filepath": "src.py", "content": "VALUE = 3"}, call_id="allowed")]),
        ModelStep(output=[assistant_message("Implementação feita; validação pendente.")]),
    ])
    monkeypatch.setattr(runtime, "model_client", lambda config: (model, None))
    req = SimpleNamespace(images=[], skill_values={}, provider=None, model=None)
    with SessionLocal() as db:
        project = Project(name="managed-harness-test", path=str(root))
        db.add(project)
        db.commit()
        pid = project.id
        try:
            async def collect():
                response = main._managed_harness_response(req, None, project, db, TASK)
                return [json.loads(chunk.removeprefix("data: ")) async for chunk in response.body_iterator]
            pending = asyncio.run(collect())
            APPROVALS.decide(pid, 988, pending[0]["result"]["approval_id"], True)
            events = asyncio.run(collect())
            assert events[-1]["type"] == "final", events
            assert "awaiting_validation" in events[-1]["content"]
            assert not (root / "other.py").exists()
            assert (root / "src.py").read_text(encoding="utf-8") == "VALUE = 3"
            listing = main.list_harness_task_runs(TASK, None, project)
            assert listing["total"] == 1
            record = listing["items"][0]
            assert record["files"]["src.py"]["after_sha256"] == he.sha(root / "src.py")
            assert not record["commands"]
            assert "[ ]" in (root / he.TASK_FILE).read_text(encoding="utf-8")
        finally:
            db.delete(db.get(Project, pid))
            db.commit()


def ready_for_completion(package):
    project, root = package
    detail = root / he.DETAILS_FILE
    detail.write_text(detail.read_text(encoding="utf-8").replace("Critérios verificáveis", "VALUE deve ser 2")
                      .replace("Condições de conclusão", "Testes e revisão de arquitetura aprovados"), encoding="utf-8")
    execution = he.Execution(project, 9, "secret-test", he.prepare(project, TASK))
    run_tool(execution, project, "write_file", {"filepath": "src.py"}, {"status": "success"},
             lambda: (root / "src.py").write_text("VALUE = 2\n", encoding="utf-8"))
    run_tool(execution, project, "execute_command", {"command": TEST}, {"exit_code": 0})
    run_tool(execution, project, "execute_command", {"command": BUILD}, {"exit_code": 0})
    record = execution.finish("final")
    assert record["status"] == "awaiting_reconciliation"
    return execution.store, execution.binding.identity, record, root


def review_inputs(store, identity, record):
    view = he.completion_preview(store, identity, record["id"])
    assert "VALUE deve ser 2" in view["criteria"]["Aceite"]
    return view["revision"], {key: True for key in view["criteria"]}, {
        path: "reconciled" if arc["reconciled"] else "no_impact"
        for path, arc in view["architectures"].items()}, "Aceite conferido; mudança de valor sem impacto arquitetural."


def test_completion_requires_human_review_and_updates_exact_checkbox(package):
    store, identity, record, root = ready_for_completion(package)
    rid = record["id"]
    revision, accepted, impacts, note = review_inputs(store, identity, record)
    original = (root / he.TASK_FILE).read_bytes()
    for arguments in (
        ("0"*64, accepted, impacts, note),
        (revision, {"Aceite": True}, impacts, note),
        (revision, {"Aceite": "true", "Definition of Done": True}, impacts, note),
        (revision, accepted, {}, note),
        (revision, accepted, {p: "reconciled" for p in impacts}, note),
        (revision, accepted, impacts, ""),
    ):
        with pytest.raises(ValueError):
            he.complete(store, identity, rid, *arguments)
        assert (root / he.TASK_FILE).read_bytes() == original
    result = he.complete(store, identity, rid, revision, accepted, impacts, note)
    assert result["status"] == "completed"
    assert result["completion"]["actor"] == 9
    assert (root / he.TASK_FILE).read_bytes() == original.replace(b"[ ]", b"[x]", 1)
    assert he.complete(store, identity, rid, revision, {}, {}, "") == result
    assert store.load(rid)["completion"]["accepted"] == accepted


@pytest.mark.parametrize("change", ["code", "plan", "new_rf", "architecture", "manual_checkbox"])
def test_completion_blocks_stale_evidence(package, change):
    store, identity, record, root = ready_for_completion(package)
    args = review_inputs(store, identity, record)
    paths = {"code": "src.py", "plan": he.DETAILS_FILE,
             "new_rf": ".documents/functional-requirements/RF-0002-01-extra.md",
             "architecture": ARC, "manual_checkbox": he.TASK_FILE}
    path = root / paths[change]
    original = path.read_bytes() if path.exists() else b""
    path.write_bytes(original.replace(b"[ ]", b"[x]", 1) if change == "manual_checkbox" else original + b"\nchanged")
    with pytest.raises(ValueError):
        he.complete(store, identity, record["id"], *args)
    assert store.load(record["id"])["status"] == "awaiting_reconciliation"


def test_completion_recovers_after_checkbox_write(package, monkeypatch):
    store, identity, record, root = ready_for_completion(package)
    args = review_inputs(store, identity, record)
    original_save = store.save
    def crash(row):
        if row["status"] == "completed":
            raise OSError("simulated failure saving final checkpoint")
        original_save(row)
    monkeypatch.setattr(store, "save", crash)
    with pytest.raises(OSError):
        he.complete(store, identity, record["id"], *args)
    assert "[x]" in (root / he.TASK_FILE).read_text(encoding="utf-8")
    assert store.load(record["id"])["status"] == "completing"
    monkeypatch.setattr(store, "save", original_save)
    assert he.completion_preview(store, identity, record["id"])["recovery"]
    assert he.complete(store, identity, record["id"], args[0], {}, {}, "")["status"] == "completed"


def test_completion_api_checks_actor_and_revision(package, monkeypatch):
    store, identity, record, root = ready_for_completion(package)
    project, _ = package
    monkeypatch.setattr(main, "SESSION_SECRET", "secret-test")
    monkeypatch.setattr(main, "_ai_approval_actor", lambda req: 10)
    from fastapi import HTTPException
    with pytest.raises(HTTPException):
        main.get_harness_completion(record["id"], None, project)
    monkeypatch.setattr(main, "_ai_approval_actor", lambda req: 9)
    args = review_inputs(store, identity, record)
    view = main.get_harness_completion(record["id"], None, project)
    assert view["revision"] == args[0]
    req = main.HarnessCompletionRequest(revision=args[0], accepted=args[1], impacts=args[2], note=args[3])
    assert main.complete_harness_run(record["id"], req, None, project)["status"] == "completed"


def test_managed_checkbox_guard_preserves_legacy_and_rejects_direct_save(package):
    from gitide_server.sdd_tasks import guard_managed_completion, task_readiness
    from fastapi import HTTPException
    project, root = package
    source = (root / he.TASK_FILE).read_text(encoding="utf-8")
    details = (root / he.DETAILS_FILE).read_text(encoding="utf-8")
    assert task_readiness(source, details)[0]["managed_execution"]
    with pytest.raises(ValueError, match="Completion Controller"):
        guard_managed_completion(source, "\n" + source.replace("[ ]", "[x]"), details)
    guard_managed_completion(source, source.replace("[ ]", "[x]"), "")
    db = SimpleNamespace(add=lambda _: None, commit=lambda: None)
    with pytest.raises(HTTPException) as err:
        main.save_sdd_project_document("task", main.SddCharterSaveRequest(content=source.replace("[ ]", "[x]")),
                                       project, db, None)
    assert err.value.status_code == 409
    assert (root / he.TASK_FILE).read_text(encoding="utf-8") == source
    with pytest.raises(ValueError, match="Completion Controller"):
        main.vcs.write_project_file(db, project, he.TASK_FILE, source.replace("[ ]", "[x]"))
    assert (root / he.TASK_FILE).read_text(encoding="utf-8") == source


def test_completion_after_real_validation_commands(package):
    import subprocess
    import sys
    import os
    project, root = package
    detail = root / he.DETAILS_FILE
    def command(args):
        import shlex
        return subprocess.list2cmdline(args) if os.name == "nt" else shlex.join(args)
    test_cmd = command([sys.executable, "-B", "-c", "from src import VALUE; assert VALUE == 2"])
    build_cmd = command([sys.executable, "-B", "-c", "compile(open('src.py').read(), 'src.py', 'exec')"])
    detail.write_text(detail.read_text(encoding="utf-8").replace(TEST, test_cmd).replace(BUILD, build_cmd)
                      .replace("Critérios verificáveis", "VALUE deve ser 2")
                      .replace("Condições de conclusão", "Testes e compilação aprovados"), encoding="utf-8")
    execution = he.Execution(project, 9, "secret-test", he.prepare(project, TASK))
    try:
        run_tool(execution, project, "write_file", {"filepath": "src.py"}, {"status": "success"},
                 lambda: (root / "src.py").write_text("VALUE = 2\n", encoding="utf-8"))
        for cmd in (test_cmd, build_cmd):
            token = execution.before(project, "execute_command", {"command": cmd})
            result = subprocess.run(cmd, shell=True, cwd=root, capture_output=True, text=True, timeout=15)
            assert result.returncode == 0, result.stderr
            execution.after(token, {"exit_code": result.returncode, "stdout": result.stdout, "stderr": result.stderr})
        result = execution.finish("final")
    finally:
        if execution.key in he.ACTIVE:
            execution.finish("interrupted")
    args = review_inputs(execution.store, execution.binding.identity, result)
    assert he.complete(execution.store, execution.binding.identity, result["id"], *args)["status"] == "completed"
