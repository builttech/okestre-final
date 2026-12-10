from pathlib import Path
import json
from playwright.sync_api import sync_playwright,expect
from test_desktop import desktop
import pytest

@pytest.mark.parametrize('desktop',['mock-agent'],indirect=True)
def test_agentflow_editor_roundtrip_and_run_panel(desktop):
    with sync_playwright() as p:
        browser=p.chromium.launch(channel='msedge',headless=True)
        page=browser.new_page(viewport={'width':1600,'height':1000});errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        try:
            page.goto(desktop['url'])
            page.wait_for_function("typeof state!=='undefined' && state.projects.length>0")
            page.evaluate("()=>{selectProject(state.projects[0].id);switchTab('tab-project-flow')}")
            root=page.locator('#project-flow-app')
            expect(root.locator('.af-node')).to_have_count(4)
            expect(root.locator('.fc-palette button')).to_have_count(3)
            expect(root.locator('.fc-inspector')).to_have_count(0)
            root.get_by_role('button',name='Mais nós',exact=True).click()
            expect(root.locator('.fc-palette button')).to_have_count(8)
            root.get_by_role('button',name='Menos nós',exact=True).click()
            expect(root.locator('.fc-palette button')).to_have_count(3)
            assert root.locator('.fc-main').bounding_box()['width'] > root.bounding_box()['width'] * .95

            root.get_by_role('button',name='Mais ações').click() if not root.get_by_role('button',name='Código',exact=True).is_visible() else None
            root.get_by_role('button',name='Código',exact=True).click()
            code=root.get_by_role('textbox',name='AgentFlow JSON',exact=True)
            parsed=json.loads(code.input_value());assert parsed['format']=='okestre-agentflow'
            parsed['graph']['nodes'][1]['data']['label']='Análise AgentFlow'
            code.fill(json.dumps(parsed))
            root.get_by_role('button',name='Aplicar ao canvas',exact=True).click()
            expect(root.locator('.af-node').filter(has_text='Análise AgentFlow')).to_have_count(1)
            root.get_by_role('button',name='Ativar fluxo',exact=True).click()
            expect(root.locator('#pf-fc-status')).to_contain_text('AgentFlow ativo',timeout=15000)
            root.get_by_role('button',name='▷ Executar / histórico',exact=True).click()
            expect(page.get_by_role('dialog',name='Execuções do AgentFlow')).to_be_visible()
            page.get_by_role('textbox',name='Objetivo da execução').fill('Analisar o projeto')
            expect(page.get_by_role('button',name='Executar agora',exact=True)).to_be_enabled()
            page.get_by_role('button',name='Fechar execuções').click()
            Path('outputs/agentflow-review').mkdir(parents=True,exist_ok=True)
            page.screenshot(path='outputs/agentflow-review/before-node.png')
            Path('outputs/agentflow-review/node-state.json').write_text(json.dumps(root.locator('.react-flow__node').evaluate_all('ns=>ns.map(n=>({html:n.outerHTML,style:getComputedStyle(n).visibility,rect:n.getBoundingClientRect().toJSON()}))')),encoding='utf-8')
            root.locator('.af-node').filter(has_text='Análise AgentFlow').click()
            expect(root.get_by_label('Ferramentas (separadas por vírgula)',exact=True)).to_be_visible()
            panel=root.locator('.fc-inspector')
            expect(panel).to_be_visible()
            bounds=root.locator('#pf-fc-canvas').bounding_box()
            box=panel.bounding_box()
            assert box['x'] >= bounds['x'] and box['x']+box['width'] <= bounds['x']+bounds['width']+1
            assert box['y'] >= bounds['y'] and box['y']+box['height'] <= bounds['y']+bounds['height']+1
            page.screenshot(path='outputs/agentflow-review/floating-inspector.png')
            root.get_by_role('button',name='Fechar propriedades',exact=True).click()
            expect(panel).to_have_count(0)

            assert not errors,errors
            out=Path('outputs/agentflow-review');out.mkdir(parents=True,exist_ok=True)
            page.screenshot(path=str(out/'editor.png'))
            # Real authenticated HTTP flow lifecycle, with provider replaced by the fixture.
            root.get_by_role('button',name='▷ Executar / histórico',exact=True).click()
            page.get_by_role('button',name='Executar agora',exact=True).click()
            expect(page.locator('.af-runs article').first).to_contain_text('Aguardando aprovação',timeout=20000)
            page.get_by_role('button',name='Aprovar e continuar',exact=True).click()
            expect(page.locator('.af-runs article').first).to_contain_text('Concluído',timeout=20000)
            page.screenshot(path=str(out/'completed.png'))
            page.get_by_role('button',name='Fechar execuções').click()
            for _ in range(3):
                root.get_by_role('button',name='Mais ações').click()
                root.get_by_role('button',name='Código',exact=True).click()
                assert 'measured' not in root.get_by_role('textbox',name='AgentFlow JSON').input_value()
                root.get_by_role('button',name='Aplicar ao canvas',exact=True).click()
                expect(root.locator('.af-node').filter(has_text='Análise AgentFlow')).to_be_visible()
            page.evaluate("document.documentElement.dataset.theme='light'")
            root.get_by_role('button',name='Mais ações').click()
            root.get_by_role('button',name='Código',exact=True).click()
            page.wait_for_timeout(500)
            page.screenshot(path=str(out/'code-light.png'))
        finally:browser.close()
