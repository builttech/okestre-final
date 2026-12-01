"""Padding inspector layout in the compiled editor, isolated from user projects."""
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from okestre_desktop.builder import BuilderManager


def test_padding_modes_layout(tmp_path):
    manager = BuilderManager(tmp_path, 'http://127.0.0.1:45678')
    try:
        ready = manager.start(1)
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel='msedge', headless=True)
            page = browser.new_page(viewport={'width':1400,'height':900})
            page.goto(ready['url'])
            expect(page.locator('[data-canvas-viewport]').first).to_be_visible(timeout=60000)
            for _ in range(100):
                canvas = next((f for f in page.frames if f.locator('[data-id]').count()), None)
                if canvas:
                    break
                page.wait_for_timeout(200)
            assert canvas
            page.get_by_text('Desktop', exact=True).first.click()
            page.get_by_role('button',name='Add Layout',exact=True).click()
            control = page.locator('[data-okestre-spacing="padding"]').first
            expect(control).to_be_visible(timeout=15000)
            assert control.get_by_role('textbox').count()==2
            control.get_by_role('button',name='Padding individual',exact=True).click()
            assert control.get_by_role('textbox').count()==4
            top=control.get_by_role('textbox',name='Padding Superior',exact=True)
            left=control.get_by_role('textbox',name='Padding Esquerda',exact=True)
            assert top.bounding_box()['width']>20
            assert abs(top.bounding_box()['y']-left.bounding_box()['y'])<2
            top.fill('24')
            top.press('Enter')
            expect(top).to_have_value('24')
            top.fill('48')
            top.press('Escape')
            expect(top).to_have_value('24')
            top.hover()
            control.get_by_role('button',name='Aplicar preset Superior').click()
            page.keyboard.press('Escape')
            control.scroll_into_view_if_needed()
            for theme in ['dark','light']:
                page.evaluate("""theme=>{
                    const root=document.documentElement;
                    root.dataset.okestreTheme=theme;root.dataset.okestrePalette='true';
                    root.classList.toggle('dark',theme==='dark');
                    const values=theme==='dark'?['#181818','#202020','#282828','#333333','#363636','#f3f3f3','#a5a5a5']:['#f7f7f7','#ffffff','#eeeeee','#dddddd','#d5d5d5','#171717','#626262'];
                    ['bg','panel','hover','active','border','text','muted'].forEach((key,i)=>root.style.setProperty('--shell-'+key,values[i]));
                    root.style.setProperty('--shell-font','Arial, sans-serif');
                }""",theme)
                target=Path(__file__).resolve().parents[1]/'outputs'/f'builder-padding-{theme}.png'
                page.screenshot(path=str(target))
            browser.close()
    finally:
        manager.close()
