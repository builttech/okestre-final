"""Contextual activation through the real Web API and native chat; mock provider only."""
import json
import pytest
from playwright.sync_api import sync_playwright, expect
from test_desktop import desktop


@pytest.mark.parametrize('desktop',['mock-agent'],indirect=True)
def test_skill_activation_settings_and_chat(desktop):
    with sync_playwright() as p:
        browser=p.chromium.launch(channel='msedge',headless=True)
        page=browser.new_page(viewport={'width':1440,'height':950})
        try:
            page.goto(desktop['url'])
            page.wait_for_function("window.okestreSettings && state.projects.length > 0")
            project=page.evaluate("state.projects[0].id")
            page.evaluate("id=>selectProject(id)",project)
            page.evaluate("window.okestreSettings.openSection('skills')")
            panel=page.locator('[data-settings-tab-panel="skills"], .ok-skills-dock')
            expect(panel.get_by_role('button',name='Nova skill')).to_be_enabled()
            panel.get_by_role('button',name='Nova skill').click()
            panel.locator('[name="name"]').fill('revisao-ui')
            panel.get_by_role('tab',name='Instruções',exact=True).click()
            panel.locator('[data-skill-editor-mode="markdown"]').click()
            panel.locator('[name="content"]').fill('SKILL_AUTO_TEST_MARKER Use os presets.')
            panel.get_by_role('tab',name='Ativação',exact=True).click()
            panel.locator('[name="automatic"]').check()
            panel.locator('[name="activationMatch"]').select_option('all')
            panel.locator('[name="activationTerms"]').fill('revisão\ndesign system')
            panel.locator('[name="activationExclusions"]').fill('apenas documentação')
            panel.locator('[name="activationPriority"]').fill('80')
            panel.get_by_text('Testar ativação',exact=True).click()
            prompt=panel.locator('[data-activation-prompt]')
            result=panel.locator('[data-activation-result]')
            test=panel.get_by_role('button',name='Testar gatilhos')
            for message,expected in [
                ('REVISAO do Design-System','Ativaria: Gatilhos correspondentes'),
                ('revisão','Não ativaria: Gatilhos insuficientes'),
                ('revisão design system apenas documentação','Não ativaria: Termo de exclusão encontrado'),
                ('/revisao-ui apenas documentação','Ativaria: Comando explícito'),
            ]:
                prompt.fill(message)
                test.click()
                expect(result).to_contain_text(expected)
            panel.get_by_role('button',name='Salvar skill').click()
            expect(panel.locator('[data-skill-status]')).to_have_text('Skills salvas.')
            row=panel.locator('.ok-skill-row').filter(has_text='/revisao-ui')
            expect(row).to_contain_text('Automática · 80')
            row.click()
            panel.get_by_role('tab',name='Ativação',exact=True).click()
            expect(panel.locator('[name="automatic"]')).to_be_checked()
            expect(panel.locator('[name="alwaysApply"]')).not_to_be_checked()
            expect(panel.locator('[name="activationTerms"]')).to_have_value('revisão\ndesign system')
            panel.locator('[name="alwaysApply"]').check()
            expect(panel.locator('[name="automatic"]')).not_to_be_checked()
            panel.locator('[name="automatic"]').check()
            expect(panel.locator('[name="alwaysApply"]')).not_to_be_checked()
            panel.locator('[data-skill-cancel]').click()
            # The real endpoint emits the exact selection and passes the expanded
            # instructions to the provider boundary. No API calls leave the fixture.
            url=desktop['origin']+f'/api/projects/{project}/agent/run'
            for message,selected in [('revisão design system',True),('revisão',False)]:
                response=page.request.post(url,data={'prompt':message,'provider':'codex-cli'})
                assert response.ok, response.text()
                events=[json.loads(line[5:]) for line in response.text().splitlines() if line.startswith('data:')]
                assert events[0]['type']=='skills_activated'
                assert bool(events[0]['skills'])==selected
                assert events[-1]['content']==('Contexto automático recebido' if selected else 'Sem contexto automático')
            page.evaluate("switchTab('tab-agent')")
            frame=page.frame_locator('#tab-agent iframe:not([hidden])')
            composer=frame.locator('[data-testid="agent-composer"] textarea')
            expect(composer).to_be_visible(timeout=60000)
            composer.fill('Faça uma revisão do design system')
            frame.locator('[data-testid="agent-send"]').click()
            trace=page.locator('[data-native-skill-trace]')
            expect(trace).to_contain_text('/revisao-ui',timeout=20000)
            expect(trace).to_contain_text('Automática · Projeto')
            expect(trace).to_contain_text('revisão, design system')
            expect(frame.locator('[data-testid="agent-stop"]')).not_to_be_visible(timeout=20000)
            composer.fill('Olá')
            frame.locator('[data-testid="agent-send"]').click()
            expect(trace).to_contain_text('Nenhuma skill aplicada.')
        finally:
            browser.close()
