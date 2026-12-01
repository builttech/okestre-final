"""Settings hub navigation in the real local Web shell; no external writes."""
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from test_desktop import desktop

SECTIONS = [
    ('prompt-copy','Prompts'), ('parametrization','Parametrização'),
    ('skills','Skills'), ('agent-config','API Agents'), ('gpt-action','GPT Action'),
    ('mcp-connections','Conexões MCP'), ('mcp-audit','Histórico MCP'),
    ('integrations','Integrações'), ('prod-validator','Prod-Ready Validator'),
    ('security-rules','Security Rules'),
]

def test_settings_hub_navigation(desktop):
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='msedge',headless=True)
        page = browser.new_page(viewport={'width':1440,'height':950})
        def codex_status(route):
            if route.request.post_data_json.get('action') == 'codex_status':
                route.fulfill(json={'ok':True,'data':{'status':'disconnected'}})
            else:
                route.continue_()
        page.route('**/desktop/action',codex_status)
        page.goto(desktop['url'])
        page.wait_for_function("Boolean(window.okestreSettings && window.gitideAppState?.apiKey)")
        gear = page.locator('.ok-activity-rail [data-tab="tab-settings"]')
        expect(gear).to_have_count(1)
        expect(gear).to_be_visible()
        gear.click()
        home=page.locator('.settings-hub-home')
        detail=page.locator('.settings-hub-detail')
        expect(home).to_be_visible()
        expect(detail).not_to_be_visible()
        expect(gear).to_have_attribute('aria-pressed','true')
        expect(page.locator('.ok-page-title')).to_have_text('Configurações')
        expect(page.locator('.sidebar')).not_to_be_visible()
        expect(page.locator('.settings-tabs-sidebar')).to_have_count(0)
        expect(home.locator('.settings-hub-card')).to_have_count(11)
        expect(page.locator('#no-project-state')).not_to_be_visible()
        assert page.locator('#tab-settings .settings-hub').evaluate("e=>e.clientWidth>=e.closest('.content-area').clientWidth-30")
        for section,title in SECTIONS:
            card=home.get_by_role('button',name=title,exact=True)
            card.click()
            expect(home).not_to_be_visible()
            expect(detail).to_be_visible()
            expect(detail.locator('h1')).to_have_text(title)
            expect(detail.locator('[data-settings-tab-panel]:visible')).to_have_count(1)
            expect(detail.locator(f'[data-settings-tab-panel="{section}"]')).to_be_visible()
            expect(detail.locator('.settings-hub-current')).to_have_text(title)
            if section=='prompt-copy':
                expect(detail.locator('.prompt-copy-hero')).to_have_count(0)
                expect(detail.locator('#prompt-copy-preview')).to_be_visible()
                expect(page.locator('#btn-delete-project')).not_to_be_visible()
                expect(detail.locator('.settings-hub-detail-description')).not_to_be_visible()
                templates=detail.locator('[data-prompt-copy-template]')
                expect(templates).to_have_count(4)
                templates.nth(1).click()
                expect(templates.nth(1)).to_have_attribute('aria-pressed','true')
                editor=detail.locator('#prompt-copy-preview')
                assert 'Iniciar um projeto novo' in editor.input_value()
                editor.fill('Prompt temporário para teste')
                expect(detail.locator('#btn-save-prompt-copy')).to_be_enabled()
                templates.first.click()
                expect(detail.locator('#btn-save-prompt-copy')).to_be_disabled()
            if section=='skills':
                page.wait_for_function('state.projects.length > 0')
                page.evaluate("state.activeProjectId=state.projects[0].id;state.activeProject=state.projects[0];window.dispatchEvent(new CustomEvent('gitide:active-project-changed',{detail:{projectId:state.activeProjectId}}))")
                panel=detail.locator('[data-settings-tab-panel="skills"]')
                expect(panel.locator('[data-skill-status]')).to_have_text('')
                panel.get_by_role('button',name='Nova skill').click()
                panel.locator('[name="name"]').fill('revisar-componente')
                panel.locator('[name="description"]').fill('Revisão do Design System')
                panel.locator('[data-skill-editor-mode="markdown"]').click()
                panel.locator('[name="content"]').fill('Use os presets nativos.')
                panel.locator('[name="alwaysApply"]').check()
                panel.get_by_role('button',name='Salvar skill').click()
                expect(panel.get_by_role('button',name='/revisar-componente Revisão do Design System Sempre ativa')).to_be_visible()
                panel.locator('.ok-skill-row').click()
                panel.locator('[data-skill-editor-mode="markdown"]').click()
                expect(panel.locator('[name="content"]')).to_have_value('Use os presets nativos.')
                panel.locator('[data-skill-editor-mode="markdown"]').click()
                panel.locator('[name="content"]').fill('Valide os presets nativos.')
                panel.get_by_role('button',name='Salvar skill').click()
                expect(panel.locator('[data-skill-status]')).to_have_text('Skills salvas.')
                panel.locator('[data-skill-scope="global"]').click()
                expect(panel.locator('[data-skill-status]')).to_have_text('')
                expect(panel.locator('.ok-skill-row')).to_have_count(0)
                panel.get_by_role('button',name='Nova skill').click()
                panel.locator('[name="name"]').fill('revisar-componente')
                panel.locator('[name="category"]').fill('Design System')
                panel.locator('[name="description"]').fill('Padrão global')
                panel.locator('[data-skill-editor-mode="markdown"]').click()
                panel.locator('[name="content"]').fill('Use a biblioteca global.')
                panel.locator('[name="alwaysApply"]').check()
                panel.get_by_role('button',name='Salvar skill').click()
                expect(panel.locator('[data-skill-status]')).to_have_text('Skills salvas.')
                panel.locator('[data-skill-category-filter]').select_option('Design System')
                expect(panel.locator('.ok-skill-row')).to_have_count(1)
                panel.locator('[data-skill-enabled-filter]').select_option('disabled')
                expect(panel.locator('.ok-skill-row')).to_have_count(0)
                panel.locator('[data-skill-enabled-filter]').select_option('enabled')
                expect(panel.locator('.ok-skill-row')).to_have_count(1)
                # The effective endpoint must return the project override exactly once.
                effective=page.evaluate("""async () => {
                    const r=await fetch('/api/projects/'+state.activeProjectId+'/agent/skills?effective=true');
                    return {status:r.status,body:await r.json()};
                }""")
                assert effective['status']==200
                assert [(s['name'],s['scope'],s['content']) for s in effective['body']['skills']]==[('revisar-componente','project','Valide os presets nativos.')]
                panel.locator('[data-skill-scope="project"]').click()
                expect(panel.locator('[data-skill-status]')).to_have_text('')
                panel.locator('.ok-skill-row').click()
                panel.locator('[name="enabled"]').uncheck()
                panel.get_by_role('button',name='Salvar skill').click()
                expect(panel.locator('[data-skill-status]')).to_have_text('Skills salvas.')
                expect(panel.locator('.ok-skill-row')).to_contain_text('Desativada')
                assert page.evaluate("""async () => (await (await fetch('/api/projects/'+state.activeProjectId+'/agent/skills?effective=true')).json()).skills""")==[]
                panel.locator('[data-skill-scope="global"]').click()
                expect(panel.locator('[data-skill-status]')).to_have_text('')
                expect(panel.locator('.ok-skill-row')).to_contain_text('Design System')
                panel.locator('.ok-skill-row').click()
                expect(panel.locator('[name="enabled"]')).to_be_checked()
                panel.locator('[data-skill-editor-mode="markdown"]').click()
                expect(panel.locator('[name="content"]')).to_have_value('Use a biblioteca global.')
                panel.locator('[data-skill-cancel]').click()
            if section=='agent-config':
                expect(page.locator('#agent-provider')).to_be_visible()
                expect(page.locator('#ok-ai-account')).to_be_visible()
            detail.get_by_role('button',name='Configurações',exact=True).click()
            expect(home).to_be_visible()
            expect(card).to_be_focused()
        # Keyboard activation and gear return to overview.
        card=home.get_by_role('button',name='Prompts',exact=True)
        card.focus()
        card.press('Enter')
        expect(detail.locator('h1')).to_be_focused()
        gear.click()
        expect(home).to_be_visible()
        # Existing shortcuts still open the actual API Agents page.
        page.evaluate('window.okestreCodexAccount.open()')
        expect(detail.locator('h1')).to_have_text('API Agents')
        gear.click()
        # Responsive layout and light theme use existing shell tokens.
        for width in (1440,950,620):
            page.set_viewport_size({'width':width,'height':950})
            assert home.locator('.settings-hub-grid').evaluate_all("els=>els.every(e=>getComputedStyle(e).gridTemplateColumns.split(' ').length===1)")
            boxes=home.locator('.settings-hub-card').evaluate_all("els=>els.map(e=>{const r=e.getBoundingClientRect();return {x:r.x,width:r.width,top:r.top,bottom:r.bottom}})")
            assert all(abs(b['x']-boxes[0]['x'])<1 and abs(b['width']-boxes[0]['width'])<1 for b in boxes)
            assert all(b['top']>=a['bottom'] for a,b in zip(boxes,boxes[1:]))
            assert home.evaluate('e=>e.scrollWidth<=e.clientWidth+1')
        page.set_viewport_size({'width':1440,'height':950})
        output=Path(__file__).parents[1]/'outputs/settings-review'
        output.mkdir(parents=True,exist_ok=True)
        page.screenshot(path=str(output/'settings-dark.png'))
        page.evaluate("document.documentElement.dataset.theme='light'")
        expect(home).to_be_visible()
        expect(home.locator('.settings-hub-card').first).to_have_css('background-color','rgb(255, 255, 255)')
        page.screenshot(path=str(output/'settings-light.png'))
        # Destructive action is exclusive to its dialog and disabled without a project.
        assert page.locator('#btn-delete-project').count()==1
        assert page.locator('#settings-delete-dialog #btn-delete-project').count()==1
        assert page.locator('[data-settings-tab-panel="project-delete"]').count()==0
        # Settings remains reachable without a selected project.
        page.evaluate("state.activeProjectId=null;state.activeProject=null;switchTab('tab-settings')")
        gear.click()
        expect(home).to_be_visible()
        expect(page.locator('#no-project-state')).not_to_be_visible()
        expect(home.get_by_role('button',name='Excluir projeto',exact=True)).to_be_disabled()
        expect(page.locator('#settings-delete-dialog')).not_to_be_visible()
        home.get_by_role('button',name='API Agents',exact=True).click()
        expect(page.locator('#agent-provider')).to_be_visible()
        # Restore a project and leave settings; contextual sidebar resumes.
        page.evaluate("state.activeProjectId=state.projects[0].id;state.activeProject=state.projects[0];switchTab('tab-files')")
        expect(gear).to_have_attribute('aria-pressed','false')
        expect(page.locator('#tab-files')).to_be_visible()
        expect(page.locator('.sidebar')).to_be_visible()
        browser.close()
