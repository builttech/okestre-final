"""Desktop observability panel, real browser, isolated local retrieval."""
from playwright.sync_api import sync_playwright, expect
from test_desktop import desktop


def test_observability_studio(desktop):
    with sync_playwright() as p:
        browser=p.chromium.launch(channel="msedge",headless=True)
        page=browser.new_page(viewport={"width":1440,"height":900})
        page.on("dialog",lambda dialog:dialog.accept())
        try:
            page.goto(desktop["url"])
            page.wait_for_function("typeof state!=='undefined' && state.apiKey && state.projects.length && window.okestreSettings")
            pid=page.evaluate("state.projects.find(p=>p.name==='Demo').id")
            page.evaluate("id=>selectProject(id)",pid)
            page.evaluate("window.okestreSettings.openSection('knowledge')")
            kn=page.locator('[data-settings-tab-panel="knowledge"]')
            expect(kn).to_be_visible()
            kn.locator('#kn-path').fill('sample.txt')
            kn.get_by_role('button',name='Cadastrar fonte').click()
            expect(kn.locator('[data-kn-sources]')).to_contain_text('sample.txt')
            kn.get_by_role('button',name='Indexar',exact=True).click()
            expect(kn.locator('[data-kn-sources]')).to_contain_text('Indexada')
            kn.locator('#kn-query').fill('Desktop')
            kn.get_by_role('button',name='Buscar',exact=True).click()
            expect(kn.locator('[data-kn-results]')).to_contain_text('Desktop file')
            page.evaluate("window.okestreSettings.openSection('observability')")
            panel=page.locator('[data-settings-tab-panel="observability"]')
            expect(panel).to_be_visible()
            expect(panel.locator('[data-ob-status]')).to_contain_text('Histórico carregado')
            panel.locator('#ob-operation').select_option('knowledge')
            expect(panel.locator('[data-ob-runs]')).to_contain_text('knowledge')
            panel.get_by_role('button',name='Ver trace',exact=True).first.click()
            expect(panel.locator('[data-ob-detail]')).to_contain_text('retrieval')
            expect(panel.locator('[data-ob-detail]')).not_to_contain_text('Desktop file')
            with page.expect_download() as event:
                panel.get_by_role('button',name='Exportar trace JSON').click()
            assert event.value.suggested_filename.startswith('okestre-trace-')
            panel.locator('#ob-enabled').uncheck()
            panel.locator('#ob-days').fill('7')
            panel.locator('[data-ob-save]').click()
            expect(panel.locator('[data-ob-status]')).to_contain_text('Histórico carregado')
            expect(panel.locator('#ob-enabled')).not_to_be_checked()
            panel.locator('[data-ob-clear]').click()
            expect(panel.locator('[data-ob-summary]')).to_contain_text('0 execuções')
            expect(panel.locator('[data-ob-export]')).to_be_disabled()
        finally:
            browser.close()
