"""Native Harness contract and guarded document preparation."""
import json
import re
from types import SimpleNamespace

import pytest

from gitide_server import native_harness as native


def filled(template, title):
    source, _ = native._template(template)
    headings = [line for line in source.splitlines() if re.match(r"^#{2,3} \d", line)]
    return title + "\n\n" + "\n\n".join(line + "\nInformação documentada." for line in headings) + "\n"


def test_catalog_and_context_use_installed_templates():
    rows = native.catalog()
    assert len(rows) == 11
    assert all(row["scope"] == "native" for row in rows)
    assert all(len(row["sha256"]) == 64 for row in rows if row["template"])
    assert native.context("Olá", page="tab-sdd").count("TEMPLATE OFICIAL:") == 9
    assert "## 6. Aceite macro" in native.context("Criar requisito")
    assert "## 17. Histórico" in native.context("Criar requisito")
    assert not {"harness-design","harness-dri"} & {r["name"] for r in rows}
    assert native.context("Olá", page="tab-files") == ""
    assert native.explicit("/harness-preparar Criar cadastro")
    assert not native.explicit("Explique /harness-preparar")


def test_native_rejects_incomplete_or_wrong_stage_documents(tmp_path):
    path = ".documents/project-charter.md"
    with pytest.raises(ValueError, match="Template incompleto"):
        native.validate_write(tmp_path, {"filepath": path, "content": "# TAP"}, 0, "write_file")
    native.validate_write(tmp_path, {"filepath": path, "content": filled("project-charter.md", "# Project Charter (TAP)")}, 0, "write_file")
    with pytest.raises(ValueError):
        native.validate_write(tmp_path, {"filepath": path, "content": "# TAP"}, 1, "write_file")
    with pytest.raises(ValueError, match="Estimativas"):
        native.validate_write(tmp_path, {"filepath": ".documents/estimativa/estimativas.json", "content": "{}"}, 2, "write_file")
    with pytest.raises(ValueError):
        native.validate_write(tmp_path, {"filepath": "../outside.md", "content": "x"}, 0, "write_file")


def test_native_req_identity_and_task_history(tmp_path):
    path = ".documents/requirements/REQ-0001-cadastro.md"
    content = filled("REQ-01-template.md", "# REQ-0001 — Cadastro")
    native.validate_write(tmp_path, {"filepath": path, "content": content}, 0, "write_file")
    with pytest.raises(ValueError, match="ID do título"):
        native.validate_write(tmp_path, {"filepath": path, "content": content.replace("REQ-0001", "REQ-0002")}, 0, "write_file")
    task_path = tmp_path / ".documents/task/task.md"
    task_path.parent.mkdir(parents=True)
    old = "- [x] TASK-RF-0001-01-001: Preservar\n"
    task_path.write_text(old, encoding="utf-8")
    args = {"filepath": ".documents/task/task.md", "target_content": old}
    native.validate_write(tmp_path, {**args, "replacement_content": old + "- [ ] TASK-RF-0001-01-002: Nova\n"}, 2, "patch_file")
    for change in ("- [ ] TASK-RF-0001-01-001: Preservar\n", old + "- [x] TASK-RF-0001-01-002: Nova\n",
                   old + "- [ ] TASK-INVALID: Nova\n", old + old):
        with pytest.raises(ValueError):
            native.validate_write(tmp_path, {**args, "replacement_content": change}, 2, "patch_file")


def test_native_contextual_api_validates_before_write(tmp_path, monkeypatch):
    monkeypatch.setenv("GITIDE_DATA_DIR", str(tmp_path / "metadata"))
    from agents.testing import ModelStep, ScriptedModel, assistant_message, function_call
    from fastapi.testclient import TestClient
    from gitide_server import main
    from gitide_server.ai import runtime
    from gitide_server.database import Project, SessionLocal

    root = tmp_path / "project"
    root.mkdir()
    monkeypatch.setattr(main, "get_current_user_from_request", lambda request: SimpleNamespace(id=1, role="root"))
    monkeypatch.setattr(main.agent, "load_agent_config", lambda: {
        "enabled_tools": ["read_file", "write_file", "patch_file", "execute_command"]})
    model = ScriptedModel([
        ModelStep(output=[function_call("write_file", {"filepath": ".documents/project-charter.md", "content": "# TAP"}, call_id="bad-tap")]),
        ModelStep(output=[assistant_message("Documento rejeitado.")]),
    ])
    monkeypatch.setattr(runtime, "model_client", lambda config: (model, None))
    with SessionLocal() as db:
        project = Project(name="native-harness-test", path=str(root))
        db.add(project)
        db.commit()
        project_id = project.id
    try:
        client = TestClient(main.app)
        headers = {"Authorization": f"Bearer {main.API_KEY}"}
        catalog = client.get("/api/agent/skills/native", headers=headers)
        assert catalog.status_code == 200, catalog.text
        assert len(catalog.json()["skills"]) == 12
        response = client.post(f"/api/projects/{project_id}/agent/contextual/run", headers=headers,
            json={"page": "tab-sdd", "prompt": "/harness-preparar Cadastro"})
        assert response.status_code == 200, response.text
        events = [json.loads(line[6:]) for line in response.text.splitlines() if line.startswith("data: ")]
        assert events[-1]["type"] == "error", events
        assert not (root / ".documents/project-charter.md").exists()
        assert any(e.get("type") == "skills_activated" and e["skills"][0]["scope"] == "native" for e in events)
    finally:
        with SessionLocal() as db:
            db.delete(db.get(Project, project_id))
            db.commit()


def test_native_task_details_requires_nonempty_unique_fields(tmp_path):
    relative = ".documents/task/task.details.md"
    text, _ = native._template("task.details.md")
    args = {"filepath": relative, "content": text}
    native.validate_write(tmp_path, args, 2, "write_file")
    for invalid in (
        text.replace("- **Objetivo:** Resultado esperado", "- **Objetivo:**"),
        text.replace("- **Objetivo:** Resultado esperado", "- **Objetivo:** A\\n- **Objetivo:** B".replace("\\n", "\n")),
        text.replace("TASK-RF-0001-01-001", "TASK-INVALID"),
    ):
        with pytest.raises(ValueError, match="Task Details"):
            native.validate_write(tmp_path, {**args, "content": invalid}, 2, "write_file")
