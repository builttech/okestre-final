"""Reuse AgentChat's provider selector and verify the full browser-side turn."""
from playwright.sync_api import sync_playwright, expect
from test_desktop import desktop


def test_chatgpt_work_in_existing_agent_chat(desktop):
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="msedge", headless=True)
        page = browser.new_page(viewport={"width":1440,"height":950})
        calls=[]
        subscribed=False
        contextual_enabled=False
        def bridge(route):
            body=route.request.post_data_json
            calls.append(body)
            if body["action"]=="status":
                result={"project_id":71,"project_name":"Demo remote","subscribed":subscribed,"online":True,"contextual_version":1 if contextual_enabled else 0}
            else:
                result={"id":body["id"],"project_id":71,"status":"delivered" if body["action"]=="submit" else "completed",
                        "result":None if body["action"]=="submit" else "Alteração concluída pelo Work.\n\nproject_id e chatgpt_claim_request\n\n```python\nprint(1)\n```","delivery_error":None}
            if body["action"]=="get":
                result["progress"]=[{"sequence":1,"phase":"testing","outcome":"completed"}]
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
            expect(page.locator("[data-work-project]")).to_contain_text("Projeto ativo: Demo")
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
            expect(page.locator("[data-work-project]")).to_contain_text("Connect: Demo remote (#71) · Conectado")
            expect(frame.get_by_text("Entrega ao ChatGPT · Confirmado",exact=True)).to_be_visible()
            expect(frame.get_by_text("Aguardando execução no ChatGPT · Confirmado",exact=True)).to_be_visible()
            expect(frame.get_by_text("Resultado recebido · Confirmado",exact=True)).to_be_visible()
            expect(frame.get_by_text("Relato Work · Testes · conclusão",exact=True)).to_be_visible()
            expect(frame.get_by_text("Edited 1 layer",exact=False)).to_have_count(0)
            expect(frame.get_by_text("project_id e chatgpt_claim_request",exact=True)).to_be_visible()
            expect(frame.locator("pre code").filter(has_text="print(1)")).to_be_visible()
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
            contextual_provider=context.get_by_label("Provedor de IA")
            expect(contextual_provider.locator("option")).to_have_count(3,timeout=30000)
            contextual_provider.select_option("chatgpt-work")
            contextual_composer=context.locator('[data-testid="agent-composer"] textarea')
            contextual_composer.fill("Analise os arquivos")
            contextual_composer.press("Enter")
            expect(context.get_by_text("Atualize o Connect para habilitar a consulta contextual ChatGPT Work.",exact=False)).to_be_visible(timeout=20000)
            assert calls[-1]["action"]=="status"
            contextual_enabled=True
            contextual_composer.fill("Explique a estrutura")
            contextual_composer.press("Enter")
            expect(context.get_by_text("Alteração concluída pelo Work.",exact=True)).to_be_visible(timeout=30000)
            assert calls[-2]["context"]["page"]=="tab-files"
            assert calls[-2]["project_id"]==project
            assert calls[-2]["id"]==calls[-1]["id"]
        finally:
            browser.close()


def test_chatgpt_work_applies_canvas_and_preserves_save_boundary(desktop):
    from test_native_flowcharts import SOURCE
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="msedge", headless=True)
        page = browser.new_page(viewport={"width":1600,"height":950})
        calls=[]
        applied=False
        action={"id":"a"*32,"operation":"create","title":"Fluxo Work","source":SOURCE}
        def bridge(route):
            nonlocal applied
            body=route.request.post_data_json
            calls.append(body)
            verb=body["action"]
            if verb=="status":
                data={"project_id":71,"project_name":"Demo remote","subscribed":True,"online":True,
                      "contextual_version":1,"flowchart_version":1}
            else:
                data={"id":body["id"],"project_id":71,"status":"completed" if applied else "running",
                      "result":"Rascunho aplicado." if applied else None,
                      "canvas_status":{"state":"acknowledged" if applied else "pending"}}
                if verb=="take_canvas":
                    data["canvas_action"]=action
                if verb=="ack_canvas":
                    assert body["ack"]["ok"],body
                    assert body["ack"]["nodes"]==3 and body["ack"]["edges"]==3
                    applied=True
                    data["canvas_status"]={"state":"acknowledged","ack":body["ack"]}
            route.fulfill(status=200,json=data)
        page.route("**/desktop/chatgpt-work",bridge)
        try:
            page.goto(desktop["url"])
            page.wait_for_function("typeof state !== 'undefined' && state.projects.length > 0 && !!window.okestreFlowcharts?.snapshot")
            project=page.evaluate("state.projects[0].id")
            page.evaluate("id=>selectProject(id)",project)
            page.evaluate("switchTab('tab-flowcharts')")
            expect(page.locator(".fc-studio-list")).to_be_visible()
            page.locator("#btn-page-assistant").click()
            frame=page.frame_locator('#page-assistant iframe[data-native-context="tab-flowcharts"]:not([hidden])')
            provider=frame.get_by_label("Provedor de IA")
            expect(provider).to_be_visible(timeout=60000)
            provider.select_option("chatgpt-work")
            composer=frame.locator('[data-testid="agent-composer"] textarea')
            composer.fill("Crie um fluxograma com decisão.")
            composer.press("Enter")
            expect(page.locator(".fc-studio-editor .react-flow__node")).to_have_count(3,timeout=30000)
            expect(page.locator(".fc-studio-editor .react-flow__edge")).to_have_count(3)
            expect(frame.get_by_text("Aplicação no canvas · Confirmado",exact=True)).to_be_visible(timeout=30000)
            expect(frame.get_by_text("Rascunho aplicado.",exact=True)).to_be_visible(timeout=30000)
            assert [c["action"] for c in calls]==["status","submit","take_canvas","ack_canvas","get"]
            assert calls[1]["context"]["delivery_key"]==calls[2]["delivery_key"]==calls[3]["delivery_key"]
            path=desktop["project"]/".documents/fluxogramas/Fluxo Work.mmd"
            assert not path.exists()
            page.locator(".fc-studio-editor").get_by_role("button",name="Salvar no projeto",exact=True).click()
            expect(page.locator(".fc-studio-editor .fc-statusbar")).to_contain_text("Fluxograma salvo no projeto.")
            assert path.exists()
        finally:
            browser.close()


def test_chatgpt_work_authorizes_only_once_and_reuses_binding(desktop):
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="msedge", headless=True)
        page = browser.new_page(viewport={"width":1440,"height":950})
        calls=[]
        authorized=False
        announced=False
        def bridge(route):
            nonlocal authorized, announced
            body=route.request.post_data_json
            calls.append(body["action"])
            if body["action"]=="authorize":
                assert not authorized
                authorized=True
                return route.fulfill(status=200,json={"authorized":True,"existing":False})
            if body["action"]=="status":
                if not authorized:
                    return route.fulfill(status=422,json={"code":"project_not_shared","detail":"Não autorizado","local_project_name":"Demo"})
                if not announced:
                    announced=True
                    return route.fulfill(status=422,json={"code":"root_pending","detail":"Sincronizando","local_project_name":"Demo"})
                return route.fulfill(status=200,json={"project_id":71,"project_name":"Demo remote","subscribed":True,"online":True})
            return route.fulfill(status=200,json={"id":body["id"],"project_id":71,"status":"completed","result":"Recebido pelo Work."})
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
            provider.select_option("chatgpt-work")
            composer=frame.locator('[data-testid="agent-composer"] textarea')
            composer.fill("Primeira solicitação")
            composer.press("Enter")
            expect(frame.get_by_text("Recebido pelo Work.",exact=True)).to_have_count(1,timeout=30000)
            expect(page.locator("[data-work-project]")).to_contain_text("Conectado")
            composer.fill("Segunda solicitação")
            composer.press("Enter")
            expect(frame.get_by_text("Recebido pelo Work.",exact=True)).to_have_count(2,timeout=30000)
            assert calls==["status","authorize","status","status","submit","status","submit"]
            assert len(page.context.pages)==1
        finally:
            browser.close()
