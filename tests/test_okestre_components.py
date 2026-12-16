"""Native shared controls exercised in a disposable workspace."""
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from test_desktop import desktop

def test_workspace_components(desktop):
    out=Path('outputs/ui-foundations/components')
    out.mkdir(exist_ok=True,parents=True)
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel='msedge',headless=True)
        page=browser.new_page(viewport={'width':1280,'height':720})
        page.set_default_timeout(7000)
        errors=[]
        page.on('pageerror',lambda exc:errors.append(str(exc)))
        page.goto(desktop['url'],wait_until='domcontentloaded')
        page.wait_for_function("typeof state!=='undefined' && Boolean(state.apiKey)")
        page.locator('#project-selector').select_option(label='Demo')
        for theme in ('dark','light'):
            page.evaluate('t=>gitideTheme.apply(t)',theme)
            rail=page.locator('.ok-activity-button[data-ok-tip]').first
            tip=page.locator('.ok-tip')
            rail.hover()
            expect(tip).to_be_visible()
            expect(tip).to_have_text(rail.get_attribute('aria-label'))
            page.keyboard.press('Escape')
            expect(tip).to_be_hidden()
            page.mouse.move(400,30)
            page.keyboard.press('Tab')
            rail.focus()
            expect(tip).to_be_visible()
            page.locator('#btn-new-workspace-file').click()
            expect(tip).to_be_hidden()
            field=page.locator('#workspace-new-file-path')
            expect(field).to_be_visible()
            field.fill('ui-sample.txt')
            expect(field).to_have_css('border-radius','8px')
            page.screenshot(path=out/f'{theme}-file.png')
            page.locator('.workspace-new-file-close.ok-button.btn-secondary').click()
            expect(field).to_be_hidden()
            for variant in ('danger','info'):
                page.evaluate("v=>{window.review=gitideConfirm({title:'Revisar alterações',message:'Amostra visual do projeto Demo.',variant:v})}",variant)
                button=page.locator('#btn-confirm-ok')
                expect(button).to_have_css('background-color','rgb(218, 30, 40)' if variant=='danger' else 'rgb(15, 98, 254)')
                page.screenshot(path=out/f'{theme}-{variant}.png')
                page.locator('#btn-confirm-cancel').click()
                assert page.evaluate('window.review') is False
            page.evaluate("()=>gitideNotify({message:'Alterações salvas.',variant:'success',duration:0})")
            toast=page.locator('.ok-toast.gitide-toast-success').last
            expect(toast).to_be_visible()
            expect(toast).to_have_css('border-left-width','3px')
            toast.locator('button').click()
            expect(toast).to_be_hidden()
        assert not (desktop['project']/'ui-sample.txt').exists()
        assert not errors, errors
        browser.close()
