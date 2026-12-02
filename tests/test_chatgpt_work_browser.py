"""Reuse AgentChat's provider selector and verify the full browser-side turn."""
from playwright.sync_api import sync_playwright, expect
from test_desktop import desktop


def test_chatgpt_work_in_existing_agent_chat(desktop):
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="msedge", headless=True)
        page = browser.new_page(viewport={"width":1440,"height":950})
        calls=[]
        subscribed=False
        def bridge(route):
            body=route.request.post_data_json
            calls.append(body)
            if body["action"]=="status":
                result={"project_id":71,"project_name":"Demo remote","subscribed":subscribed,"online":True}
            else:
                result={"id":body["id"],"project_id":71,"status":"delivered" if body["action"]=="submit" else "completed",
                        "result":None if body["action"]=="submit" else "Alteração concluída pelo Work.","delivery_error":None}
            route.fulfill(status=200,json=result)
        page.route("**/desktop/chatgpt-work",bridge)
        try:
            page.goto(desktop["url"])
            page.wait_for_function("typeof state !== 'undefined' && state.projects.length > 0 && window.okestreNativeAI")
            project=page.evaluate("state.projects[0].id")
            page.evaluate("id=>selectProject(id)",project)
            page.evaluate("switchTab('tab-agent')")
            frame=page.frame_locator("#tab-agent iframe:not([hidden])")
            provider=frame.get_by_label("Provedor de IA")
            expect(provider).to_be_visible(timeout=60000)
            expect(provider.locator("option")).to_have_count(3)
            provider.select_option("chatgpt-work")
            composer=frame.locator('[data-testid="agent-composer"] textarea')
            composer.fill("Teste de conexão")
            composer.press("Enter")
            expect(frame.get_by_text("Sem inscrição ativa do ChatGPT Work",exact=False)).to_be_visible(timeout=20000)
            assert [call["action"] for call in calls]==["status"]
            subscribed=True
            composer.fill("Atualize o README")
            composer.press("Enter")
            expect(frame.get_by_text("Alteração concluída pelo Work.",exact=True)).to_be_visible(timeout=30000)
            assert [call["action"] for call in calls]==["status","status","submit","get"]
            assert calls[2]["project_id"]==project
            assert calls[2]["id"]==calls[3]["id"]
            assert "Atualize o README" in calls[2]["prompt"]
            assert len(page.context.pages)==1
            assert page.url.startswith(desktop["origin"])
            provider.select_option("codex-cli")
            expect(provider).to_have_value("codex-cli")
            page.evaluate("switchTab('tab-files')")
            page.locator("#btn-page-assistant").click()
            context=page.frame_locator('#page-assistant iframe[data-native-context="tab-files"]:not([hidden])')
            expect(context.get_by_label("Provedor de IA").locator("option")).to_have_count(2,timeout=30000)
        finally:
            browser.close()
