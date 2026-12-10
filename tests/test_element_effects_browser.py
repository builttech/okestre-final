from pathlib import Path
from playwright.sync_api import sync_playwright, expect

ROOT=Path(__file__).resolve().parents[1]

def test_manual_element_effects_preserve_actions_and_cleanup():
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel='msedge',headless=True)
        try:
            page=browser.new_page(viewport={'width':1000,'height':800})
            page.set_content('''<style>body{padding:100px;background:#111;color:white}#card{position:relative;width:300px;height:180px;border-radius:20px;background:#333}button{width:140px;height:50px}</style><div id="card"><button onclick="this.dataset.count=String(Number(this.dataset.count||0)+1)"><span>Enviar</span></button><input value="Preservado"></div>''')
            page.evaluate("""async source=>{const m=await import(URL.createObjectURL(new Blob([source],{type:'text/javascript'})));window.fx=m;document.querySelector('#card').setAttribute(m.FX_ATTRIBUTE,JSON.stringify({...m.defaults,magnet:15,tilt:8,press:.9,surface:'waves'}));window.stopFx=m.startElementEffects(document)}""",(ROOT/'builder/element-effects-runtime.js').read_text(encoding='utf-8'))
            card=page.locator('#card')
            expect(card.locator('canvas')).to_have_count(1)
            card.hover(position={'x':270,'y':150})
            page.wait_for_function("parseFloat(document.querySelector('#card').style.translate)>1")
            page.get_by_role('button',name='Enviar').click()
            expect(page.get_by_role('button',name='Enviar')).to_have_attribute('data-count','1')
            expect(page.locator('input')).to_have_value('Preservado')
            assert page.evaluate("!!document.querySelector('canvas').getContext('webgl')")
            page.emulate_media(reduced_motion='reduce')
            expect(card).to_have_css('translate','0px')
            page.emulate_media(reduced_motion='no-preference')
            page.evaluate("document.querySelector('#card').setAttribute(fx.FX_ATTRIBUTE,JSON.stringify({...fx.defaults,drag:'x',limit:45}))")
            page.wait_for_timeout(100)
            box=card.bounding_box();page.mouse.move(box['x']+200,box['y']+130);page.mouse.down();page.mouse.move(box['x']+350,box['y']+130,steps=10);page.mouse.up();page.wait_for_timeout(300)
            assert abs(page.evaluate("parseFloat(document.querySelector('#card').style.translate)"))<=45
            page.evaluate("document.querySelector('#card').removeAttribute(fx.FX_ATTRIBUTE)")
            expect(card.locator('canvas')).to_have_count(0)
            assert page.evaluate("document.querySelector('#card').style.translate")==''
            page.evaluate('stopFx()')
            page.get_by_role('button',name='Enviar').click()
            expect(page.get_by_role('button',name='Enviar')).to_have_attribute('data-count','2')
        finally:browser.close()
