"""Model selectors share the settings catalog without calling external discovery."""
from playwright.sync_api import sync_playwright, expect
from test_desktop import desktop


def test_catalog_settings_and_compact_composers(desktop):
    with sync_playwright() as p:
        browser=p.chromium.launch(channel="msedge",headless=True)
        context=browser.new_context(viewport={"width":1440,"height":950})
        context.add_init_script("try{localStorage.setItem('revyme-onboarding-completed','true')}catch{}")
        page=context.new_page()
        catalog=[{"id":"gpt-6.2-sol","label":"GPT-6.2 Sol"}]
        refreshes=[]
        def local(route):
            route.fulfill(json={"models":catalog,"source":"cached"})
        def refresh(route):
            refreshes.append(route.request.url)
            catalog[:]=[{"id":"gpt-6.2-astra","label":"GPT-6.2 Astra"},{"id":"gpt-6-luna","label":"GPT-6 Luna"}]
            route.fulfill(json={"models":catalog,"source":"openai"})
        page.route("**/api/agent/models/catalog",local)
        page.route("**/api/agent/models",refresh)
        try:
            page.goto(desktop["url"])
            page.wait_for_function("typeof state!=='undefined' && state.apiKey && state.projects.length && window.okestreSettings")
            pid=page.evaluate("state.projects.find(p=>p.name==='Demo').id")
            page.evaluate("id=>{selectProject(id);switchTab('tab-agent')}",pid)
            native=page.frame_locator('#tab-agent iframe:not([hidden])')
            expect(native.locator('[data-testid="agent-composer"] textarea')).to_be_visible(timeout=60000)
            native.get_by_label("Provedor de IA").select_option("openai")
            models=native.get_by_label("Modelo OpenAI")
            expect(models).to_have_value("gpt-6.2-sol")
            expect(models.locator("option")).to_have_count(1)
            def check_composer(frame):
                composer=frame.locator('[data-testid="agent-composer"]')
                expect(composer.get_by_text("Atualizar modelos",exact=True)).to_have_count(0)
                expect(composer.get_by_text("ID manual",exact=True)).to_have_count(0)
                expect(composer.get_by_text("Modelos retornados pela API.",exact=False)).to_have_count(0)
                expect(composer.locator('input[aria-label="Modelo OpenAI"]')).to_have_count(0)
            check_composer(native)
            assert not refreshes
            page.evaluate("window.okestreSettings.openSection('agent-config')")
            page.evaluate("loadAgentConfig()")
            limits=page.locator('#agent-execution-policies')
            expect(limits).to_be_visible()
            operations=limits.locator('[data-context="builder"][data-policy-field="max_tools"]')
            expect(operations).to_have_value("100")
            expect(limits.locator('[data-context="builder"][data-policy-field="max_discoveries"]')).to_have_value("150")
            operations.fill("125")
            assert page.evaluate("collectExecutionPolicies().builder.max_tools")==125
            operations.fill("100")
            page.locator("#agent-provider").select_option("openai")
            expect(page.locator("#agent-refresh-models")).to_be_visible()
            page.locator("#agent-refresh-models").click()
            expect(page.locator("#agent-model option")).to_have_count(2)
            assert len(refreshes)==1
            page.evaluate("switchTab('tab-agent')")
            expect(models).to_have_value("gpt-6.2-astra")
            expect(models.locator("option")).to_have_count(2)
            models.select_option("gpt-6-luna")
            expect(models).to_have_value("gpt-6-luna")
            check_composer(native)
            page.evaluate("switchTab('tab-builder-visual')")
            page.locator('[data-builder-panel="vibe"]').click(timeout=60000)
            visual=page.frame_locator('#builder-frame-container iframe:not([hidden])')
            expect(visual.get_by_label("Provedor de IA")).to_be_visible(timeout=60000)
            visual.get_by_label("Provedor de IA").select_option("openai")
            expect(visual.get_by_label("Modelo OpenAI").locator("option")).to_have_count(2)
            check_composer(visual)
            assert len(refreshes)==1
        finally:
            browser.close()
