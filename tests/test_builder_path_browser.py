from playwright.sync_api import sync_playwright, expect
from okestre_desktop.builder import BuilderManager
import re

def test_path_draw_edit_preview(tmp_path):
    manager=BuilderManager(tmp_path,'http://127.0.0.1:45678')
    try:
        ready=manager.start(1)
        with sync_playwright() as pw:
            browser=pw.chromium.launch(channel='msedge',headless=True)
            page=browser.new_page(viewport={'width':1500,'height':1000})
            try:
                page.goto(ready['url'])
                expect(page.locator('[data-canvas-viewport]').first).to_be_visible(timeout=60000)
                api=ready['origin']+'/api/local/projects';pid=page.request.get(api).json()['projects'][0]['id']
                for _ in range(150):
                    if page.request.get(api+'/'+pid).json().get('project'):break
                    page.wait_for_timeout(100)
                frame=next(f for f in page.frames if f.locator('[data-id="root"]').count())
                vp=frame.locator('[data-id="root"]').first.bounding_box()
                page.keyboard.press('p')
                x=vp['x']+100;y=vp['y']+140
                page.mouse.click(x,y)
                page.wait_for_timeout(1000)
                page.mouse.click(x+120,y+100)
                page.mouse.move(x+240,y);page.mouse.down();page.mouse.move(x+280,y+50,steps=12);page.mouse.up()
                page.keyboard.press('Enter');page.wait_for_timeout(1000)
                page.screenshot(path='outputs/builder-path-diagnostic.png')
                api=ready['origin']+'/api/local/projects';pid=page.request.get(api).json()['projects'][0]['id']
                for _ in range(100):
                    files=page.request.get(api+'/'+pid).json()['project']['files']
                    if re.search(r'd="M[^"\n]*C',files['app/page.client.tsx']):break
                    page.wait_for_timeout(100)
                assert '<path' in files['app/page.client.tsx']
                assert 'data-canvas-node' not in files['app/page.client.tsx']
                page.get_by_text('Path',exact=True).first.click()
                page.mouse.dblclick(x+60,y+50,delay=100)
                anchors=frame.locator('[data-svg-editor-overlay] ellipse')
                expect(anchors.first).to_be_visible(timeout=10000)
                path=frame.locator('svg[data-id] path').first
                before=path.get_attribute('d')
                anchor=anchors.first.bounding_box()
                ax=anchor['x']+anchor['width']/2;ay=anchor['y']+anchor['height']/2
                page.mouse.move(ax,ay);page.mouse.down();page.mouse.move(ax+25,ay-20,steps=10);page.mouse.up()
                changed=path.get_attribute('d');assert changed!=before
                print('before',before,'changed',changed,'focus',frame.evaluate('document.hasFocus()'), 'active',frame.evaluate('document.activeElement?.tagName'))
                page.on('pageerror',lambda error:print('PAGE ERROR',error))
                page.keyboard.press('Control+z');page.wait_for_timeout(500)
                print('undo',path.get_attribute('d'),'overlay',anchors.count())
                numbers=lambda d:re.findall(r'-?\d+(?:\.\d+)?',d)
                assert numbers(path.get_attribute('d'))==numbers(before)
                assert not path.get_attribute('d').lower().endswith('z')
                page.keyboard.press('Control+Shift+z');page.wait_for_timeout(150)
                assert numbers(path.get_attribute('d'))==numbers(changed)
                page.keyboard.press('Enter');page.wait_for_timeout(600)
                page.locator('[data-tutorial="header-preview-button"]').click(force=True)
                origin=page.evaluate('window.__OKESTRE_BUILDER__.preview')
                for _ in range(100):
                    frame=next((f for f in page.frames if f.url.startswith(origin+'/')),None)
                    if frame:break
                    page.wait_for_timeout(100)
                expect(frame.locator('svg[data-id] path').first).to_be_visible(timeout=15000)
            finally:
                page.screenshot(path='outputs/builder-path-last.png')
                browser.close()
    finally:manager.close()
