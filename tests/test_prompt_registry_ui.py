"""Browser acceptance of the actual settings surface and real local registry API."""
from playwright.sync_api import sync_playwright, expect
from test_desktop import desktop


def test_prompt_studio_publish_compare_rollback_and_conflict(desktop):
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="msedge", headless=True)
        page = browser.new_page(viewport={"width":1440,"height":900})
        page.on("dialog", lambda dialog: dialog.accept())
        try:
            page.goto(desktop["url"])
            page.wait_for_function("typeof state !== 'undefined' && state.apiKey && state.projects.length && window.okestreSettings")
            pid = page.evaluate("state.projects.find(p=>p.name==='Demo').id")
            page.evaluate("id=>selectProject(id)", pid)
            page.evaluate("window.okestreSettings.openSection('prompt-registry')")
            panel = page.locator('[data-settings-tab-panel="prompt-registry"]')
            expect(panel).to_be_visible()
            expect(panel.locator('[data-pr-catalog] button')).to_have_count(4)
            expect(panel.locator('[data-pr-active]')).to_contain_text("Versão ativa v0")
            body = panel.locator('[data-pr-body]')
            body.fill("Orientação de apresentação de teste.")
            panel.locator('[data-pr-publish]').click()
            expect(panel.locator('[data-pr-active]')).to_contain_text("Versão ativa v1")
            panel.locator('[data-pr-history] button').filter(has_text="v0").click()
            expect(panel.locator('[data-pr-compare]')).to_be_visible()
            expect(panel.locator('[data-pr-current]')).to_have_text("Orientação de apresentação de teste.")
            expect(panel.locator('[data-pr-old]')).to_contain_text("Você é o agente nativo")
            panel.locator('[data-pr-activate]').click()
            expect(panel.locator('[data-pr-active]')).to_contain_text("Versão ativa v0")
            body.fill("Rascunho não publicado.")
            headers = page.evaluate("getHeaders()")
            api = desktop["origin"] + f"/api/projects/{pid}/agent/prompts/native.agent"
            response = page.request.post(api + "/publish",headers=headers,data={"body":"Versão concorrente","expected_revision":2})
            assert response.ok, response.text()
            panel.locator('[data-pr-refresh]').click()
            expect(panel.locator('[data-pr-status]')).to_contain_text("revisão anterior")
            expect(body).to_have_value("Rascunho não publicado.")
            expect(panel.locator('[data-pr-publish]')).to_be_disabled()
            panel.locator('[data-pr-reset]').click()
            expect(body).to_have_value("Versão concorrente")
            panel.locator('[data-pr-catalog] button').filter(has_text="Builder visual").click()
            expect(body).to_have_value("")
            expect(panel.locator('[data-pr-active]')).to_contain_text("Versão ativa v0")
            page.set_viewport_size({"width":800,"height":700})
            assert panel.locator('.registry-grid').evaluate("(e)=>e.scrollWidth<=e.clientWidth+2")
        finally:
            browser.close()
