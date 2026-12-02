"""Browser validation of the native settings hub with an isolated embedded relay."""
import pytest
from playwright.sync_api import sync_playwright, expect
from test_desktop import desktop


@pytest.mark.parametrize("desktop",["integrated-engine"],indirect=True)
def test_connections_in_native_settings_and_persistent_permissions(desktop):
    with sync_playwright() as p:
        browser=p.chromium.launch(channel="msedge",headless=True)
        page=browser.new_page(viewport={"width":1440,"height":950})
        page.on("dialog",lambda dialog:dialog.accept())
        try:
            page.goto(desktop["url"])
            page.wait_for_function("!!window.okestreSettings")
            page.evaluate("switchTab('tab-settings')")
            page.get_by_role("button",name="Conexões e permissões",exact=True).click()
            expect(page.locator("#oc-engine")).to_have_text("Serviço integrado ativo",timeout=20000)
            expect(page.locator("#oc-status")).to_have_text("Conectado")
            expect(page.locator("#oc-count")).to_have_text("0 de 1 projetos autorizados")
            expect(page.get_by_label("Permissão de Demo")).to_have_value("off")
            expect(page.locator("#oc-pair")).not_to_be_visible()
            page.locator("#oc-policy").select_option("read")
            page.locator("#oc-policy-save").click()
            expect(page.get_by_label("Permissão de Demo")).to_have_value("read")
            expect(page.locator("#oc-count")).to_have_text("1 de 1 projetos autorizados")
            page.get_by_label("Permissão de Demo").select_option("off")
            expect(page.get_by_label("Permissão de Demo")).to_have_value("off")
            expect(page.locator("#oc-count")).to_have_text("0 de 1 projetos autorizados")
            page.reload()
            page.wait_for_function("!!window.okestreSettings")
            page.evaluate("window.okestreSettings.openSection('desktop-connections')")
            expect(page.get_by_label("Permissão de Demo")).to_have_value("off")
            expect(page.locator("#oc-policy")).to_have_value("read")
            page.locator("#oc-pause").click()
            expect(page.locator("#oc-status")).to_have_text("Pausado")
            page.locator("#oc-pause").click()
            expect(page.locator("#oc-status")).to_have_text("Conectado")
            response=page.request.post(desktop["origin"]+"/desktop/action",data={"action":"engine_policy","mode":"write"})
            assert response.status==403
            assert (desktop["project"]/"sample.txt").read_text()=="Desktop file"
        finally:
            browser.close()

@pytest.mark.parametrize("desktop", ["integrated-engine"], indirect=True)
def test_reconnect_panel_polls_even_with_previous_credential(desktop):
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="msedge", headless=True)
        page = browser.new_page(viewport={"width": 1440, "height": 950})
        calls = []
        page.on("dialog", lambda dialog: dialog.accept())
        def intercept(route):
            name = route.request.post_data_json.get('action')
            if name == 'engine_enroll_reconnect':
                calls.append(name)
                route.fulfill(json={'ok': True, 'data': {
                    'url': 'about:blank', 'verification': 'TEST1234', 'expires_at': 9999999999}})
            elif name == 'engine_enroll_poll':
                calls.append(name)
                route.fulfill(json={'ok': True, 'data': {'state': 'pending'}})
            else:
                route.continue_()
        page.route('**/desktop/action', intercept)
        try:
            page.goto(desktop['url'])
            page.wait_for_function('!!window.okestreSettings')
            page.evaluate("window.okestreSettings.openSection('desktop-connections')")
            expect(page.locator('#oc-status')).to_have_text('Conectado', timeout=20000)
            with page.expect_popup() as popup:
                page.get_by_role('button', name='Reconectar minha conta', exact=True).click()
            popup.value.close()
            expect(page.locator('#oc-enroll-pending')).to_be_visible()
            expect(page.locator('#oc-enroll-verification')).to_have_text('TEST1234')
            import time
            deadline = time.monotonic() + 5
            while 'engine_enroll_poll' not in calls and time.monotonic() < deadline:
                page.wait_for_timeout(100)
            assert 'engine_enroll_poll' in calls
        finally:
            browser.close()
