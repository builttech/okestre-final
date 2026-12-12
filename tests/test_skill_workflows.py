"""Workflow model, orchestration, safety boundaries and legacy regression."""
import asyncio
import json
import pytest

from gitide_server import agent_skills as skills
from gitide_server import skill_workflows as wf


def sequential(name="revisar"):
    return skills.Skill(name=name, content="Revise o pedido.", workflow={
        "mode": "sequential", "steps": [
            {"title": "Ler", "instructions": "Identifique os fatos."},
            {"title": "Revisar", "instructions": "Revise os fatos."},
        ]})


def save(root, *rows):
    return skills.save(root, skills.SkillUpdate(revision=skills.load(root)["revision"], skills=list(rows)))


def collect(workflow, trace, run_stage, config=None):
    async def go():
        return [json.loads(chunk.removeprefix("data: ")) async for chunk in
                wf.stream(workflow, config or {"enabled_tools": ["read_file", "write_file", "execute_command"]},
                          trace, "BASE", run_stage)]
    return asyncio.run(go())


def test_persistence_revision_and_manual_activation(tmp_path):
    row = sequential()
    before = save(tmp_path, row, skills.Skill(name="legacy", content="Base"))
    assert skills.load(tmp_path) == before
    assert skills.load(tmp_path)["skills"][0]["workflow"] == {"mode": "none", "steps": []}
    assert skills.prepare_context(tmp_path, "revisar") == ("", [])
    _, trace = skills.prepare_context(tmp_path, "/revisar")
    assert trace[0]["workflow_plan"]["steps"][1]["title"] == "Revisar"
    row.workflow.steps[0].title = "Inspecionar"
    after = save(tmp_path, row)
    assert before["revision"] != after["revision"]
    assert after["skills"][0]["workflow"]["steps"][0]["title"] == "Inspecionar"


@pytest.mark.parametrize("workflow", [
    {"mode": "sequential", "steps": []},
    {"mode": "harness", "steps": [{"title": "X", "instructions": "Y"}]},
    {"mode": "sequential", "steps": [{"title": " ", "instructions": "Y"}]},
    {"mode": "sequential", "steps": [{"title": "X", "instructions": "Y"}] * 2},
    {"mode": "sequential", "steps": [{"title": str(i), "instructions": "Y"} for i in range(7)]},
])
def test_invalid_definition(workflow):
    with pytest.raises(ValueError):
        skills.Skill(name="test", content="Base", workflow=workflow)


def test_manual_only_and_single_workflow(tmp_path):
    with pytest.raises(ValueError):
        skills.Skill(name="test", content="Base", alwaysApply=True, workflow={"mode": "harness"})
    with pytest.raises(ValueError):
        skills.Skill(name="test", content="Base", activation={"automatic": True, "terms": ["test"]}, workflow={"mode": "harness"})
    save(tmp_path, sequential("first"), sequential("second"))
    with pytest.raises(wf.WorkflowError, match="apenas uma"):
        skills.prepare_context(tmp_path, "/first /second")


def test_sequential_runtime_and_read_only():
    row = sequential().model_dump()
    workflow = wf.plan([{**row, "activation_reason": "manual"}])
    seen = []
    async def runner(config, context, index):
        seen.append((config, context, index))
        yield wf.event("start")
        yield wf.event("final", content="RESULTADO_" + str(index))
    events = collect(workflow, [{"name": row["name"]}], runner)
    assert [s[2] for s in seen] == [0, 1]
    assert all(s[0]["enabled_tools"] == ["read_file"] for s in seen)
    assert "RESULTADO_0" not in seen[0][1] and "RESULTADO_0" in seen[1][1]
    assert len([e for e in events if e["type"] == "final"]) == 1
    assert "RESULTADO_1" in events[-1]["content"]
    assert [s["status"] for s in events[-2]["skills"][0]["workflow"]["steps"]] == ["returned", "returned"]


@pytest.mark.parametrize("kind", ["error", "no-final", "write-error"])
def test_failed_stage_stops_remaining(kind):
    workflow = wf.plan([{"name": "harness", "activation_reason": "manual", "workflow": {"mode": "harness"}}])
    calls = []
    async def runner(config, context, index):
        calls.append(index)
        if kind == "error":
            yield wf.event("error", content="provider failed")
        elif kind == "write-error":
            yield wf.event("tool_result", tool="write_file", result='{"status":"error"}')
            yield wf.event("final", content="não confiar")
        else:
            yield wf.event("start")
    events = collect(workflow, [{"name": "harness"}], runner)
    assert calls == [0]
    assert events[-1]["type"] == "error"
    assert [s["status"] for s in events[-2]["skills"][0]["workflow"]["steps"]] == ["failed", "pending", "pending"]


def test_harness_permissions_and_document_paths(tmp_path):
    assert wf.allowed_tools({"enabled_tools": ["read_file", "write_file", "patch_file", "execute_command", "git_deploy", "execute_db_query"]}, "harness") == ["read_file", "write_file", "patch_file"]
    assert wf.check_write(tmp_path, ".documents/project-charter.md", 0)
    assert wf.check_write(tmp_path, ".documents/requirements/REQ-0001-test.md", 0)
    assert wf.check_write(tmp_path, ".documents/architecture/architecture.md", 1)
    assert wf.check_write(tmp_path, ".documents/architecture/modules/ARC-0001-test.md", 1)
    with pytest.raises(wf.WorkflowError):
        wf.check_write(tmp_path, ".documents/design/design.md", 1)
    assert wf.check_write(tmp_path, ".documents/task/task.md", 2)
    for estimate in (".documents/estimativa.md", ".documents/estimativa.json",
                     ".documents/estimativa/estimativas.json"):
        with pytest.raises(wf.WorkflowError, match="Estimativas"):
            wf.check_write(tmp_path, estimate, 2, "patch_file")
    for path in ["../outside.md", "main.py", ".documents/flow/flow.mmd", ".documents/design/design.md",
                 ".documents/requirements/../project-charter.md", "C:/outside.md", ".documents/requirements/REQ-0001-test.md:stream"]:
        with pytest.raises(wf.WorkflowError):
            wf.check_write(tmp_path, path, 0)
    docs = tmp_path / ".documents"
    docs.mkdir()
    path = docs / "project-charter.md"
    path.write_text("Histórico", encoding="utf-8")
    with pytest.raises(wf.WorkflowError, match="patch"):
        wf.check_write(tmp_path, ".documents/project-charter.md", 0, "write_file")
    assert wf.check_write(tmp_path, ".documents/project-charter.md", 0, "patch_file") == path
    assert path.read_text(encoding="utf-8") == "Histórico"


def test_harness_preflight():
    def missing(_):
        raise FileNotFoundError()
    wf.preflight_harness(missing, {"enabled_tools": ["read_file", "write_file", "patch_file"]})
    with pytest.raises(wf.WorkflowError, match="permissões"):
        wf.preflight_harness(missing, {"enabled_tools": ["read_file"]})
    with pytest.raises(wf.WorkflowError, match="fluxo"):
        wf.preflight_harness(lambda _: "invalid flow", {"enabled_tools": ["read_file", "write_file", "patch_file"]})


def test_harness_ends_at_review_boundary():
    workflow = wf.plan([{"name": "harness", "activation_reason": "manual", "workflow": {"mode": "harness"}}])
    seen = []
    async def runner(config, context, index):
        seen.append(index)
        assert "execute_command" not in config["enabled_tools"]
        yield wf.event("final", content="Resposta")
    events = collect(workflow, [{"name": "harness"}], runner)
    assert seen == [0, 1, 2]
    assert "aprovação do Harness permanece uma ação separada" in events[-1]["content"]
