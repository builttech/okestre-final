import json
import re
from pathlib import Path
from urllib.parse import urlparse, parse_qs

from playwright.sync_api import sync_playwright, expect


def test_react_flow_project_editor_roundtrip(tmp_path):
    static = Path(__file__).parents[1] / 'gitide_server/static'
    html = (static / 'index.html').read_text(encoding='utf-8')
    section = html[html.index('<div id="tab-project-flow"'):html.index('<div id="tab-flowcharts"')]
    stored = {}

    def respond(route):
        req = route.request
        url = urlparse(req.url)
        if url.path.endswith('/write'):
            data = req.post_data_json
            stored[data['filepath']] = data['content']
            route.fulfill(json={'ok': True})
        elif url.path.endswith('/read'):
            name = parse_qs(url.query)['filepath'][0]
            route.fulfill(status=200 if name in stored else 404, json={'content': stored.get(name, '')})
        else:
            route.fulfill(body='')

    with sync_playwright() as p:
        browser = p.chromium.launch(channel='msedge', headless=True)
        page = browser.new_page(viewport={'width': 1600, 'height': 1000})
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.on('dialog', lambda dialog: dialog.accept())
        page.route('http://localhost/**', respond)
        page.goto('http://localhost/')
        page.set_content('<style>body{margin:0;background:#191919;font-family:Arial}button{cursor:pointer}</style>'
                         '<button data-tab="tab-project-flow">Fluxo</button>' + section +
                         '<script>window.state={activeProjectId:1,activeTab:"tab-project-flow"};window.getHeaders=()=>({"Content-Type":"application/json"});</script>')
        for name in re.findall(r'href="/static/([^"?]+\.css)', html):
            page.add_style_tag(path=str(static / name))
        page.evaluate("document.documentElement.dataset.ui='okestre'")
        page.add_style_tag(content='#tab-project-flow{display:block!important;height:940px!important}.pf-shell{height:100%}body{overflow:auto!important}')
        for name in ['project-flow-canvas.js']:
            page.add_script_tag(path=str(static / name))
        # Current shared React Flow editor replaced the former pf-* dedicated UI.
        root=page.locator('#project-flow-app')
        nodes=root.locator('.react-flow__node')
        expect(nodes).to_have_count(4)
        expect(root.get_by_role('button',name='Organizar',exact=True)).to_be_enabled()
        root.get_by_role('button',name='Organizar',exact=True).click()
        root.get_by_role('checkbox',name='Organização automática').uncheck()
        root.get_by_role('button',name='Ajustar',exact=True).click()
        page.wait_for_timeout(450)
        stage=root.get_by_test_id('rf__node-n_2')
        stage.click()
        root.locator('#pf-fc-node-title').fill('Implementação SDK')
        root.get_by_label('Instruções para a IA',exact=True).fill('Implementar e conferir o resultado.')
        expect(stage).to_contain_text('Implementação SDK')
        expect(stage).to_be_visible()
        root.get_by_role('button',name='Fechar propriedades').click()
        box=stage.bounding_box()
        before=stage.get_attribute('style')
        page.mouse.move(box['x']+box['width']/2,box['y']+20)
        page.mouse.down()
        page.mouse.move(box['x']+box['width']/2+40,box['y']+80,steps=12)
        page.mouse.up()
        assert stage.get_attribute('style')!=before
        root.get_by_role('button',name='Validar',exact=True).click()
        expect(root.locator('#pf-fc-status')).to_contain_text('Fluxo válido')
        root.get_by_role('button',name='Ativar fluxo',exact=True).click()
        expect(root.locator('#pf-fc-status')).to_contain_text('AgentFlow ativo')
        graph=json.loads(stored['.documents/flow/flow.editor.json'])
        assert graph['status']=='active'
        assert graph['mermaid']==stored['.documents/flow/flow.mmd']
        assert next(n for n in graph['nodes'] if n['type']=='stage')['title']=='Implementação SDK'
        root.get_by_text('Fluxo salvo',exact=True).click()
        root.locator('#pf-fc-files').get_by_role('button',name='Fluxo do projeto').click()
        expect(root.locator('#pf-fc-status')).to_contain_text('AgentFlow ativo')
        expect(nodes).to_have_count(4)
        expect(nodes.filter(has_text='Implementação SDK')).to_be_visible()
        root.get_by_role('button',name='Condição',exact=True).click()
        expect(nodes).to_have_count(5)
        root.get_by_label('Condição a verificar',exact=True).fill('Testes passaram?')
        root.get_by_role('button',name='Fechar propriedades').click()
        # The new shared editor labels connections in the inspector or its
        # supported AgentFlow JSON editor, rather than Sim/Não-only handles.
        root.get_by_role('button',name='Mais ações',exact=False).click()
        root.get_by_role('button',name='Código',exact=True).click()
        code=root.get_by_label('AgentFlow JSON')
        graph=json.loads(code.input_value())
        condition=next(n for n in graph['graph']['nodes'] if n['data']['executionType']=='condition')
        end=next(n for n in graph['graph']['nodes'] if n['data']['executionType']=='end')
        graph['graph']['edges'].extend([{'id':'e_test_yes','source':condition['id'],'target':end['id'],'label':'Sim'},{'id':'e_test_no','source':condition['id'],'target':end['id'],'label':'Não'}])
        code.fill(json.dumps(graph))
        root.get_by_role('button',name='Aplicar ao canvas').click()
        expect(nodes).to_have_count(5)
        root.get_by_role('button',name='Salvar no projeto',exact=True).click()
        expect(root.locator('#pf-fc-status')).to_contain_text('Rascunho salvo')
        saved=json.loads(stored['.documents/flow/flow.editor.json'])
        assert saved['status']=='draft'
        condition_id=next(n['id'] for n in saved['nodes'] if n['type']=='condition')
        assert {e['label'] for e in saved['edges'] if e['from']==condition_id}=={'Sim','Não'}
        root.get_by_role('button',name='Ativar fluxo',exact=True).click()
        expect(root.locator('#pf-fc-status')).to_contain_text('Todos os nós devem estar conectados')
        page.screenshot(path=str(tmp_path / 'project-flow-react.png'))
        assert not errors, errors
        browser.close()
