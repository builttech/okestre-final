import asyncio,json
import pytest
from playwright.sync_api import sync_playwright,expect
from gitide_server import frontend_agent as ui
from test_desktop import desktop

def test_broker_isolation_validation_and_cancel(tmp_path):
    (tmp_path/"sample.txt").write_text("old")
    (tmp_path/".env").write_text("protected")
    async def run():
        q=asyncio.Queue()
        s=ui.Session(1,2,str(tmp_path),q,"tab-files",("known_secret",))
        for name,args in [("write_file",{}),("ui_navigate",{"page":"tab-flowcharts"}),("ui_open_file",{"filepath":"../sample.txt"}),("ui_open_file",{"filepath":".env"}),("ui_code_replace",{"filepath":"sample.txt","content":"known_secret"})]:
            assert "error" in await s.apply(name,args)
        task=asyncio.create_task(s.apply("ui_state",{}))
        event=json.loads((await q.get())[6:])
        assert event["type"]=="ui_action" and event["tool"]=="ui_state"
        ack=ui.Ack(ok=True,message="ok",state={"page":"tab-files","filepath":"sample.txt","content":"old"})
        assert not ui.acknowledge(event["id"],3,2,ack)
        assert not ui.acknowledge(event["id"],1,3,ack)
        assert ui.acknowledge(event["id"],1,2,ack)
        assert (await task)["state"]["content"]=="old"
        assert not ui.acknowledge(event["id"],1,2,ack)
        task=asyncio.create_task(s.apply("ui_state",{}))
        await q.get();task.cancel()
        with pytest.raises(asyncio.CancelledError):await task
        assert not ui.pending
    asyncio.run(run())

@pytest.mark.parametrize("desktop",["mock-frontend"],indirect=True)
def test_visual_runtime_real_editors(desktop):
    with sync_playwright() as p:
        browser=p.chromium.launch(channel="msedge",headless=True)
        page=browser.new_page(viewport={"width":1600,"height":1000})
        try:
            page.goto(desktop["url"])
            page.wait_for_function("typeof state!=='undefined' && state.projects.length>0 && !!window.okestreFrontendAgent")
            pid=page.evaluate("state.projects[0].id")
            page.evaluate("id=>selectProject(id)",pid)
            page.evaluate("switchTab('tab-agent')")
            frame=page.frame_locator('#tab-agent iframe:not([hidden])')
            composer=frame.locator('[data-testid="agent-composer"] textarea')
            expect(composer).to_be_visible(timeout=60000)
            trigger=frame.get_by_role("button",name="Configurar agente da conversa")
            trigger.click()
            frame.get_by_label("Ambiente de execução").select_option("frontend")
            expect(trigger).to_contain_text("Frontend")
            frame.get_by_role("button",name="Fechar configuração de agentes").click()
            direct=[]
            page.on("dialog",lambda dialog:dialog.accept())
            page.on("request",lambda req:direct.append(req.url) if req.method=="POST" and req.url.endswith("/agent/run") else None)
            composer.fill("Crie um fluxograma visual")
            composer.press("Enter")
            expect(page.locator(".fc-studio-editor")).to_be_visible(timeout=30000)
            expect(page.locator(".fc-studio-editor .fc-statusbar")).to_contain_text("Fluxograma aplicado pela IA")
            expect(page.locator(".fc-studio-editor .react-flow__node")).to_have_count(2)
            expect(page.locator(".ok-frontend-run")).to_have_count(0,timeout=30000)
            assert not (desktop["project"]/".documents/fluxogramas/Fluxo visual.mmd").exists()
            page.evaluate("switchTab('tab-agent')")
            expect(frame.get_by_text("Execução visual encerrada.",exact=True)).to_be_visible(timeout=20000)
            page.evaluate("switchTab('tab-files')")
            page.locator("#btn-page-assistant").click()
            context=page.frame_locator('#page-assistant iframe[data-native-context="tab-files"]:not([hidden])')
            context.get_by_role("button",name="Configurar agente da conversa").click()
            context.get_by_label("Ambiente de execução").select_option("frontend")
            expect(context.get_by_role("button",name="Configurar agente da conversa")).to_contain_text("Frontend")
            context.get_by_role("button",name="Fechar configuração de agentes").click()
            field=context.locator('[data-testid="agent-composer"] textarea')
            field.fill("Edite o arquivo");field.press("Enter")
            expect(page.locator("#workspace-editor-status")).to_contain_text("Alterações não salvas",timeout=30000)
            assert page.evaluate("window.okestreCodeEditor.value()")=="Alterado pelo Monaco"
            assert (desktop["project"]/"sample.txt").read_text()=="Desktop file"
            expect(context.get_by_text("Execução visual encerrada.",exact=True)).to_be_visible(timeout=30000)
            assert not direct
            page.evaluate("window.okestreCodeEditor.editor.trigger('test','undo',null)")
            assert page.evaluate("window.okestreCodeEditor.value()")=="Desktop file"
            # Automatic routing chooses frontend once, and document save uses explicit approval.
            page.evaluate("switchTab('tab-documents')")
            expect(page.locator("#ok-doc-editor")).to_be_visible(timeout=30000)
            panel=page.locator("#page-assistant")
            if not panel.is_visible():page.locator("#btn-page-assistant").click()
            docs=page.frame_locator('#page-assistant iframe[data-native-context="tab-documents"]:not([hidden])')
            docs.get_by_role("button",name="Configurar agente da conversa").click()
            docs.get_by_label("Ambiente de execução").select_option("auto")
            expect(docs.get_by_role("button",name="Configurar agente da conversa")).to_contain_text("Auto")
            docs.get_by_role("button",name="Fechar configuração de agentes").click()
            field=docs.locator('[data-testid="agent-composer"] textarea')
            field.fill("Edite o documento aberto");field.press("Enter")
            expect(page.locator("#ok-doc-editor")).to_contain_text("TAP Visual",timeout=30000)
            expect(page.locator("#ok-doc-status")).to_contain_text("salvo no projeto")
            expect(docs.get_by_text("Execução visual encerrada.",exact=True)).to_be_visible(timeout=30000)
            assert not direct
        finally:browser.close()


@pytest.mark.parametrize("desktop",["mock-frontend"],indirect=True)
def test_visual_workflow_agent_studio_and_builder_panel(desktop):
    from test_agent_studio import definition
    with sync_playwright() as p:
        browser=p.chromium.launch(channel="msedge",headless=True)
        page=browser.new_page(viewport={"width":1600,"height":1000})
        try:
            page.goto(desktop["url"])
            page.wait_for_function("typeof state!=='undefined' && state.projects.length>0 && !!window.okestreFrontendAgent")
            pid=page.evaluate("state.projects[0].id")
            page.evaluate("id=>selectProject(id)",pid)
            headers=page.evaluate("getHeaders()")
            base=desktop["origin"]+f"/api/projects/{pid}"
            saved=page.request.post(base+"/agent-studio",headers=headers,data={"name":"Agente visual","definition":definition()})
            assert saved.ok,saved.text()
            row=saved.json()
            page.on("dialog",lambda d:d.accept())
            page.evaluate("switchTab('tab-agent')")
            frame=page.frame_locator('#tab-agent iframe:not([hidden])')
            trigger=frame.get_by_role("button",name="Configurar agente da conversa")
            trigger.click()
            frame.get_by_label("Ambiente de execução").select_option("frontend")
            expect(trigger).to_contain_text("Frontend")
            frame.get_by_role("button",name="Fechar configuração de agentes").click()
            composer=frame.locator('[data-testid="agent-composer"] textarea')
            composer.fill("Edite o workflow visual");composer.press("Enter")
            expect(page.locator("#project-flow-app .react-flow__node").get_by_text("Revisão visual",exact=True)).to_be_visible(timeout=30000)
            expect(page.locator("#project-flow-app .fc-statusbar")).to_contain_text("Workflow editado pela IA")
            expect(page.locator("#pf-fc-name")).to_have_value("Processo visual",timeout=30000)
            expect(page.locator(".ok-frontend-run")).to_have_count(0,timeout=30000)
            assert not (desktop["project"]/".documents/flow/flow.mmd").exists()
            page.locator('[data-tab="tab-agent-studio"]').click()
            expect(page.locator("#agent-studio-app").get_by_text("Agente visual",exact=True)).to_be_visible(timeout=20000)
            page.evaluate("switchTab('tab-agent')")
            composer.fill("Edite a definição visual "+row["agent_id"]+":"+str(row["revision"]));composer.press("Enter")
            expect(page.locator("#agent-studio-app .as-block").get_by_text("Revisar evidências no editor.",exact=True)).to_be_visible(timeout=30000)
            expect(page.locator("#agent-studio-app .fc-statusbar")).to_contain_text("Definição editada pela IA")
            expect(page.locator(".ok-frontend-run")).to_have_count(0,timeout=30000)
            persisted=page.request.get(base+"/agent-studio/"+row["agent_id"],headers=headers).json()
            assert persisted["revision"]==row["revision"] and persisted["definition"]==row["definition"]
            page.evaluate("switchTab('tab-agent')")
            composer.fill("Abra o painel visual de componentes");composer.press("Enter")
            expect(page.locator('[data-builder-panel="library"]')).to_have_attribute("aria-pressed","true",timeout=30000)
            expect(page.locator(".ok-frontend-run")).to_have_count(0,timeout=30000)
        finally:browser.close()


@pytest.mark.parametrize("desktop",["mock-frontend"],indirect=True)
def test_visual_er_editor_draft(desktop):
    with sync_playwright() as p:
        browser=p.chromium.launch(channel="msedge",headless=True)
        page=browser.new_page(viewport={"width":1600,"height":1000})
        try:
            page.goto(desktop["url"])
            page.wait_for_function("typeof state!=='undefined' && state.projects.length>0 && !!window.okestreFrontendAgent")
            page.evaluate("id=>selectProject(id)",page.evaluate("state.projects[0].id"))
            page.on("dialog",lambda d:d.accept())
            page.evaluate("switchTab('tab-agent')")
            frame=page.frame_locator('#tab-agent iframe:not([hidden])')
            trigger=frame.get_by_role("button",name="Configurar agente da conversa")
            trigger.click()
            frame.get_by_label("Ambiente de execução").select_option("frontend")
            expect(trigger).to_contain_text("Frontend")
            frame.get_by_role("button",name="Fechar configuração de agentes").click()
            composer=frame.locator('[data-testid="agent-composer"] textarea')
            composer.fill("Crie um diagrama ER visual");composer.press("Enter")
            er=page.frame_locator('.diagram-visual-surface iframe')
            expect(er.locator('#title')).to_have_value('Modelo ER visual',timeout=30000)
            expect(er.locator('#counts')).to_contain_text('2 entidades · 1 relações')
            expect(er.locator('#preview svg')).to_be_visible(timeout=30000)
            expect(er.locator('#message')).to_contain_text('Diagrama aplicado pela IA')
            expect(page.locator(".ok-frontend-run")).to_have_count(0,timeout=30000)
            assert not (desktop["project"]/".documents/diagramas/Modelo-ER-visual.mmd").exists()
            page.get_by_role("button",name="← Diagramas do projeto").click()
            page.get_by_role("button",name="Continuar editor ER").click()
            expect(er.locator('#title')).to_have_value('Modelo ER visual')
            # A concurrent edit invalidates a previously captured state.
            old=page.evaluate("window.okestreDiagramUI.snapshot()")
            er.locator('#title').fill('Título manual')
            result=page.evaluate("""async s=>{try{await window.okestreDiagramUI.applyVisual({title:'Não alterar',source:'erDiagram\\n A {}'},s);return false;}catch{return true;}}""",old)
            assert result
            expect(er.locator('#title')).to_have_value('Título manual')
        finally:browser.close()


def test_visual_agent_permissions_and_form_validation(tmp_path):
    import math
    s=ui.Session(1,1,str(tmp_path),asyncio.Queue(),"tab-discovery")
    s.validate("ui_form_fill",{"field":"discovery_url","value":"https://example.org/document"})
    for args in [{"field":"workflow_name","value":"X"},{"field":"password","value":"X"},{"field":"discovery_url","value":"https://user:pass@example.org/"},{"field":"discovery_url","value":"file:///secret"},{"field":"discovery_url","value":"https://example.org/?token=x"}]:
        with pytest.raises(ValueError):s.validate("ui_form_fill",args)
    s=ui.Session(1,1,str(tmp_path),asyncio.Queue(),"tab-builder-visual")
    for value in [-1,1000,math.nan,True]:
        with pytest.raises(ValueError):s.validate("ui_builder_padding",{"field":"Padding Horizontal","value":value})

@pytest.mark.parametrize("desktop",["mock-frontend"],indirect=True)
def test_visual_team_form_and_builder_padding(desktop):
    from test_agent_studio import definition
    with sync_playwright() as p:
        browser=p.chromium.launch(channel="msedge",headless=True)
        page=browser.new_page(viewport={"width":1600,"height":1000})
        try:
            page.goto(desktop["url"])
            page.wait_for_function("typeof state!=='undefined' && state.projects.length>0 && !!window.okestreFrontendAgent")
            pid=page.evaluate("state.projects[0].id")
            page.evaluate("id=>selectProject(id)",pid)
            headers=page.evaluate("getHeaders()")
            base=desktop["origin"]+f"/api/projects/{pid}"
            refs=[]
            for name,tools in [('Editor visual','read_file,write_file'),('Revisor visual','read_file')]:
                res=page.request.post(base+"/agent-studio",headers=headers,data={"name":name,"definition":definition(tools=tools)})
                assert res.ok,res.text()
                row=res.json();refs.append(row["agent_id"]+":"+str(row["revision"]))
            page.on("dialog",lambda d:d.accept())
            page.evaluate("switchTab('tab-agent')")
            frame=page.frame_locator('#tab-agent iframe:not([hidden])')
            trigger=frame.get_by_role("button",name="Configurar agente da conversa")
            trigger.click()
            frame.get_by_label("Ambiente de execução").select_option("frontend")
            expect(trigger).to_contain_text("Frontend")
            frame.get_by_role("button",name="Fechar configuração de agentes").click()
            composer=frame.locator('[data-testid="agent-composer"] textarea')
            calls=[]
            page.on("request",lambda req:calls.append(req.url) if req.method=="POST" else None)
            composer.fill("@"+refs[0]+" @"+refs[1]+" Preencha o formulário visual");composer.press("Enter")
            expect(page.locator('#discovery-url-input')).to_have_value('https://example.org/document',timeout=30000)
            expect(page.locator(".ok-frontend-run")).to_have_count(0,timeout=30000)
            assert not any('/agent/run' in url or '/discovery/url' in url for url in calls)
            page.evaluate("switchTab('tab-agent')")
            expect(frame.get_by_text("Agente 1 — Editor visual",exact=True)).to_be_visible(timeout=20000)
            expect(frame.get_by_text("Agente 2 — Revisor visual",exact=True)).to_be_visible()
            page.evaluate("switchTab('tab-builder-visual')")
            builder=page.frame_locator('#builder-frame-container iframe:not([hidden])')
            expect(builder.locator('[data-canvas-viewport]').first).to_be_visible(timeout=60000)
            page.locator('[data-builder-panel="layers"]').click()
            layer=builder.locator('[data-layer-id]').filter(has=builder.get_by_text('Desktop',exact=True)).first
            expect(layer).to_be_visible(timeout=15000)
            layer_id=layer.get_attribute('data-layer-id')
            control=builder.locator('[data-okestre-spacing="padding"]').first
            padding=control.get_by_role('textbox',name='Padding Horizontal',exact=True)
            page.evaluate("switchTab('tab-agent')")
            acks=[]
            page.on("request",lambda req:acks.append(req.post_data_json) if req.method=="POST" and '/agent/frontend/' in req.url and req.url.endswith('/ack') else None)
            composer.fill("Ajuste o padding visual "+layer_id);composer.press("Enter")
            expect(page.locator(".ok-frontend-run")).to_be_visible(timeout=15000)
            expect(page.locator(".ok-frontend-run")).to_have_count(0,timeout=30000)
            assert len(acks)==7 and all(a["ok"] for a in acks),json.dumps([(i,a["message"],a.get("state",{}).get("editor",{}).get("can_add_layout")) for i,a in enumerate(acks) if not a["ok"] or i in (3,5)],ensure_ascii=False)
            expect(padding).to_have_value('32',timeout=10000)
        finally:browser.close()
