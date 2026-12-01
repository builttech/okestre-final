from pathlib import Path
from playwright.sync_api import expect, sync_playwright
from test_desktop import desktop


def test_update_panel_download_ready_and_retry(desktop):
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='msedge', headless=True)
        page = browser.new_page(viewport={'width': 1440, 'height': 950})
        page.goto(desktop['url'])
        page.wait_for_function("typeof state !== 'undefined' && state.apiKey")
        page.evaluate('''() => {
          window.updateState = {status:'idle',currentVersion:'1.2.0',percent:0,message:'Verificação automática ativada.'};
          window.okestreUpdates = {
            getState: async () => window.updateState,
            subscribe: callback => { window.emitUpdate = state => { window.updateState = state; callback(state); }; },
            check: async () => { window.checked = true; return {status:'current',currentVersion:'1.2.0',message:'Você está usando a versão mais recente.'}; },
            install: async () => { window.installRequested = true; return {status:'installing',currentVersion:'1.2.0',message:'Encerrando o backend…'}; }
          };
        }''')
        page.add_script_tag(path=str(Path('electron/update-ui.js').resolve()))
        page.locator('#desktop-update-button').click()
        page.get_by_role('button', name='Verificar atualizações', exact=True).click()
        expect(page.locator('#desktop-update-message')).to_contain_text('mais recente')
        assert page.evaluate('window.checked')
        page.evaluate("window.emitUpdate({status:'downloading',currentVersion:'1.2.0',version:'1.3.0',percent:37,message:'Baixando em segundo plano.'})")
        expect(page.locator('#desktop-update-label')).to_have_text('Baixando 37%')
        expect(page.locator('#desktop-update-action')).to_be_disabled()
        assert page.locator('#desktop-update-progress').get_attribute('value') == '37'
        page.locator('#desktop-update-button').click()
        page.evaluate("window.emitUpdate({status:'ready',currentVersion:'1.2.0',version:'1.3.0',percent:100,message:'Atualização pronta. Salve seus arquivos antes de reiniciar.'})")
        expect(page.locator('#desktop-update-panel')).to_be_visible()
        expect(page.get_by_role('button', name='Reiniciar e atualizar', exact=True)).to_be_enabled()
        output = Path('outputs/update-review'); output.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=str(output / 'update-ready.png'))
        page.keyboard.press('Escape')
        expect(page.locator('#desktop-update-panel')).to_be_hidden()
        page.locator('#desktop-update-button').click()
        page.get_by_role('button', name='Reiniciar e atualizar', exact=True).click()
        assert page.evaluate('window.installRequested')
        page.evaluate("window.emitUpdate({status:'error',currentVersion:'1.2.0',message:'Não foi possível atualizar.'})")
        page.get_by_role('button', name='Tentar novamente').click()
        expect(page.locator('#desktop-update-message')).to_contain_text('mais recente')
        browser.close()
