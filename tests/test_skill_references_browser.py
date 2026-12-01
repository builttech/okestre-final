"""Real Web settings, reference preview and chat with mock provider boundary."""
import json
import pytest
from playwright.sync_api import sync_playwright, expect
from test_desktop import desktop


@pytest.mark.parametrize('desktop',['mock-agent'],indirect=True)
def test_skill_reference_settings_and_chat(desktop):
    docs=desktop['project']/'.documents'
    docs.mkdir(exist_ok=True)
    source=docs/'skill-guide.md'
    source.write_text('# Design\nSKILL_REF_TEST_MARKER',encoding='utf-8')
    optional=docs/'optional-guide.md'
    optional.write_text('Fonte opcional',encoding='utf-8')
    with sync_playwright() as p:
        browser=p.chromium.launch(channel='msedge',headless=True)
        page=browser.new_page(viewport={'width':1440,'height':950})
        try:
            page.goto(desktop['url'])
            page.wait_for_function("window.okestreSettings && window.okestreSkillReferences && state.projects.length > 0")
            project=page.evaluate("state.projects[0].id")
            page.evaluate("id=>selectProject(id)",project)
            page.evaluate("window.okestreSettings.openSection('skills')")
            panel=page.locator('[data-settings-tab-panel="skills"], .ok-skills-dock')
            expect(panel.get_by_role('button',name='Nova skill')).to_be_enabled()
            panel.get_by_role('button',name='Nova skill').click()
            panel.locator('[name="name"]').fill('design-ref')
            panel.get_by_role('tab',name='Instruções',exact=True).click()
            panel.locator('[data-skill-editor-mode="markdown"]').click()
            panel.locator('[name="content"]').fill('Consulte as referências.')
            panel.get_by_role('tab',name='Referências',exact=True).click()
            add=panel.get_by_role('button',name='Adicionar referência')
            add.click()
            rows=panel.locator('[data-reference-row]')
            first=rows.nth(0)
            first.get_by_label('Título da referência').fill('Guia de design')
            first.get_by_label('Origem da referência').select_option('document')
            expect(first.get_by_label('Documentos disponíveis')).to_be_visible()
            expect(first.get_by_label('Pesquisar documentos')).to_be_enabled()
            expect(first.get_by_label('Documentos disponíveis').locator('option[value=".documents/skill-guide.md"]')).to_have_count(1)
            expect(first.get_by_label('Caminho do documento')).to_have_count(0)
            first.get_by_label('Pesquisar documentos').fill('skill-guide')
            expect(first.get_by_label('Documentos disponíveis').locator('option[value=".documents/optional-guide.md"]')).to_have_count(0)
            first.get_by_label('Documentos disponíveis').select_option('.documents/skill-guide.md')
            first.get_by_label('Pesquisar documentos').fill('optional-guide')
            expect(first.get_by_label('Documentos disponíveis')).to_have_value('.documents/skill-guide.md')
            first.get_by_role('button',name='Visualizar documento').click()
            expect(first.locator('[data-reference-preview]')).to_contain_text('SKILL_REF_TEST_MARKER')
            expect(first.locator('[data-reference-status]')).to_contain_text('SHA-256')
            add.click()
            second=rows.nth(1)
            second.get_by_label('Título da referência').fill('Padrão de código')
            second.get_by_label('Texto da referência').fill('Use os tokens oficiais.')
            add.click()
            third=rows.nth(2)
            third.get_by_label('Título da referência').fill('Fonte opcional')
            third.get_by_label('Origem da referência').select_option('document')
            expect(third.get_by_label('Pesquisar documentos')).to_be_enabled()
            third.get_by_label('Documentos disponíveis').select_option('.documents/optional-guide.md')
            third.get_by_label('Obrigatória',exact=True).uncheck()
            panel.get_by_role('button',name='Salvar skill').click()
            expect(panel.locator('[data-skill-status]')).to_have_text('Skills salvas.')
            api=desktop['origin']+f'/api/projects/{project}/agent/skills'
            saved=page.request.get(api).json()['skills'][0]
            assert len(saved['references'])==3
            assert saved['references'][0]['content']==''
            optional.unlink()
            panel.locator('.ok-skill-row').filter(has_text='/design-ref').click()
            panel.get_by_role('tab',name='Referências',exact=True).click()
            expect(rows).to_have_count(3)
            expect(rows.nth(0).get_by_label('Documentos disponíveis')).to_have_value('.documents/skill-guide.md')
            expect(rows.nth(2).locator('[data-reference-selection]')).to_contain_text('indisponível no projeto ativo')
            expect(rows.nth(2).get_by_label('Documentos disponíveis')).to_have_value('.documents/optional-guide.md')
            rows.nth(0).get_by_role('button',name='Atualizar lista').click()
            expect(rows.nth(0).get_by_label('Pesquisar documentos')).to_be_enabled()
            expect(rows.nth(0).get_by_label('Documentos disponíveis')).to_have_value('.documents/skill-guide.md')
            panel.locator('[data-skill-cancel]').click()
            response=page.request.post(api+'/references/preview',data={'path':'../sample.txt'})
            assert response.status==422
            url=desktop['origin']+f'/api/projects/{project}/agent/run'
            response=page.request.post(url,data={'prompt':'/design-ref','provider':'codex-cli'})
            assert response.ok,response.text()
            events=[json.loads(line[5:]) for line in response.text().splitlines() if line.startswith('data:')]
            assert events[-1]['content']=='Referência recebida'
            trace=events[0]['skills'][0]['references']
            assert [x['status'] for x in trace]==['loaded','loaded','omitted']
            page.evaluate("switchTab('tab-agent')")
            frame=page.frame_locator('#tab-agent iframe:not([hidden])')
            composer=frame.locator('[data-testid="agent-composer"] textarea')
            expect(composer).to_be_visible(timeout=60000)
            composer.fill('/design-ref')
            frame.locator('[data-testid="agent-send"]').click()
            details=page.locator('[data-native-skill-trace]')
            expect(details).to_contain_text('Referência: Guia de design',timeout=20000)
            expect(details).to_contain_text('Referência omitida: Fonte opcional')
            expect(frame.locator('[data-testid="agent-stop"]')).not_to_be_visible(timeout=20000)
            source.unlink()
            response=page.request.post(url,data={'prompt':'/design-ref','provider':'codex-cli'})
            assert response.status==422
            assert 'Guia de design' in response.json()['detail']
        finally:
            browser.close()
