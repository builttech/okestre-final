from pathlib import Path
from test_desktop import desktop
from playwright.sync_api import sync_playwright, expect


def test_discovery_ui(desktop):
    out = Path('outputs/discovery')
    out.mkdir(exist_ok=True, parents=True)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='msedge', headless=True)
        page = browser.new_page(viewport={'width':1280,'height':720})
        page.set_default_timeout(9000)
        page.goto(desktop['url'], wait_until='domcontentloaded')
        page.wait_for_function("typeof state!=='undefined' && Boolean(state.apiKey)")
        page.locator('#project-selector').select_option(label='Demo')
        page.locator('[data-tab="tab-discovery"]').first.evaluate('el=>el.click()')
        expect(page.locator('#tab-discovery')).to_be_visible()
        expect(page.locator('#ds-count')).to_have_text('0')
        with page.expect_file_chooser():
            page.locator('#discovery-dropzone').press('Enter')
        for theme in ('dark','light'):
            page.evaluate('t=>gitideTheme.apply(t)',theme)
            page.wait_for_timeout(300)
            page.screenshot(path=out/f'after-{theme}.png',mask=[page.locator('#btn-copy-token')])
        folder = desktop['project'] / '.discovery' / 'saida'
        folder.mkdir(exist_ok=True, parents=True)
        for name in ('Pesquisa de mercado', 'Entrevistas com clientes', 'Relatório ' + 'a'*90):
            (folder / (name + '.md')).write_text('# Demo' * 400)
        page.locator('#btn-discovery-refresh').click()
        expect(page.locator('button.ds-row')).to_have_count(3)
        for width, height in [(1280,720), (1024,576), (1920,1080)]:
            page.set_viewport_size(dict(width=width, height=height))
            page.evaluate("gitideTheme.apply('dark')")
            page.wait_for_timeout(300)
            assert page.locator('#tab-discovery').evaluate('el=>el.scrollWidth <= el.clientWidth')
            page.screenshot(path=out/f'files-{width}.png', mask=[page.locator('#btn-copy-token')])
        page.route('**/discovery/url', lambda r: r.fulfill(status=400, json={'detail':'Link inválido'}))
        page.locator('#discovery-url-input').fill('https://example.org/' + 'a'*500)
        page.locator('#btn-discovery-url').click()
        expect(page.locator('.ds-status summary')).to_contain_text('Link inválido')
        page.locator('button.ds-row').last.click()
        expect(page.locator('#tab-files')).to_be_visible()
        browser.close()
