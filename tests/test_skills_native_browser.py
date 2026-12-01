"""Exercise the actual native chat menu without using AI-provider credentials."""
from playwright.sync_api import sync_playwright, expect
from test_desktop import desktop


def test_native_menu_effective_scopes_and_live_updates(desktop):
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='msedge', headless=True)
        page = browser.new_page(viewport={'width':1440,'height':950})
        try:
            page.goto(desktop['url'])
            page.wait_for_function("typeof state !== 'undefined' && state.apiKey && window.okestreNativeAI && window.okestreSettings")
            page.wait_for_function('state.projects.length > 0')
            project_id = page.evaluate("state.projects[0].id")
            page.evaluate("id=>selectProject(id)", project_id)
            global_url=desktop['origin']+'/api/agent/skills'
            project_url=desktop['origin']+f'/api/projects/{project_id}/agent/skills'
            def save(url, rows):
                response=page.request.get(url)
                assert response.ok, response.text()
                result=page.request.put(url,data={'revision':response.json()['revision'],'skills':rows})
                assert result.ok, result.text()
            global_rows=[
                {'name':'global-check','content':'Global rule','description':'Reusable','category':'Design System','alwaysApply':True},
                {'name':'override','content':'Global overridden'},
                {'name':'off','content':'Disabled global','enabled':False},
            ]
            save(global_url,global_rows)
            save(project_url,[{'name':'override','content':'Local rule','description':'Local version','category':'Builder'}])
            page.evaluate("switchTab('tab-agent')")
            frame=page.frame_locator('#tab-agent iframe:not([hidden])')
            composer=frame.locator('[data-testid="agent-composer"] textarea')
            expect(composer).to_be_visible(timeout=60000)
            composer.fill('/')
            menu=frame.locator('[data-testid="agent-skill-menu"]')
            expect(menu).to_be_visible()
            expect(menu.get_by_role('option')).to_have_count(2,timeout=15000)
            expect(menu.get_by_role('option').filter(has_text='/global-check')).to_contain_text('Global')
            expect(menu.get_by_role('option').filter(has_text='/override')).to_contain_text('Projeto')
            expect(menu.get_by_role('option').filter(has_text='/off')).to_have_count(0)
            composer.fill('/design')
            expect(menu.get_by_role('option')).to_have_count(1)
            expect(menu.get_by_role('option').first).to_contain_text('/global-check')
            menu.get_by_role('option').first.click()
            expect(composer).to_have_value('/global-check ')
            composer.fill('/')
            menu.get_by_role('button',name='Gerenciar skills…').click()
            expect(page.locator('.settings-hub-detail h1')).to_have_text('Skills')
            panel=page.locator('[data-settings-tab-panel="skills"], .ok-skills-dock')
            panel.locator('[data-skill-scope="global"]').click()
            row=panel.locator('.ok-skill-row').filter(has_text='/global-check')
            expect(row).to_be_visible()
            row.click()
            panel.locator('[name="enabled"]').uncheck()
            panel.get_by_role('button',name='Salvar skill').click()
            expect(panel.locator('[data-skill-status]')).to_have_text('Skills salvas.')
            page.evaluate("switchTab('tab-agent')")
            composer.fill('')
            composer.fill('/')
            expect(menu.get_by_role('option')).to_have_count(1,timeout=15000)
            expect(menu.get_by_role('option').first).to_contain_text('/override')
        finally:
            browser.close()
