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
        for name in ['project-flow-canvas.js', 'project-flow.js']:
            page.add_script_tag(path=str(static / name))
        expect(page.locator('#pf-example')).to_be_enabled()
        page.locator('#pf-example').click()
        nodes = page.locator('.react-flow__node')
        expect(nodes).to_have_count(4)
        page.locator('#pf-arrange').click()
        page.wait_for_timeout(450)
        stage = nodes.filter(has=page.locator('[data-kind="stage"]'))
        stage.click()
        page.locator('#pf-field-title').fill('Implementação SDK')
        page.locator('#pf-field-instructions').fill('Implementar e conferir o resultado.')
        expect(stage).to_contain_text('Implementação SDK')
        box = stage.bounding_box()
        before = stage.get_attribute('style')
        page.mouse.move(box['x']+90,box['y']+25)
        page.mouse.down()
        page.mouse.move(box['x']+120,box['y']+100,steps=12)
        page.mouse.up()
        assert stage.get_attribute('style') != before
        page.locator('#pf-check').click()
        expect(page.locator('#pf-status')).to_contain_text('Fluxo válido')
        page.locator('#pf-activate').click()
        expect(page.locator('#pf-badge')).to_have_text('Ativo para a IA')
        graph = json.loads(stored['.documents/flow/flow.editor.json'])
        assert graph['status'] == 'active'
        assert graph['mermaid'] == stored['.documents/flow/flow.mmd']
        assert next(n for n in graph['nodes'] if n['type']=='stage')['title']=='Implementação SDK'
        page.locator('#pf-load').click()
        expect(nodes).to_have_count(4)
        expect(page.locator('#pf-badge')).to_have_text('Ativo para a IA')
        page.locator('.pf-type[data-type="condition"]').click()
        expect(nodes).to_have_count(5)
        condition = nodes.filter(has=page.locator('[data-kind="condition"]'))
        expect(condition.locator('.source')).to_have_count(2)
        page.locator('#pf-field-expression').fill('Testes passaram?')
        page.locator('#pf-arrange').click()
        page.wait_for_timeout(450)
        end = nodes.filter(has=page.locator('[data-kind="end"]'))
        for handle in ['Sim', 'Não']:
            origin=condition.locator(f'.source[data-handleid="{handle}"]').bounding_box()
            target=end.locator('.target').bounding_box()
            page.mouse.move(origin['x']+6,origin['y']+6)
            page.mouse.down()
            page.mouse.move(target['x']+6,target['y']+6,steps=15)
            page.mouse.up()
            expect(page.locator('#pf-status')).to_have_text('Conexão criada.')
        page.locator('#pf-save').click()
        expect(page.locator('#pf-badge')).to_have_text('Rascunho')
        graph=json.loads(stored['.documents/flow/flow.editor.json'])
        condition_id=next(n['id'] for n in graph['nodes'] if n['type']=='condition')
        assert {e['label'] for e in graph['edges'] if e['from']==condition_id} == {'Sim','Não'}
        page.locator('#pf-activate').click()
        expect(page.locator('#pf-status')).to_contain_text('Todos os nós devem estar conectados')
        page.screenshot(path=str(tmp_path / 'project-flow-react.png'))
        assert not errors, errors
        browser.close()

