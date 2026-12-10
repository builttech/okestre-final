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
