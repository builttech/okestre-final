"""Contextual assistant profiles, permissions, and full Web dock."""
import json

import pytest
from playwright.sync_api import sync_playwright, expect

from gitide_server import page_assistant
from test_desktop import desktop


def test_profiles_have_distinct_context_and_read_only_tools(tmp_path):
    folder = tmp_path / ".documents" / "fluxogramas"
    folder.mkdir(parents=True)
    (folder / "processo.mmd").write_text("flowchart LR\nA --> B", encoding="utf-8")
    (folder / "secrets.json").write_text("{}", encoding="utf-8")
    other = tmp_path / ".documents" / "design"
    other.mkdir()
    (other / "design.md").write_text("# Design", encoding="utf-8")
    context = page_assistant.context(tmp_path, "tab-flowcharts", "Fluxograma: processo")
    assert "Mermaid" in context and "Fluxograma: processo" in context
    assert ".documents/fluxogramas/processo.mmd" in context
    assert "secrets.json" not in context and "design.md" not in context
    assert "processo.mmd" not in page_assistant.context(tmp_path, "tab-tokens", "")
    enabled = ["read_file", "write_file", "patch_file", "execute_command", "git_deploy", "git_status", "git_branches", "execute_db_query"]
    assert page_assistant.permitted_tools("tab-flowcharts", enabled) == ["read_file"]
    assert page_assistant.permitted_tools("tab-git", enabled) == ["git_status", "git_branches"]
    assert page_assistant.permitted_tools("tab-settings", enabled) == []
    assert len(page_assistant.PROFILES) == 18
    assert {"tab-builder-visual", "tab-agent"}.isdisjoint(page_assistant.PROFILES)
    assert page_assistant.check_read(tmp_path, "tab-flowcharts", ".documents/fluxogramas/processo.mmd").is_file()
    for path in (".documents/design/design.md", ".documents/fluxogramas/../../secrets.json",
                 ".documents/fluxogramas/secrets.json", "../external.txt"):
        with pytest.raises(ValueError):
            page_assistant.check_read(tmp_path, "tab-flowcharts", path)
    with pytest.raises(ValueError):
        page_assistant.check_read(tmp_path, "tab-files", ".env.local")


def test_request_validates_history():
    with pytest.raises(ValueError):
        page_assistant.PageRequest(page="tab-flowcharts", prompt="teste", history=[{"role":"system","content":"x"}])
    with pytest.raises(ValueError):
        page_assistant.PageRequest(page="tab-flowcharts", prompt="x" * 12001)


@pytest.mark.parametrize("desktop", ["mock-agent"], indirect=True)
def test_contextual_dock_web(desktop):
    folder = desktop["project"] / ".documents" / "fluxogramas"
    folder.mkdir(parents=True)
    (folder / "processo.mmd").write_text("flowchart LR\nA --> B", encoding="utf-8")
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="msedge", headless=True)
        page = browser.new_page(viewport={"width":1440,"height":950})
        try:
            page.goto(desktop["url"])
            page.wait_for_function("typeof state !== 'undefined' && state.projects.length > 0 && !!document.getElementById('page-assistant')")
            project = page.evaluate("state.projects[0].id")
            page.evaluate("id=>selectProject(id)", project)
            page.evaluate("switchTab('tab-flowcharts')")
            icon = page.locator("#btn-page-assistant")
            panel = page.locator("#page-assistant")
            expect(icon).to_be_enabled()
            expect(page.locator(".topbar #btn-auth-logout")).to_have_count(0)
            expect(page.locator('.topbar .status-panel > a[href="/connect-device"]')).to_have_count(0)
            assert page.locator('[data-workspace-action="local-devices"]').count() == 1
            assert page.locator('[data-workspace-action="logout"]').count() == 1
            before = page.locator(".content-area").bounding_box()["width"]
            icon.click()
            expect(panel).to_be_visible()
            expect(panel.locator("[data-pa-title]")).to_have_text("IA · Fluxogramas")
            assert page.locator(".content-area").bounding_box()["width"] < before
            assert panel.bounding_box()["x"] >= page.locator(".content-area").bounding_box()["x"] + page.locator(".content-area").bounding_box()["width"] - 2
            expect(page.locator("#tab-flowcharts")).to_have_class(__import__("re").compile(r"\bactive\b"))
            frame=page.frame_locator('#page-assistant iframe[data-native-context="tab-flowcharts"]:not([hidden])')
            composer=frame.locator('[data-testid="agent-composer"] textarea')
            expect(composer).to_be_visible(timeout=60000)
            expect(panel.locator("textarea")).to_have_count(0)
            composer.fill("Analise o processo")
            with page.expect_request(lambda r: r.method == "POST" and r.url.endswith("/agent/contextual/run")) as req:
                composer.press("Enter")
            payload=req.value.post_data_json
            assert payload["page"]=="tab-flowcharts"
            assert payload["selection"]=="Biblioteca de fluxogramas"
            expect(frame.get_by_text("Analise o processo", exact=True)).to_be_visible(timeout=20000)
            expect(frame.get_by_text("Sem contexto automático", exact=True)).to_be_visible(timeout=20000)
            expect(panel.locator('[data-pa-chats] option')).not_to_have_count(1, timeout=20000)
            page.evaluate("switchTab('tab-git')")
            expect(panel.locator("[data-pa-title]")).to_have_text("IA · Git")
            git=page.frame_locator('#page-assistant iframe[data-native-context="tab-git"]:not([hidden])')
            git_composer=git.locator('[data-testid="agent-composer"] textarea')
            expect(git_composer).to_be_visible(timeout=60000)
            expect(git.get_by_text("Analise o processo", exact=True)).to_have_count(0)
            git_composer.fill("Pergunta do Git")
            page.evaluate("switchTab('tab-flowcharts')")
            expect(frame.get_by_text("Analise o processo", exact=True)).to_be_visible()
            page.evaluate("switchTab('tab-git')")
            expect(git_composer).to_have_value("Pergunta do Git")
            panel.get_by_role("button",name="Fechar painel de IA").click()
            expect(panel).not_to_be_visible()
            icon.click()
            expect(git_composer).to_have_value("Pergunta do Git")
            expect(panel.locator('iframe')).to_have_count(2)
            api=desktop["origin"]+f"/api/projects/{project}/agent/contextual/run"
            status=page.request.get(api)
            assert status.ok and status.json()["version"]==1
            assert set(status.json()["pages"])==set(page_assistant.PROFILES)
            for excluded in ("bad-page","tab-builder-visual","tab-agent"):
                response=page.request.post(api,data={"page":excluded,"prompt":"teste"})
                assert response.status==422
            for excluded in ("tab-builder-visual","tab-agent"):
                page.evaluate("tab=>switchTab(tab)",excluded)
                expect(icon).not_to_be_visible()
                expect(panel).not_to_be_visible()
            page.evaluate("switchTab('tab-git')")
            expect(icon).to_be_visible()
            expect(panel).not_to_be_visible()
            response=page.request.post(api,data={"page":"tab-flowcharts","prompt":"teste"})
            assert response.ok, response.text()
            events=[json.loads(line[5:]) for line in response.text().splitlines() if line.startswith("data:")]
            assert events[-1]["type"]=="final"
        finally:
            browser.close()
