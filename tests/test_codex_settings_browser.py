"""Account settings in the real local desktop Web shell; no real login or logout."""
import requests
from playwright.sync_api import sync_playwright, expect
from test_desktop import desktop

def test_codex_settings_flow(desktop):
    origin=desktop['origin']
    assert requests.post(origin+'/desktop/action',headers={'Origin':'https://untrusted.invalid'},json={'action':'codex_connect'}).status_code==403
    assert requests.post(origin+'/desktop/action',json={'action':'codex_status'}).status_code in (401,403,404)
    with sync_playwright() as p:
        browser=p.chromium.launch(channel='msedge',headless=True)
        page=browser.new_page(viewport={'width':1440,'height':950})
        page.goto(desktop['url'])
        page.wait_for_function("Boolean(window.okestreCodexAccount)")
        assert page.request.post(origin+'/desktop/action',data={'action':'codex_status'}).status==403
        # Real local diagnostic uses an empty, isolated Codex profile.
        result=page.request.post(origin+'/desktop/action',headers={'X-Desktop-Key':desktop['key']},data={'action':'codex_status'})
        assert result.ok,result.text()
        actual=result.json()['data']
        assert actual['status'] in ('disconnected','missing','error','different_auth'),actual
        state={'status':'missing'}
        calls=[]
        def simulate(route):
            action=route.request.post_data_json.get('action')
            if not action.startswith('codex_'):
                return route.continue_()
            calls.append(action)
            if action=='codex_connect': state['status']='pending'
            elif action=='codex_cancel': state['status']='disconnected'
            elif action=='codex_disconnect': state['status']='disconnected'
            route.fulfill(json={'ok':True,'data':dict(state)})
        page.route('**/desktop/action',simulate)
        page.evaluate('window.okestreCodexAccount.open()')
        panel=page.locator('#ok-ai-account')
        expect(panel).to_be_visible()
        expect(panel.get_by_text('CLI não encontrado',exact=True)).to_be_visible()
        expect(panel.get_by_text('npm install -g @openai/codex',exact=True)).to_be_visible()
        state['status']='disconnected'
        panel.get_by_role('button',name='Verificar conexão').click()
        expect(panel.get_by_role('button',name='Conectar Codex',exact=True)).to_be_visible()
        panel.get_by_role('button',name='Conectar Codex',exact=True).click()
        expect(panel.get_by_text('Aguardando login',exact=True)).to_be_visible()
        panel.get_by_role('button',name='Cancelar',exact=True).click()
        expect(panel.get_by_text('Não conectado',exact=True)).to_be_visible()
        panel.get_by_role('button',name='Conectar Codex',exact=True).click()
        expect(panel.get_by_text('Aguardando login',exact=True)).to_be_visible()
        state.update(status='connected',email='cliente@example.invalid',plan='plus')
        expect(panel.get_by_text('cliente@example.invalid',exact=True)).to_be_visible(timeout=10000)
        expect(panel.get_by_text('Plano: plus',exact=True)).to_be_visible()
        page.once('dialog',lambda dialog: dialog.accept())
        panel.get_by_role('button',name='Desconectar',exact=True).click()
        expect(panel.get_by_text('Não conectado',exact=True)).to_be_visible()
        assert calls.count('codex_connect')==2
        assert 'codex_disconnect' in calls
        browser.close()
