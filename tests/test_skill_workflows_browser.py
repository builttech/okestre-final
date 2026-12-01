"""Web workflow editor, persistence and SSE execution with simulated provider."""
import json
import pytest
from playwright.sync_api import sync_playwright, expect
from test_desktop import desktop


@pytest.mark.parametrize("desktop", ["mock-agent"], indirect=True)
def test_workflow_editor_and_native_chat(desktop):
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="msedge", headless=True)
        page = browser.new_page(viewport={"width": 1440, "height": 950})
        try:
            page.goto(desktop["url"])
            page.wait_for_function("window.okestreSettings && state.projects.length > 0")
            project = page.evaluate("state.projects[0].id")
            page.evaluate("id=>selectProject(id)", project)
            page.evaluate("window.okestreSettings.openSection('skills')")
            panel = page.locator('[data-settings-tab-panel="skills"], .ok-skills-dock')
            expect(panel.get_by_role("button", name="Nova skill")).to_be_enabled()
            panel.get_by_role("button", name="Nova skill").click()
            panel.locator('[name="name"]').fill("workflow-review")
            panel.get_by_role('tab',name='Instruções',exact=True).click()
            panel.locator('[data-skill-editor-mode="markdown"]').click()
            panel.locator('[name="content"]').fill("Revise a solicitação.")
            panel.get_by_role('tab',name='Workflow',exact=True).click()
            panel.locator("[data-workflow-mode]").select_option("sequential")
            add = panel.locator("[data-workflow-add]")
            add.click()
            add.click()
            steps = panel.locator("[data-workflow-steps] > div")
            steps.nth(0).get_by_label("Título", exact=True).fill("Analisar")
            steps.nth(0).get_by_label("Instruções da etapa").fill("Identifique o contexto.")
            steps.nth(1).get_by_label("Título", exact=True).fill("Revisar")
            steps.nth(1).get_by_label("Instruções da etapa").fill("Revise as evidências.")
            steps.nth(1).get_by_role("button", name="Subir").click()
            expect(steps.nth(0).get_by_label("Título", exact=True)).to_have_value("Revisar")
            panel.get_by_role("button", name="Salvar skill").click()
            expect(panel.locator("[data-skill-status]")).to_have_text("Skills salvas.")
            api = desktop["origin"] + f"/api/projects/{project}/agent/skills"
            saved = page.request.get(api).json()["skills"][0]
            assert [s["title"] for s in saved["workflow"]["steps"]] == ["Revisar", "Analisar"]
            panel.locator(".ok-skill-row").filter(has_text="/workflow-review").click()
            panel.get_by_role('tab',name='Workflow',exact=True).click()
            expect(panel.locator("[data-workflow-mode]")).to_have_value("sequential")
            expect(steps).to_have_count(2)
            panel.locator("[data-skill-cancel]").click()
            run_url = desktop["origin"] + f"/api/projects/{project}/agent/run"
            response = page.request.post(run_url, data={"prompt": "/workflow-review", "provider": "codex-cli"})
            assert response.ok, response.text()
            events = [json.loads(line[5:]) for line in response.text().splitlines() if line.startswith("data:")]
            assert events[-1]["type"] == "final"
            assert "### Revisar" in events[-1]["content"] and "### Analisar" in events[-1]["content"]
            trace = [item for item in events if item["type"] == "skills_activated"][-1]["skills"][0]
            assert [s["status"] for s in trace["workflow"]["steps"]] == ["returned", "returned"]
            page.evaluate("switchTab('tab-agent')")
            frame = page.frame_locator("#tab-agent iframe:not([hidden])")
            composer = frame.locator('[data-testid="agent-composer"] textarea')
            expect(composer).to_be_visible(timeout=60000)
            composer.fill("/workflow-review")
            frame.locator('[data-testid="agent-send"]').click()
            details = page.locator("[data-native-skill-trace]")
            expect(details).to_contain_text("1. Revisar · Resposta recebida", timeout=20000)
            expect(details).to_contain_text("2. Analisar · Resposta recebida")
            expect(frame.locator('[data-testid="agent-stop"]')).not_to_be_visible(timeout=20000)
        finally:
            browser.close()


@pytest.mark.parametrize("desktop", ["mock-agent"], indirect=True)
def test_visual_workflow_web_approval_and_resume(desktop):
    from test_workflow_execution import graph, put
    g = {**graph(), "version": 1, "status": "active"}
    mermaid = "flowchart LR\n  n_start --> n_decision\n"
    put(desktop["project"], ".documents/flow/flow.mmd", mermaid)
    put(desktop["project"], ".documents/flow/flow.editor.json", json.dumps({**g, "mermaid": mermaid}))
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="msedge", headless=True)
        page = browser.new_page(viewport={"width": 1440, "height": 950})
        try:
            page.goto(desktop["url"])
            page.wait_for_function("window.okestreSettings && state.projects.length > 0")
            project = page.evaluate("state.projects[0].id")
            page.evaluate("id=>selectProject(id)", project)
            page.evaluate("window.okestreSettings.openSection('skills')")
            panel = page.locator('[data-settings-tab-panel="skills"], .ok-skills-dock')
            expect(panel.get_by_role("button", name="Nova skill")).to_be_enabled()
            panel.get_by_role("button", name="Nova skill").click()
            panel.locator('[name="name"]').fill("visual-review")
            panel.get_by_role('tab',name='Instruções',exact=True).click()
            panel.locator('[data-skill-editor-mode="markdown"]').click()
            panel.locator('[name="content"]').fill("Revise o contexto.")
            panel.get_by_role('tab',name='Workflow',exact=True).click()
            panel.locator("[data-workflow-mode]").select_option("visual")
            expect(panel.locator("[data-workflow-note]")).to_contain_text("pedido contém:")
            panel.get_by_role("button", name="Salvar skill").click()
            expect(panel.locator("[data-skill-status]")).to_have_text("Skills salvas.")
            page.evaluate("switchTab('tab-agent')")
            frame = page.frame_locator("#tab-agent iframe:not([hidden])")
            composer = frame.locator('[data-testid="agent-composer"] textarea')
            expect(composer).to_be_visible(timeout=60000)
            composer.fill("/visual-review sim")
            frame.locator('[data-testid="agent-send"]').click()
            details = page.locator("[data-native-skill-trace]")
            expect(details).to_contain_text("Aguardando aprovação", timeout=20000)
            expect(frame.locator('[data-testid="agent-stop"]')).not_to_be_visible(timeout=20000)
            import re
            run_id = re.search(r"Execução ([a-f0-9]{32})", details.inner_text())[1]
            composer.fill("/aprovar-workflow " + run_id + " /visual-review sim")
            frame.locator('[data-testid="agent-send"]').click()
            expect(details).to_contain_text("Finalizada", timeout=20000)
            expect(details).to_contain_text("gate · Aprovada")
            expect(details).to_contain_text("no · Não percorrida")
            expect(frame.locator('[data-testid="agent-stop"]')).not_to_be_visible(timeout=20000)
        finally:
            browser.close()
