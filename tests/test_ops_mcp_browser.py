from test_desktop import desktop
from playwright.sync_api import sync_playwright, expect


def test_shard_connection_ui_keeps_ssh_and_protects_key(desktop):
    with sync_playwright() as p:
        browser=p.chromium.launch(channel='msedge',headless=True)
        page=browser.new_page(viewport={'width':1440,'height':1000})
        try:
            page.goto(desktop['url']);page.wait_for_function("typeof state!=='undefined' && Boolean(state.apiKey)")
            page.locator('#project-selector').select_option(label='Demo')
            page.locator('[data-tab="tab-ops-infra"]').click()
            expect(page.locator('#ops-vm-host')).to_be_visible()
            page.locator('#ops-vm-host').fill('example.invalid')
            page.locator('#ops-connection-type').select_option('mcp')
            expect(page.locator('#ops-vm-host')).not_to_be_visible()
            page.route('**/shard-mcp/test',lambda route:route.fulfill(json={'connected':True,'count':1,'tools':[{'name':'list_apps','description':'Lista de aplicativos'}]}))
            expect(page.locator('[data-ops-flow-tab="deploy"]')).not_to_be_visible()
            expect(page.locator('.ops-infra-side')).not_to_be_visible()
            page.locator('#ops-mcp-key').fill('test-secret-not-real')
            page.locator('#ops-mcp-test').click()
            expect(page.locator('#ops-mcp-status')).to_contain_text('Conectado')
            expect(page.locator('#ops-mcp-tools')).to_contain_text('list_apps')
            expect(page.locator('#ops-mcp-key')).to_have_value('')
            saved=next((desktop['home']/'server/ops-mcp').glob('*.json')).read_text()
            assert 'test-secret-not-real' not in saved and 'fernet:' in saved
            project=page.evaluate('state.activeProjectId');headers=page.evaluate('getHeaders()')
            url=desktop['origin']+f'/api/projects/{project}/ops-infra/shard-mcp'
            result=page.request.get(url,headers=headers).json()
            assert result['has_key'] and 'key' not in result
            assert page.request.get(url).status in (401,403)
            page.locator('#ops-mcp-ai').check()
            page.locator('#ops-mcp-save-ai').click()
            expect(page.locator('#ops-mcp-status')).to_have_text('Configuração do projeto salva.')
            assert page.request.get(url,headers=headers).json()['allow_ai']
            page.reload()
            page.wait_for_function("typeof state!=='undefined' && Boolean(state.apiKey)")
            page.locator('#project-selector').select_option(label='Demo')
            page.locator('[data-tab="tab-ops-infra"]').click()
            expect(page.locator('#ops-connection-type')).to_have_value('mcp')
            expect(page.locator('#ops-mcp-ai')).to_be_checked()
            expect(page.locator('[data-ops-flow-tab="deploy"]')).not_to_be_visible()
            page.locator('#ops-connection-type').select_option('ssh')
            expect(page.locator('#ops-vm-host')).to_be_visible()
            expect(page.locator('[data-ops-flow-tab="deploy"]')).to_be_visible()
            page.locator('#ops-connection-type').select_option('mcp')
            page.once('dialog',lambda dialog:dialog.accept())
            page.locator('#ops-mcp-remove').click()
            expect(page.locator('#ops-mcp-status')).to_have_text('Chave removida deste computador.')
            assert not page.request.get(url,headers=headers).json()['has_key']
        finally:
            browser.close()
