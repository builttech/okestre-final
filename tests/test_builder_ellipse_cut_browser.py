from playwright.sync_api import sync_playwright, expect
from okestre_desktop.builder import BuilderManager
import re


def test_ellipse_cut_preserves_curves_and_history(tmp_path):
    manager = BuilderManager(tmp_path, 'http://127.0.0.1:45678')
    try:
        ready = manager.start(1)
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel='msedge', headless=True)
            page = browser.new_page(viewport={'width': 1500, 'height': 1000})
            try:
                page.goto(ready['url'])
                expect(page.locator('[data-canvas-viewport]').first).to_be_visible(timeout=60000)
                api = ready['origin']+'/api/local/projects'
                pid = page.request.get(api).json()['projects'][0]['id']
                for _ in range(150):
                    if page.request.get(api+'/'+pid).json().get('project'):
                        break
                    page.wait_for_timeout(100)
                frame = next(f for f in page.frames if f.locator('[data-id="root"]').count())
                vp = frame.locator('[data-id="root"]').first.bounding_box()
                x, y = vp['x']+100, vp['y']+140
                page.keyboard.press('o')
                page.mouse.move(x,y)
                page.mouse.down()
                page.mouse.move(x+240,y+220,steps=12)
                page.mouse.up()
                path = frame.locator('svg[data-id] path').first
                expect(path).to_be_visible(timeout=15000)
                page.get_by_text('Ellipse',exact=True).first.click()
                box=path.bounding_box()
                page.mouse.dblclick(box['x']+box['width']/2,box['y']+box['height']/2,delay=100)
                anchors=frame.locator('[data-svg-editor-overlay] ellipse')
                expect(anchors.first).to_be_visible(timeout=10000)
                before=path.get_attribute('d')
                assert before.lower().endswith('z')
                # The final Bezier arc (left -> top) used to be inaccessible
                # to the regular segment hit tester.
                point=path.evaluate("""p => {
                    const q=p.getPointAtLength(p.getTotalLength()*0.875);
                    const s=new DOMPoint(q.x,q.y).matrixTransform(p.getScreenCTM());
                    return {x:s.x,y:s.y};
                }""")
                iframe_box=frame.frame_element().bounding_box()
                page.keyboard.down('Control')
                page.mouse.click(iframe_box['x']+point['x'],iframe_box['y']+point['y'])
                page.keyboard.up('Control')
                expect(frame.locator('[data-okestre-selected-segment]')).to_be_visible(timeout=5000)
                page.keyboard.press('Delete')
                page.wait_for_timeout(250)
                after=path.get_attribute('d')
                assert not after.lower().endswith('z')
                assert len(re.findall('[Cc]',after))==3
                numbers=lambda d: re.findall(r'-?\d+(?:\.\d+)?',d)
                page.keyboard.press('Control+z')
                page.wait_for_timeout(300)
                assert numbers(path.get_attribute('d'))==numbers(before)
                assert path.get_attribute('d').lower().endswith('z')
                page.keyboard.press('Control+Shift+z')
                page.wait_for_timeout(300)
                assert numbers(path.get_attribute('d'))==numbers(after)
                assert not path.get_attribute('d').lower().endswith('z')
                page.keyboard.press('Enter')
                for _ in range(100):
                    files=page.request.get(api+'/'+pid).json()['project']['files']
                    if re.search(r'd="M[^"\n]*C[^"\n]*"',files['app/page.client.tsx']) and not re.search(r'd="M[^"\n]*[Zz]"',files['app/page.client.tsx']):
                        break
                    page.wait_for_timeout(100)
                assert not re.search(r'd="M[^"\n]*[Zz]"',files['app/page.client.tsx'])
                page.locator('[data-tutorial="header-preview-button"]').click(force=True)
                origin=page.evaluate('window.__OKESTRE_BUILDER__.preview')
                for _ in range(100):
                    preview=next((f for f in page.frames if f.url.startswith(origin+'/')),None)
                    if preview:
                        break
                    page.wait_for_timeout(100)
                expect(preview.locator('svg[data-id] path').first).to_be_visible(timeout=15000)
                assert not preview.locator('svg[data-id] path').first.get_attribute('d').lower().endswith('z')
            finally:
                page.screenshot(path='outputs/builder-ellipse-cut-last.png')
                browser.close()
    finally:
        manager.close()
