import asyncio
import json
from pathlib import Path

import pytest

from gitide_server import skill_workflows as wf
from gitide_server import workflow_execution as ex
from gitide_server.harness_validation import validate


def graph():
    def node(key, kind, fields):
        return {"id": "n_" + key, "type": kind, "title": key, "fields": fields}
    def edge(a, b, label=""):
        return {"from": "n_" + a, "to": "n_" + b, "label": label}
    return {"name": "Teste", "nodes": [
        node("start", "trigger", {}),
        node("decision", "condition", {"expression": "pedido contém: sim"}),
        node("yes", "stage", {"instructions": "Leia informações."}),
        node("gate", "approval", {"instructions": "Revise as informações."}),
        node("no", "stage", {"instructions": "Analise o caminho negativo."}),
        node("end", "end", {"instructions": "Resuma."}),
    ], "edges": [
        edge("start", "decision"), edge("decision", "yes", "Sim"),
        edge("decision", "no", "Não"), edge("yes", "gate"), edge("gate", "end"),
        edge("no", "end")], "rules": []}


def put(root, path, text):
    dest = root / path
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(text, encoding="utf-8")


def collect(root, prompt, run_stage, action=None, run_id=None, user=7, signature="sig", g=None):
    async def go():
        return [json.loads(x.removeprefix("data: ")) async for x in ex.stream(
            g or graph(), "review", ex.Store(root, 14, user, 'test-signing-secret'), signature, prompt,
            {"enabled_tools": ["read_file", "write_file", "execute_command"]},
            [{"name": "review"}], "BASE", run_stage, action, run_id)]
    return asyncio.run(go())


def trace(events):
    return [e for e in events if e["type"] == "skills_activated"][-1]["skills"][0]["workflow"]


def test_visual_conditions_and_persistent_approval(tmp_path):
    calls = []
    async def runner(config, context, index):
        calls.append(context)
        assert config["enabled_tools"] == ["read_file"]
        yield wf.event("final", content="RESULTADO_SECRETO_NAO_PERSISTIR")
    first = collect(tmp_path, "/review sim", runner)
    first_trace = trace(first)
    run_id = first_trace["run_id"]
    assert first_trace["status"] == "waiting_approval"
    assert len(calls) == 1
    assert "/aprovar-workflow " + run_id in first[-1]["content"]
    saved = ex.Store(tmp_path, 14, 7, 'test-signing-secret').load(run_id)
    assert saved["decisions"] == {"n_decision": "Sim"}
    assert "RESULTADO_SECRETO" not in json.dumps(saved)
    assert "/review sim" not in json.dumps(saved)
    assert collect(tmp_path, "/review sim", runner, "retomar-workflow", run_id)[-1]["type"] == "error"
    assert collect(tmp_path, "/review sim", runner, "aprovar-workflow", run_id, user=8)[-1]["type"] == "error"
    assert collect(tmp_path, "/review sim", runner, "aprovar-workflow", run_id, signature="changed")[-1]["type"] == "error"
    after = collect(tmp_path, "/review sim", runner, "aprovar-workflow", run_id)
    assert trace(after)["status"] == "completed"
    assert len(calls) == 2
    record = ex.Store(tmp_path, 14, 7, 'test-signing-secret').load(run_id)
    assert record["states"]["n_no"] == "skipped"
    assert record["approvals"]["n_gate"]["user_id"] == 7
    assert collect(tmp_path, "/review sim", runner, "aprovar-workflow", run_id)[-1]["type"] == "error"


def test_negative_branch_and_retry_without_repeating_finished_nodes(tmp_path):
    calls = []
    async def bad(config, context, index):
        calls.append(context)
        yield wf.event("error", content="failure")
    first = collect(tmp_path, "/review negativo", bad)
    run_id = trace(first)["run_id"]
    assert trace(first)["status"] == "interrupted"
    assert ex.Store(tmp_path, 14, 7, 'test-signing-secret').load(run_id)["current"] == "n_no"
    async def ok(config, context, index):
        calls.append(context)
        yield wf.event("final", content="ok")
    resumed = collect(tmp_path, "/review negativo", ok, "retomar-workflow", run_id)
    assert trace(resumed)["status"] == "completed"
    assert len(calls) == 3
    record = ex.Store(tmp_path, 14, 7, 'test-signing-secret').load(run_id)
    assert record["decisions"] == {"n_decision": "Não"}
    assert record["states"]["n_gate"] == "skipped"


def test_file_conditions_and_validation(tmp_path):
    put(tmp_path, ".documents/guide.md", "guide")
    assert ex.evaluate(tmp_path, "arquivo existe: .documents/guide.md", "")
    assert not ex.evaluate(tmp_path, "arquivo ausente: .documents/guide.md", "")
    assert ex.evaluate(tmp_path, "arquivo ausente: .documents/unknown.md", "")
    for expression in ["eval(1)", "arquivo existe: ../outside", "arquivo existe: .documents/../secret", "arquivo existe: C:/x"]:
        with pytest.raises(wf.WorkflowError):
            ex.evaluate(tmp_path, expression, "")


def test_graph_requires_active_consistent_pair(tmp_path):
    g = {**graph(), "version": 1, "status": "active"}
    mermaid = "flowchart LR\n  n_start --> n_decision\n"
    put(tmp_path, ".documents/flow/flow.mmd", mermaid)
    put(tmp_path, ".documents/flow/flow.editor.json", json.dumps({**g, "mermaid": mermaid}))
    read = lambda name: (tmp_path / name).read_text(encoding="utf-8")
    assert ex.load_graph(tmp_path, read) == graph()
    put(tmp_path, ".documents/flow/flow.editor.json", json.dumps({**g, "mermaid": "different"}))
    with pytest.raises(wf.WorkflowError):
        ex.load_graph(tmp_path, read)
    put(tmp_path, ".documents/flow/flow.editor.json", json.dumps({**g, "mermaid": mermaid, "status": "draft"}))
    with pytest.raises(wf.WorkflowError):
        ex.load_graph(tmp_path, read)


def test_command_parsing():
    run_id = "a" * 32
    assert ex.parse_command("/aprovar-workflow " + run_id + " /review sim") == ("aprovar-workflow", run_id, "/review sim")
    with pytest.raises(wf.WorkflowError):
        ex.parse_command("/aprovar-workflow fake")
    assert ex.parse_command("/review") == (None, None, "/review")


def test_harness_validation(tmp_path):
    from test_native_harness import filled
    assert not validate(tmp_path)["ready"]
    from gitide_server.native_harness import _template
    task = "TASK-RF-0001-01-001"
    details = _template("task.details.md")[0].replace(
        "REQ, RF e ARC modular", "REQ-0001 / RF-0001-01 / ARC-0001")
    for name, value in {
        "project-charter.md": "# TAP",
        "requirements/REQ-0001-test.md": "# REQ-0001 — Test",
        "functional-requirements/RF-0001-01-test.md": "# RF-0001-01 — Test",
        "architecture/architecture.md": filled("architecture.md","# ARC-0000 — Test")+"\nARC-0001\n",
        "architecture/modules/ARC-0001-test.md": filled("architecture-module.md","# ARC-0001 — Test")+"\nRF-0001-01\n",
        "task/task.md": "- [ ] " + task + ": Test",
        "task/task.details.md": details,
        "estimativa/estimativas.json": json.dumps({"items": {task: {"manual_hours": 2, "ai_hours": 1}}}),
        "estimativa.json": "{}",
        "estimativa.md": "# Estimativa",
    }.items():
        put(tmp_path, ".documents/" + name, value)
    report = validate(tmp_path)
    assert report["ready"], report
    assert report["pending_tasks"] == 1
    detail_path = tmp_path / ".documents/task/task.details.md"
    for invalid, expected in (
        (details.replace("- **Objetivo:** Resultado esperado", "- **Objetivo:**"), "campo ausente ou vazio: Objetivo"),
        (details + "\n# " + task + " — Duplicate\n", "duplicado em Task Details"),
        (details.replace("Pré-requisitos", "TASK-RF-0001-01-999"), "dependência inexistente"),
        (details.replace("Pré-requisitos", task), "dependência da própria tarefa"),
    ):
        detail_path.write_text(invalid, encoding="utf-8")
        rejected = validate(tmp_path)
        assert not rejected["ready"]
        assert any(expected in issue for issue in rejected["issues"]), rejected
    detail_path.write_text(details, encoding="utf-8")
    task_path = tmp_path / ".documents/task/task.md"
    task_path.write_text("- [ ] " + task + ": Test\n- [ ] TASK-INVALID: Bad", encoding="utf-8")
    assert any("identificador ou título inválido" in issue for issue in validate(tmp_path)["issues"])
    second = "TASK-RF-0001-01-002"
    task_path.write_text("- [ ] " + task + ": Test\n- [ ] " + second + ": Test 2", encoding="utf-8")
    detail_path.write_text(details.replace("Pré-requisitos", second) + "\n" +
                           details.replace(task, second).replace("Pré-requisitos", task), encoding="utf-8")
    assert any("Dependência circular" in issue for issue in validate(tmp_path)["issues"])
    detail_path.unlink()
    assert not validate(tmp_path)["ready"]


def test_checkpoint_signature_rejects_tampering(tmp_path):
    async def runner(config, context, index):
        yield wf.event("final", content="ok")
    first = collect(tmp_path, "/review sim", runner)
    run_id = trace(first)["run_id"]
    store = ex.Store(tmp_path, 14, 7, "test-signing-secret")
    path = store.directory / (run_id + ".json")
    envelope = json.loads(path.read_text(encoding="utf-8"))
    envelope["record"]["status"] = "completed"
    path.write_text(json.dumps(envelope), encoding="utf-8")
    with pytest.raises(wf.WorkflowError, match="Checkpoint"):
        store.load(run_id)


def test_deploy_node_never_dispatches(tmp_path):
    g = graph()
    g["nodes"][2]["type"] = "deploy"
    async def runner(config, context, index):
        pytest.fail("Deploy must not dispatch to provider")
        yield
    result = collect(tmp_path, "/review sim", runner, g=g)
    assert result[-1]["code"] == "workflow_deploy_blocked"
    assert trace(result)["status"] == "blocked"
