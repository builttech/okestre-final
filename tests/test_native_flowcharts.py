"""Native flowchart action validation, acknowledgment and browser canvas."""
import asyncio
import json

import pytest
from playwright.sync_api import sync_playwright, expect

from gitide_server import native_flowcharts as native
from test_desktop import desktop


SOURCE = 'flowchart TB\n A(["Início"])\n B{"Aprovado?"}\n C(["Fim"])\n A --> B\n B -->|Sim| C\n B -->|Não| A'


def test_contract_and_scope():
    assert native.detail()["contract"]["tool"] == "flowchart_apply"
    args = {"operation": "create", "title": "Cadastro", "source": SOURCE}
    assert native.validate_action(args).title == "Cadastro"
    for change in ({"title": "../fora"}, {"operation": "delete"},
                   {"source": "```mermaid\n" + SOURCE}, {"source": SOURCE + "\nclick A https://example.com"},
                   {"source": SOURCE + "\n%%{init: {}}%%"}):
        with pytest.raises(ValueError):
            native.validate_action({**args, **change})


def test_live_session_ack_bound_to_project_and_user():
    async def scenario():
        queue = asyncio.Queue()
        context = native.CanvasContext(view="list", name="Novo", source="", dirty=False, complete=True)
        session = native.LiveSession(1, 14, queue, context)
        task = asyncio.create_task(session.apply({"operation": "create", "title": "Teste", "source": SOURCE}))
        action = json.loads((await queue.get())[6:])
        assert action["type"] == "flowchart_action"
        ack = native.Acknowledgment(ok=True, message="Canvas atualizado", nodes=3, edges=3)
        assert not native.acknowledge(action["id"], 2, 14, ack)
        assert not native.acknowledge(action["id"], 1, 13, ack)
        assert native.acknowledge(action["id"], 1, 14, ack)
        assert (await task)["ok"]
        assert not native.acknowledge(action["id"], 1, 14, ack)
        assert "error" in await session.apply({"operation": "create", "title": "Teste", "source": SOURCE})
        assert not native.pending
    asyncio.run(scenario())


@pytest.mark.parametrize("desktop", ["mock-flowchart"], indirect=True)
def test_native_ai_creates_live_graph_and_saves(desktop):
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="msedge", headless=True)
        page = browser.new_page(viewport={"width":1600,"height":950})
        try:
            page.goto(desktop["url"])
            page.wait_for_function("typeof state !== 'undefined' && state.projects.length > 0 && !!window.okestreFlowcharts?.snapshot")
            project = page.evaluate("state.projects[0].id")
            page.evaluate("id=>selectProject(id)", project)
            page.evaluate("switchTab('tab-flowcharts')")
            expect(page.locator(".fc-studio-list")).to_be_visible()
            page.locator("#btn-page-assistant").click()
            frame=page.frame_locator('#page-assistant iframe[data-native-context="tab-flowcharts"]:not([hidden])')
            composer=frame.locator('[data-testid="agent-composer"] textarea')
            expect(composer).to_be_visible(timeout=60000)
            composer.fill("Crie um fluxograma de teste com uma decisão.")
            composer.press("Enter")
            expect(page.locator(".fc-studio-editor")).to_be_visible(timeout=30000)
            expect(page.locator(".fc-diamond")).to_contain_text("Aprovado?")
            expect(page.locator(".fc-studio-editor .react-flow__node")).to_have_count(3)
            expect(page.locator(".fc-studio-editor .react-flow__edge")).to_have_count(3)
            expect(frame.get_by_text("Resultado da execução recebido.",exact=True)).to_be_visible(timeout=30000)
            expect(page.locator(".fc-studio-editor .fc-statusbar")).to_contain_text("Fluxograma aplicado pela IA")
            assert not (desktop["project"]/".documents/fluxogramas/Fluxo IA.mmd").exists()
            page.locator(".fc-studio-editor").get_by_role("button",name="Salvar no projeto",exact=True).click()
            expect(page.locator(".fc-studio-editor .fc-statusbar")).to_contain_text("Fluxograma salvo no projeto.")
            folder=desktop["project"]/".documents/fluxogramas"
            source=(folder/"Fluxo IA.mmd").read_text(encoding="utf-8")
            metadata=json.loads((folder/"Fluxo IA.editor.json").read_text(encoding="utf-8"))
            assert metadata["version"]==1 and metadata["source"]==source
            assert len(metadata["graph"]["nodes"])==3
            # An invalid or stale action must not modify the real canvas.
            result=page.evaluate("""async ()=>{const s=window.okestreFlowcharts.snapshot();try{
                await window.okestreFlowcharts.apply({operation:'replace',title:s.context.name,source:'invalido'},s);return false;
            }catch{return window.okestreFlowcharts.snapshot().revision===s.revision}}""")
            assert result
        finally:
            browser.close()
