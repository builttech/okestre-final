"""UI 02. A temporary project only. Drafts stay unsent."""
import os
import re
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from test_desktop import desktop

def test_ui_pilots(desktop):
    baseline=os.getenv('UI2_BASELINE')
    out=Path('outputs/ui-pilots')/('before' if baseline else 'after')
    out.mkdir(parents=True,exist_ok=True)
    root=desktop['project']
    file='src/conta/perfil/validacao-de-preferencias-e-notificacoes-do-usuario.ts'
    (root/file).parent.mkdir(parents=True)
    (root/file).write_text('export const preferences = {\n  notifications: true,\n  language: "pt-BR",\n};\n')
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel='msedge',headless=True)
        page=browser.new_page(viewport={'width':1280,'height':720})
        page.set_default_timeout(12000)
        if baseline:
            previous=Path(baseline)
            html=(previous/'index.html').read_text(encoding='utf8')
            old_header=re.search(r'<div class="e2e-heading">.*?<section class="card e2e-card',html)[0]
            for script in ['app.js','system-tests.js','native-ai.js']:
                page.route('**/static/'+script+'*',lambda r:r.fulfill(path=previous/r.request.url.split('?')[0].split('/')[-1]))
            page.route('**/static/ui/pilots.css*',lambda r:r.fulfill(body=' ',content_type='text/css'))
        page.goto(desktop['url'],wait_until='domcontentloaded')
        page.wait_for_function("typeof state!=='undefined' && Boolean(state.apiKey)")
        if baseline:
            page.evaluate('''header=>{
              document.querySelector('.e2e-heading>div').innerHTML=header;
              const summary=document.querySelector('#e2e-summary');
              summary.after(document.querySelector('#e2e-message'));
              document.querySelector('#tab-files h4').textContent='EXPLORADOR';
            }''',old_header.split('<div class="e2e-heading"><div>')[1].split('</div><button')[0])
        page.locator('#project-selector').select_option(label='Demo')
        def tab(name):
            page.locator('[data-tab="tab-'+name+'"]').first.evaluate('el=>el.click()')
            expect(page.locator('#tab-'+name)).to_be_visible()
        def shot(name):
            page.wait_for_timeout(280)
            page.screenshot(path=out/f'{theme}-{width}-{name}.png',mask=[page.locator('#btn-copy-token')])
        if not baseline:
            from test_agent_studio import definition
            project=page.evaluate('state.activeProjectId')
            result=page.request.post(desktop['origin']+f'/api/projects/{project}/agent-studio',headers=page.evaluate('getHeaders()'),data={'name':'Revisor visual','definition':definition()})
            assert result.ok,result.text()
        tab('files')
        node=page.locator('[data-filepath="'+file+'"]').first
        page.wait_for_timeout(600)
        node.scroll_into_view_if_needed()
        node.locator('.file-node-main').click()
        expect(page.locator('#workspace-editor-status')).to_have_text('Somente leitura',timeout=30000)
        expect(page.locator('#active-file-name')).to_have_attribute('title',file)
        if not baseline:
            expect(node).to_have_class(re.compile(r'\bactive\b'))
            expect(node).to_have_attribute('title',file)
            parent=page.locator('.folder-node[data-filepath="src/conta/perfil"]')
            parent.locator('.file-node-main').click()
            expect(node).to_be_hidden()
            parent.locator('.file-node-main').click()
            expect(node).to_be_visible()
        tab('system-tests')
        expect(page.locator('#e2e-new')).to_be_enabled()
        folder=root/'.documents/test'
        names=['Acessar a conta com credenciais válidas','Salvar as preferências de notificação','Recuperar o acesso por e-mail','Atualizar o endereço de cobrança','Encerrar todas as sessões']
        states=['Aprovado','Reprovado','Em execução','Bloqueado','Não executado']
        (folder/'test.md').write_text(''.join(f'- [ ] TEST-E2E-00{i}: {n}\n' for i,n in enumerate(names,1)),encoding='utf8')
        (folder/'test.details.md').write_text(''.join(f'# TEST-E2E-00{i} — {n}\n- **Status:** {states[i-1]}\n- **Task relacionada:** TASK-00{i}\n- **RF / Requisito:** RF-00{i}\n' for i,n in enumerate(names,1)),encoding='utf8')
        page.locator('#e2e-refresh').click()
        expect(page.locator('#e2e-rows tr')).to_have_count(5)
        for theme in ('light','dark'):
            page.evaluate('t=>gitideTheme.apply(t)',theme)
            for width,height in [(1280,720),(1024,576),(1920,1080),(1536,864)]:
                page.set_viewport_size({'width':width,'height':height})
                tab('files')
                page.wait_for_timeout(400)
                node.scroll_into_view_if_needed()
                shot('files')
                if not baseline:
                    expect(node).to_be_visible()
                    assert page.locator('#editor-header').evaluate('e=>e.scrollWidth<=e.clientWidth+1')
                tab('system-tests')
                expect(page.locator('#e2e-rows tr')).to_have_count(5)
                shot('tests')
                search=page.locator('#e2e-search')
                search.fill('TEST-E2E-002')
                expect(page.locator('#e2e-rows tr')).to_have_count(1)
                expect(page.locator('#e2e-rows')).to_contain_text('Reprovado')
                search.fill('TEST-E2E-099')
                expect(page.locator('#e2e-rows')).to_contain_text('Nenhum teste corresponde')
                search.fill('')
                tab('agent')
                frame=page.frame_locator('#tab-agent iframe').first
                field=frame.locator('textarea').first
                expect(field).to_be_visible(timeout=30000)
                field.fill('Confira as preferências de notificação e explique os pontos de atenção.\n'*5)
                shot('agent')
                if not baseline:
                    send=frame.locator('[data-testid=agent-send]')
                    expect(send).to_be_visible()
                    expect(field).to_have_css('outline-style','none')
                    expect(frame.locator('[data-workspace-chat]')).to_be_visible()
                    expect(send).to_have_css('background-color','rgb(15, 98, 254)')
                    panel=page.locator('#tab-agent .native-consumption')
                    a=panel.bounding_box()
                    b=page.locator('#tab-agent iframe').first.bounding_box()
                    assert a['x']>=b['x']+b['width']-1 or a['y']+a['height']<=b['y']+1,(a,b)
                    for control in (send,field):
                        c=control.bounding_box()
                        assert c['x']+c['width']<=width and c['y']+c['height']<=height,c
                    if width==1024:
                        field.evaluate('''el=>{
                          const canvas=document.createElement('canvas');
                          canvas.width=64;canvas.height=64;
                          const context=canvas.getContext('2d');
                          context.fillStyle='#0f62fe';context.fillRect(0,0,64,64);
                          const bytes=Uint8Array.from(atob(canvas.toDataURL().split(',')[1]),c=>c.charCodeAt(0));
                          const data=new DataTransfer();
                          data.items.add(new File([bytes],'amostra.png',{type:'image/png'}));
                          el.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true}));
                        }''')
                        remove=frame.get_by_role('button',name='Remove image')
                        expect(remove).to_be_visible()
                        expect(send).to_be_in_viewport()
                        shot('attachment')
                        remove.click()
                        field.fill('@Rev')
                        menu=frame.get_by_role('listbox',name='Sugestões de agentes')
                        expect(menu).to_be_visible()
                        expect(menu).to_contain_text('Revisor visual')
                        page.wait_for_timeout(250)
                        gap=field.bounding_box()['y']-menu.bounding_box()['y']-menu.bounding_box()['height']
                        assert 0<=gap<=12,gap
                        shot('mentions')
                        field.press('Escape')
                        expect(menu).to_be_hidden()
                field.fill('')
        browser.close()
