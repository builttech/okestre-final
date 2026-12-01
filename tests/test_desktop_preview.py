from pathlib import Path
from test_desktop import desktop
from test_frontend_preview_frameworks import ROOT, setup_framework_fixture


def test_desktop_preview_ui_source_runtime(desktop):
    from playwright.sync_api import sync_playwright, expect
    setup_framework_fixture()
    original = (ROOT / 'src/react.module.css').read_text()
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='msedge', headless=True)
        page = browser.new_page(viewport={'width':1600, 'height':1100})
        page.goto(desktop['url'])
        page.wait_for_function("typeof state!=='undefined' && Boolean(state.apiKey)")
        headers = page.evaluate('getHeaders()')
        response = page.request.post(desktop['origin'] + '/api/projects', headers=headers, data={'name':'Preview React', 'path':str(ROOT)})
        assert response.ok, response.text()
        project = response.json()['project']
        page.evaluate("project=>{state.projects.push(project);selectProject(project.id);switchTab('tab-frontend-preview')}", project)
        page.get_by_role('button', name='Renderizar', exact=True).click()
        expect(page.locator('#fp-image')).to_be_visible(timeout=45000)
        page.get_by_role('button', name='Navegar', exact=True).click()
        image = page.locator('#fp-image')
        box = image.bounding_box()
        before = image.get_attribute('src')
        page.mouse.click(box['x'] + 35*box['width']/1280, box['y'] + 76*box['height']/800)
        page.wait_for_function('(src)=>document.getElementById("fp-image").src!==src', arg=before)
        image.focus()
        page.keyboard.press('Tab')
        page.keyboard.type('Desktop input')
        page.get_by_role('button', name='Inspecionar', exact=True).click()
        page.mouse.click(box['x'] + 40*box['width']/1280, box['y'] + 30*box['height']/800)
        rule = page.locator('.fp-rule').filter(has_text='src/react.module.css:1')
        expect(rule).to_be_visible(timeout=10000)
        rule.click()
        page.locator('#fp-css').fill(' color: blue; padding: 20px; ')
        page.get_by_role('button', name='Salvar no arquivo original').click()
        expect(page.locator('#fp-status')).to_contain_text('Salvo em src/react.module.css', timeout=20000)
        assert (ROOT / 'src/react.module.css').read_text() == original.replace('red', 'blue')
        page.screenshot(path=str(ROOT / 'desktop-source-panel.png'))
        page.get_by_role('button', name='Encerrar prévia').click()
        expect(image).to_be_hidden()
        browser.close()
