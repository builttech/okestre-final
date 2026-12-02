import asyncio,json
import pytest
from playwright.sync_api import sync_playwright,expect
from gitide_server import native_documents as native
from test_desktop import desktop


def test_document_ack_scope_and_destination():
    async def run():
        queue=asyncio.Queue()
        session=native.LiveSession(1,2,queue,native.DocumentContext(kind='charter',title='TAP',markdown='# Modelo'))
        assert 'error' in await session.apply({'kind':'another','markdown':'# X'})
        pending=asyncio.create_task(session.apply({'kind':'charter','markdown':'# TAP'}))
        action=json.loads((await queue.get())[6:])
        assert action['type']=='document_action'
        ack=native.Acknowledgment(ok=True,message='Salvo')
        assert not native.acknowledge(action['id'],1,3,ack)
        assert native.acknowledge(action['id'],1,2,ack)
        assert (await pending)['ok']
    asyncio.run(run())


@pytest.mark.parametrize('desktop',['mock-document'],indirect=True)
def test_ai_writes_document_in_editor_and_preserves_concurrent_edits(desktop):
    with sync_playwright() as p:
        browser=p.chromium.launch(channel='msedge',headless=True)
        page=browser.new_page(viewport={'width':1600,'height':1000})
        try:
            page.goto(desktop['url'])
            page.wait_for_function("typeof state!=='undefined' && state.projects.length>0 && !!window.okestreDocuments?.aiSnapshot")
            page.evaluate('id=>selectProject(id)',page.evaluate('state.projects[0].id'))
            page.evaluate("switchTab('tab-documents')")
            expect(page.locator('#ok-doc-editor')).to_be_visible()
            page.locator('#btn-page-assistant').click()
            frame=page.frame_locator('#page-assistant iframe[data-native-context="tab-documents"]:not([hidden])')
            composer=frame.locator('[data-testid="agent-composer"] textarea')
            expect(composer).to_be_visible(timeout=60000)
            composer.fill('Escreva a TAP do projeto Prolance no documento aberto.');composer.press('Enter')
            expect(page.locator('#ok-doc-editor')).to_contain_text('TAP Prolance',timeout=30000)
            expect(frame.get_by_text('Documento aplicado e salvo.',exact=True)).to_be_visible(timeout=30000)
            expect(page.locator('#ok-doc-status')).to_contain_text('salvo no projeto')
            result=page.evaluate('''async()=>{
                const initial=await window.okestreDocuments.aiSnapshot();
                const doc=await fetch('/api/projects/'+initial.project+'/documents/editor/'+initial.context.kind,{headers:getHeaders()}).then(r=>r.json());
                window.okestreDocuments.editor.commands.insertContent('Edição manual preservada');
                let rejected=false;
                try{await window.okestreDocuments.aiApply({kind:initial.context.kind,markdown:'# Sobrescrever'},initial)}catch{rejected=true}
                return {saved:JSON.stringify(doc).includes('TAP Prolance'),rejected,manual:window.okestreDocuments.editor.getText().includes('Edição manual preservada')};
            }''')
            assert result=={'saved':True,'rejected':True,'manual':True}
        finally:browser.close()
