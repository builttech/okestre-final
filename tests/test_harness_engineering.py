"""Regression of actual Harness initialization and native path validation."""
from pathlib import Path
from types import SimpleNamespace

import pytest

from gitide_server import native_harness, main
from gitide_server.workflow_execution import safe_path
from gitide_server.skill_workflows import WorkflowError


@pytest.mark.parametrize("file_exists", [True, False])
def test_initialize_project_structure(tmp_path, file_exists):
    project = SimpleNamespace(path=str(tmp_path), name="Harness test")
    expected = {
        "architecture": ".documents/architecture/architecture.md",
        "task": ".documents/task/task.md",
    }
    if file_exists:
        for relative in expected.values():
            path = tmp_path / relative
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text("preserve existing content", encoding="utf-8")
    historical=tmp_path/".documents/design/design.md"
    historical.parent.mkdir(parents=True,exist_ok=True)
    historical.write_text("Histórico",encoding="utf-8")
    result = main._sdd_ensure_project_structure(project)
    assert historical.read_text(encoding="utf-8")=="Histórico"
    assert not (tmp_path/".documents/dri/dri.md").exists()
    assert (tmp_path / ".documents/requirements").is_dir()
    for relative in expected.values():
        path = tmp_path / relative
        assert path.is_file()
        if file_exists:
            assert path.read_text(encoding="utf-8") == "preserve existing content"
            assert relative not in result["created"]
        else:
            assert relative in result["created"]
    assert main._sdd_ensure_project_structure(project)["created"] == []


def test_create_new_req(tmp_path):
    from test_native_harness import filled
    relative = ".documents/requirements/REQ-3089-harness.md"
    content = filled("REQ-01-template.md", "# REQ-3089 — Harness Engineering")
    native_harness.validate_write(tmp_path, {"filepath": relative, "content": content}, 0, "write_file")
    target = safe_path(tmp_path, relative)
    assert target == tmp_path / relative
    assert not target.exists()  # validation alone must not write


@pytest.mark.parametrize("invalid_path", ["..", "/etc/passwd", "\\windows\\system32", "../outside.md", "C:/outside.md"])
def test_path_validation_rejection(tmp_path, invalid_path):
    with pytest.raises(WorkflowError):
        safe_path(tmp_path, invalid_path)
    with pytest.raises(ValueError):
        native_harness.validate_write(tmp_path, {"filepath": invalid_path, "content": "test"}, 0, "write_file")


def test_task_context_reads_v2_details_and_exact_architectures(tmp_path):
    from test_native_harness import filled
    project = SimpleNamespace(path=str(tmp_path), name="Harness test")
    task = "TASK-RF-0001-01-001"
    another = "TASK-RF-0001-01-002"
    def put(relative, text):
        path = tmp_path / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")
        return path
    task_path = put(".documents/task/task.md", f"- [ ] {another}: Referência a {task}\n- [ ] {task}: Implementar\n")
    detail_path = put(".documents/task/task.details.md",
                      f"# {task} — Implementação\n- **Identificação:** RF-0001-01 / ARC-0001\n"
                      f"# {another} — Outro\n- **Objetivo:** Não incluir\n")
    put(".documents/architecture/architecture.md", filled("architecture.md", "# ARC-0000 — Global"))
    put(".documents/architecture/modules/ARC-0001-auth.md", filled("architecture-module.md", "# ARC-0001 — Auth"))
    result = main._find_task_context(project, task)
    assert result["task_line"] == f"- [ ] {task}: Implementar"
    assert "Não incluir" not in result["details"]
    assert [doc["id"] for doc in result["architectures"]] == ["ARC-0000", "ARC-0001"]
    assert not result["diagnostics"]
    detail_path.write_text(f"# {task} — Um\n# {task} — Dois\n", encoding="utf-8")
    result = main._find_task_context(project, task)
    assert not result["details"]
    assert any("duplicado" in issue for issue in result["diagnostics"])
    detail_path.write_text(f"## Plano — {task}\nPlano histórico\n", encoding="utf-8")
    result = main._find_task_context(project, task)
    assert "Plano histórico" in result["details"]
    assert any("legado" in issue for issue in result["diagnostics"])
    task_path.write_text(f"- [ ] {task}: Um\n- [ ] {task}: Dois\n", encoding="utf-8")
    assert not main._find_task_context(project, task)["task_line"]
    assert main._read_project_text(project, "../outside.md") == ""


def test_task_dependency_projection_and_manual_transition(tmp_path):
    from gitide_server.sdd_tasks import task_readiness, check_task_transition
    a, b = "TASK-RF-0001-01-001", "TASK-RF-0001-01-002"
    before = f"- [ ] {a}: Primeiro\n- [ ] {b}: Segundo\n"
    details = f"# {a} — Primeiro\n- **Dependências:** Nenhuma\n# {b} — Segundo\n- **Dependências:** {a}\n"
    rows = task_readiness(before, details)
    assert [row["planning_status"] for row in rows] == ["dependencies_met", "blocked"]
    assert rows[1]["unresolved_dependencies"] == [a]
    assert not any(row["completion_verified"] for row in rows)
    with pytest.raises(ValueError, match="dependências não concluídas"):
        check_task_transition(before, before.replace(f"[ ] {b}", f"[x] {b}"), details)
    first = before.replace(f"[ ] {a}", f"[x] {a}")
    both = first.replace(f"[ ] {b}", f"[x] {b}")
    check_task_transition(before, first, details)
    check_task_transition(first, both, details)
    check_task_transition(before, both, details)
    assert task_readiness(first, details)[1]["planning_status"] == "dependencies_met"
    cyclic = details.replace("Nenhuma", b)
    with pytest.raises(ValueError, match="Dependência circular"):
        check_task_transition(before, both, cyclic)
    duplicate = details + f"# {b} — Duplicada\n"
    with pytest.raises(ValueError, match="ambígua"):
        check_task_transition(first, both, duplicate)
    assert task_readiness(before, "")[0]["planning_status"] == "unplanned"
    check_task_transition(before, both, "")  # legacy manual checklist, not verified execution


def test_rest_dependency_gate_and_stale_line(tmp_path):
    from fastapi import HTTPException
    a, b = "TASK-RF-0001-01-001", "TASK-RF-0001-01-002"
    project = SimpleNamespace(path=str(tmp_path), id=1, name="Harness test")
    folder = tmp_path / ".documents/task"
    folder.mkdir(parents=True)
    task_file = folder / "task.md"
    original = f"- [ ] {a}: A\n- [ ] {b}: B\n"
    task_file.write_text(original, encoding="utf-8")
    (folder / "task.details.md").write_text(
        f"# {a} — A\n- **Dependências:** Nenhuma\n# {b} — B\n- **Dependências:** {a}\n", encoding="utf-8")
    db = SimpleNamespace(add=lambda item: None, commit=lambda: None)
    def request(line, code):
        return main.SddCriteriaUpdateRequest(criteria=[main.SddCriteriaItem(line_no=line, checked=True, code=code)])
    assert main.get_sdd_project_tasks(project)["criteria"][1]["planning_status"] == "blocked"
    for req in (request(2, b), request(1, b)):
        with pytest.raises(HTTPException) as caught:
            main.update_sdd_project_tasks(req, project, db, None)
        assert caught.value.status_code == 409
        assert task_file.read_text(encoding="utf-8") == original
    assert main.update_sdd_project_tasks(request(1, a), project, db, None)["status"] == "success"
    assert main.update_sdd_project_tasks(request(2, b), project, db, None)["status"] == "success"
    assert all(row["checked"] for row in main.get_sdd_project_tasks(project)["criteria"])
