import json
import pytest
from playwright.sync_api import sync_playwright,expect
from test_desktop import desktop
from test_agent_studio import definition
from test_agent_studio_extensions import extend,ref

@pytest.mark.parametrize("desktop",["mock-agent"],indirect=True)
def test_versioned_agent_in_native_and_contextual_chats(desktop):
    with sync_playwright() as p:
        browser=p.chromium.launch(channel="msedge",headless=True)
        page=browser.new_page(viewport={"width":1600,"height":1000})
        try:
            page.goto(desktop["url"])
            page.wait_for_function("typeof state!=='undefined' && state.projects.length>0 && !!window.okestreNativeAI")
            pid=page.evaluate("state.projects[0].id")
            page.evaluate("id=>selectProject(id)",pid)
            base=desktop["origin"]+f"/api/projects/{pid}"
            headers=page.evaluate("getHeaders()")
            response=page.request.post(base+"/agent-studio",headers=headers,data={"name":"Analista chat","definition":extend(definition(),memory={"mode":"persistent"})})
            assert response.ok,response.text()
            a=response.json()
            page.evaluate("switchTab('tab-agent')")
            frame=page.frame_locator('#tab-agent iframe:not([hidden])')
            composer=frame.locator('[data-testid="agent-composer"] textarea')
            expect(composer).to_be_visible(timeout=60000)
            sidebar=page.locator('.native-chat-navigation')
            expect(sidebar).not_to_contain_text("Configurar ChatGPT Work")
            expect(sidebar).not_to_contain_text("Conectar Codex")
            expect(sidebar).not_to_contain_text("Projeto ativo")
            expect(sidebar).not_to_contain_text("Agente da conversa")
            assert sidebar.locator("button:not(.native-new-chat):not(.native-chat-item)").count()==0
            trigger=frame.get_by_role("button",name="Configurar agente da conversa")
            expect(frame.locator('[data-testid="agent-composer"] [data-okestre-agent-toolbar]')).to_be_visible()
            trigger.click()
            picker=frame.get_by_role("dialog",name="Configuração de agentes").get_by_label("Agente da conversa")
            expect(picker.locator('option',has_text="Analista chat · v1")).to_have_count(1)
            picker.select_option(ref(a))
            expect(trigger).to_contain_text("Analista chat")
            expect(frame.get_by_label("Permitir escrita com aprovação por arquivo")).to_be_visible()
            frame.get_by_role("button",name="Fechar configuração de agentes").click()
            composer.fill("Analise relatório mensal")
            with page.expect_request(lambda r:r.method=="POST" and r.url.endswith("/agent/run")) as req:
                composer.press("Enter")
            assert req.value.post_data_json["agent_ref"]==ref(a)
            expect(frame.get_by_text("Sem contexto automático",exact=True)).to_be_visible(timeout=20000)
            memory_url=base+"/agent-memory/"+a["agent_id"]
            rows=page.request.get(memory_url,headers=headers).json()["episodes"]
            assert len(rows)==1 and rows[0]["source"]=="chat" and rows[0]["outcome"]=="unverified"
            page.evaluate("switchTab('tab-git')")
            page.locator("#btn-page-assistant").click()
            panel=page.locator("#page-assistant")
            frame=page.frame_locator('#page-assistant iframe[data-native-context="tab-git"]:not([hidden])')
            composer=frame.locator('[data-testid="agent-composer"] textarea')
            expect(composer).to_be_visible(timeout=60000)
            contextual_trigger=frame.get_by_role("button",name="Configurar agente da conversa")
            expect(contextual_trigger).to_be_visible()
            assert contextual_trigger.evaluate("""el=>{const r=el.getBoundingClientRect(),send=el.closest('[data-testid="agent-composer"]').querySelector('[data-testid="agent-send"]').getBoundingClientRect();return r.width>=36&&r.right<=send.left+1}""")
            contextual_trigger.click()
            dialog=frame.get_by_role("dialog",name="Configuração de agentes")
            expect(dialog).to_be_visible()
            assert dialog.evaluate("el=>{const r=el.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1&&r.top>=0&&r.bottom<=innerHeight+1}")
            picker=dialog.get_by_label("Agente da conversa")
            expect(picker.locator('option',has_text="Analista chat · v1")).to_have_count(1,timeout=20000)
            picker.select_option(ref(a))
            expect(frame.get_by_role("button",name="Configurar agente da conversa")).to_contain_text("Analista chat")
            assert frame.get_by_label("Permitir escrita com aprovação por arquivo").count()==0
            frame.get_by_role("button",name="Fechar configuração de agentes").click()
            composer.fill("Analise o Git")
            with page.expect_request(lambda r:r.method=="POST" and r.url.endswith("/agent/contextual/run")) as req:
                composer.press("Enter")
            assert req.value.post_data_json["agent_ref"]==ref(a)
            expect(frame.get_by_text("Sem contexto automático",exact=True)).to_be_visible(timeout=20000)
            assert len(page.request.get(memory_url,headers=headers).json()["episodes"])==1
            response=page.request.post(base+"/agent/run",headers=headers,data={"prompt":"/agente "+ref(a)+" nova consulta"})
            assert response.ok,response.text()
            events=[json.loads(line[5:]) for line in response.text().splitlines() if line.startswith("data:")]
            assert events[0]["type"]=="agent_selected" and events[-1]["type"]=="final"
            response=page.request.post(base+"/agent/run",headers=headers,data={"prompt":"consulta","agent_ref":"a"*32+":1"})
            assert response.status==404
            # Same chat shell: create a second agent and invoke a team.
            other=page.request.post(base+"/agent-studio",headers=headers,data={"name":"Supervisor chat","definition":definition()})
            assert other.ok,other.text()
            b=other.json()
            page.evaluate("switchTab('tab-agent')")
            frame=page.frame_locator('#tab-agent iframe:not([hidden])')
            composer=frame.locator('[data-testid="agent-composer"] textarea')
            trigger=frame.get_by_role("button",name="Configurar agente da conversa")
            trigger.click()
            picker=frame.get_by_role("dialog",name="Configuração de agentes")
            expect(picker.get_by_label("Agente da conversa").locator('option',has_text="Supervisor chat · v1")).to_have_count(1,timeout=15000)
            picker.get_by_label("Agente da conversa").select_option("")
            picker.get_by_text("Equipe de agentes",exact=True).click()
            picker.get_by_label("Buscar agente para equipe").fill("@Analista")
            picker.get_by_role("button",name="@Analista chat · v1",exact=True).click()
            picker.get_by_label("Buscar agente para equipe").fill("@Supervisor")
            picker.get_by_role("button",name="@Supervisor chat · v1",exact=True).click()
            picker.get_by_label("Modo da equipe").select_option("supervisor")
            expect(trigger).to_contain_text("Equipe · 2")
            frame.get_by_role("button",name="Fechar configuração de agentes").click()
            composer.fill("Consolide o relatório")
            with page.expect_request(lambda r:r.method=="POST" and r.url.endswith("/agent/run")) as req:
                composer.press("Enter")
            payload=req.value.post_data_json
            assert payload["agent_refs"]==[ref(a),ref(b)] and payload["team_mode"]=="supervisor"
            expect(frame.get_by_text("Supervisor — Supervisor chat",exact=True)).to_be_visible(timeout=20000)
            response=page.request.post(base+"/agent/run",headers=headers,data={"prompt":'@"Analista chat" @"Supervisor chat" Compare os resultados',"team_mode":"parallel"})
            assert response.ok,response.text()
            events=[json.loads(line[5:]) for line in response.text().splitlines() if line.startswith("data:")]
            assert events[0]["type"]=="agent_team" and events[-1]["type"]=="final"
            # Native textarea autocomplete inserts a pinned reference.
            trigger.click()
            picker.get_by_label("Agente da conversa").select_option(ref(a))
            expect(trigger).to_contain_text("Analista chat")
            picker.get_by_label("Agente da conversa").select_option("")
            expect(trigger).to_contain_text("Assistente padrão")
            frame.get_by_role("button",name="Fechar configuração de agentes").click()
            composer.fill("@Analista")
            options=frame.get_by_role("listbox",name="Sugestões de agentes")
            expect(options.get_by_role("option",name="Analista chat · v1")).to_be_visible()
            composer.press("Enter")
            expect(composer).to_have_value("@"+ref(a)+" ")
            composer.fill("")
            # Automatic plan is previewed and confirmed in the native chat.
            page.on("dialog",lambda d:d.accept())
            trigger.click()
            picker.get_by_label("Planejamento automático").check()
            expect(trigger).to_contain_text("Planejamento automático")
            frame.get_by_role("button",name="Fechar configuração de agentes").click()
            composer.fill("Analista chat: revise o relatório")
            with page.expect_request(lambda r:r.method=="POST" and r.url.endswith("/agent/run")) as req:
                composer.press("Enter")
            plan=req.value.post_data_json["confirmed_agent_plan"]
            assert plan["nodes"][0]["agent_ref"]==ref(a)
            expect(frame.get_by_text("Supervisor — Supervisor chat",exact=True).last).to_be_visible(timeout=20000)
            assert page.request.post(base+"/agent/run",headers=headers,data={"prompt":"Outro objetivo","confirmed_agent_plan":plan}).status==422
            # Write access requires a selected single agent and is never available in page chat.
            assert page.request.post(base+"/agent/run",headers=headers,data={"prompt":"teste","agent_write":True}).status==422
            assert page.request.post(base+"/agent/contextual/run",headers=headers,data={"page":"tab-git","prompt":"teste","agent_ref":ref(a),"agent_write":True}).status==422
            page.evaluate("switchTab('tab-settings')")
            page.locator('[data-settings-tab-target="agent-config"]').click()
            expect(page.locator("#ok-ai-account")).to_be_visible()
            expect(page.locator("#ok-ai-work-settings").get_by_role("button",name="Configurar ChatGPT Work")).to_be_visible()
        finally:
            browser.close()
