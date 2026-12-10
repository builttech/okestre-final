from playwright.sync_api import sync_playwright, expect
from okestre_desktop.builder import BuilderManager
import re

def test_horizontal_path_history(tmp_path):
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
                page.wait_for_timeout(800)
                page.mouse.click(x+120,y)
                page.mouse.click(x+240,y)
                path=frame.locator('svg[data-id] path').first
                anchors=frame.locator('[data-svg-editor-overlay] ellipse')
                expect(anchors).to_have_count(3)
                before=path.get_attribute('d')
                page.mouse.move(x+290,y+20,steps=8)
                assert path.get_attribute('d')==before
                page.keyboard.press('Control+z')
                expect(anchors).to_have_count(2)
                page.keyboard.press('Control+y')
                expect(anchors).to_have_count(3)
                page.keyboard.press('Control+z')
                expect(anchors).to_have_count(2)
                page.mouse.click(x+240,y+40)
                expect(anchors).to_have_count(3)
                page.keyboard.press('Enter')
                page.wait_for_timeout(1000)
                page.get_by_text('Path',exact=True).first.click()
                wrapper=path.locator('xpath=..')
                box=wrapper.bounding_box()
                print('reopen',box,path.get_attribute('d'),wrapper.get_attribute('viewBox'),wrapper.get_attribute('style'))
                page.mouse.dblclick(box['x']+box['width']/2,box['y']+box['height']/2,delay=100)
                expect(anchors).to_have_count(3)
                before=path.get_attribute('d')
                a=anchors.last.bounding_box()
                b=anchors.first.bounding_box()
                ax=a['x']+a['width']/2;ay=a['y']+a['height']/2
                by=b['y']+b['height']/2
                page.mouse.move(ax,ay);page.mouse.down();page.mouse.move(ax,by,steps=10);page.mouse.up()
                changed=path.get_attribute('d')
                assert changed!=before
                wrapper=path.locator('xpath=..')
                print('aligned',changed,wrapper.get_attribute('viewBox'),wrapper.get_attribute('style'))
                assert all(float(v)>0 for v in wrapper.get_attribute('viewBox').split()[2:])
                assert wrapper.bounding_box()['height']>0
                expect(path).to_be_visible()
                page.keyboard.press('Control+z')
                page.wait_for_timeout(200)
                numbers=lambda d:re.findall(r'-?\d+(?:\.\d+)?',d)
                assert numbers(path.get_attribute('d'))==numbers(before)
                page.keyboard.press('Control+y')
                page.wait_for_timeout(200)
                assert numbers(path.get_attribute('d'))==numbers(changed)
                page.keyboard.press('Enter')
                page.wait_for_timeout(800)
                expect(path).to_be_visible()
                page.locator('[data-tutorial="header-preview-button"]').click(force=True)
                origin=page.evaluate('window.__OKESTRE_BUILDER__.preview')
                for _ in range(100):
                    preview=next((f for f in page.frames if f.url.startswith(origin+'/') and f.locator('svg[data-id] path').count()),None)
                    if preview:break
                    page.wait_for_timeout(100)
                assert preview
                expect(preview.locator('svg[data-id] path').first).to_be_visible(timeout=15000)
            finally:
                page.screenshot(path='outputs/builder-path-horizontal-last.png')
                browser.close()
    finally:manager.close()
