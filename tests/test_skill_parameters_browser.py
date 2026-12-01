"""Configure skill parameters and exercise the native chat preflight."""
import json
from playwright.sync_api import sync_playwright, expect
from test_desktop import desktop


def test_skill_parameters_settings_and_native_chat(desktop):
    with sync_playwright() as p:
        browser=p.chromium.launch(channel='msedge',headless=True)
        page=browser.new_page(viewport={'width':1440,'height':950})
        try:
            page.goto(desktop['url'])
            page.wait_for_function("window.okestreSettings && window.okestreSkillParameters && state.projects.length > 0")
            project=page.evaluate("state.projects[0].id")
            page.evaluate("id=>selectProject(id)",project)
            page.evaluate("window.okestreSettings.openSection('skills')")
            panel=page.locator('[data-settings-tab-panel="skills"], .ok-skills-dock')
            expect(panel.get_by_role('button',name='Nova skill')).to_be_enabled()
            panel.get_by_role('button',name='Nova skill').click()
            panel.locator('[name="name"]').fill('integrar-sdk')
            panel.get_by_role('tab',name='Instruções',exact=True).click()
            panel.locator('[data-skill-editor-mode="markdown"]').click()
            panel.locator('[name="content"]').fill('Integre {{componente}}. Testes: {{testes}}. Arquitetura: {{arquitetura}}.')
            panel.get_by_role('tab',name='Parâmetros',exact=True).click()
            panel.get_by_role('button',name='Detectar variáveis').click()
            rows=panel.locator('[data-parameter-row]')
            expect(rows).to_have_count(3)
            rows.nth(0).get_by_label('Rótulo').fill('Componente')
            rows.nth(0).get_by_label('Obrigatório').check()
            rows.nth(1).get_by_label('Tipo',exact=True).select_option('boolean')
            rows.nth(1).get_by_label('Valor padrão (opcional)').select_option('false')
            rows.nth(2).get_by_label('Tipo',exact=True).select_option('select')
            rows.nth(2).get_by_label('Opções',exact=True).fill('Code Component\nDesign Component')
            rows.nth(2).get_by_label('Valor padrão (opcional)').select_option('Code Component')
            panel.get_by_role('tab',name='Ativação',exact=True).click()
            panel.locator('[name="alwaysApply"]').check()
            panel.get_by_role('button',name='Salvar skill').click()
            expect(panel.locator('[data-skill-status]')).to_contain_text('valores padrão')
            panel.locator('[name="alwaysApply"]').uncheck()
            panel.get_by_role('button',name='Salvar skill').click()
            expect(panel.locator('[data-skill-status]')).to_have_text('Skills salvas.')
            url=desktop['origin']+f'/api/projects/{project}/agent/skills'
            saved=page.request.get(url).json()['skills'][0]
            assert [x['name'] for x in saved['parameters']]==['componente','testes','arquitetura']
            assert saved['parameters'][1]['default'] is False
            # Real API validates required values before invoking a provider.
            invalid=page.request.post(desktop['origin']+f'/api/projects/{project}/agent/run',data={'prompt':'/integrar-sdk','provider':'codex-cli'})
            assert invalid.status==422, invalid.text()
            assert 'Componente' in invalid.json()['detail']
            panel.locator('.ok-skill-row').click()
            panel.get_by_role('tab',name='Parâmetros',exact=True).click()
            expect(rows).to_have_count(3)
            expect(rows.nth(1).get_by_label('Valor padrão (opcional)')).to_have_value('false')
            panel.locator('[data-skill-cancel]').click()
            requests=[]
            def capture(route):
                requests.append(route.request.post_data_json)
                route.fulfill(content_type='text/event-stream',body='data: '+json.dumps({'type':'final','content':'Parâmetros recebidos.'})+'\n\n')
            page.route('**/agent/run',capture)
            page.evaluate("switchTab('tab-agent')")
            frame=page.frame_locator('#tab-agent iframe:not([hidden])')
            composer=frame.locator('[data-testid="agent-composer"] textarea')
            expect(composer).to_be_visible(timeout=60000)
            composer.fill('/integrar-sdk')
            frame.locator('[data-testid="agent-send"]').click()
            dialog=page.get_by_role('dialog',name='Parâmetros da skill')
            expect(dialog).to_be_visible()
            assert requests==[]
            dialog.get_by_role('button',name='Executar',exact=True).click()
            expect(dialog).to_be_visible()
            assert requests==[]
            dialog.get_by_label('Componente *').fill('Checkbox')
            dialog.get_by_text('Prévia das instruções',exact=True).click()
            expect(dialog.locator('pre')).to_contain_text('Integre Checkbox. Testes: false. Arquitetura: Code Component.')
            dialog.get_by_role('button',name='Executar',exact=True).click()
            expect(dialog).not_to_be_visible()
            expect(frame.locator('[data-testid="agent-stop"]')).not_to_be_visible(timeout=20000)
            assert len(requests)==1
            assert requests[0]['skill_values']=={'integrar-sdk':{'componente':'Checkbox','testes':False,'arquitetura':'Code Component'}}
            assert requests[0]['prompt']=='/integrar-sdk'
            assert page.request.get(url).json()['skills'][0]==saved
            composer.fill('/integrar-sdk')
            frame.locator('[data-testid="agent-send"]').click()
            expect(dialog).to_be_visible()
            dialog.get_by_role('button',name='Cancelar',exact=True).click()
            expect(dialog).not_to_be_visible()
            expect(frame.locator('[data-testid="agent-stop"]')).not_to_be_visible(timeout=20000)
            assert len(requests)==1
        finally:
            browser.close()
