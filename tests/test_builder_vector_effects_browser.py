"""Vector inspector reuses native effects; authored effects reach preview."""
import json
from playwright.sync_api import sync_playwright, expect
from okestre_desktop.builder import BuilderManager

def test_vector_effects(tmp_path):
    manager=BuilderManager(tmp_path,'http://127.0.0.1:45678')
    try:
        ready=manager.start(1)
        with sync_playwright() as pw:
            browser=pw.chromium.launch(channel='msedge',headless=True)
            page=browser.new_page(viewport={'width':1600,'height':1000})
            try:
                page.goto(ready['url'])
                expect(page.locator('[data-canvas-viewport]').first).to_be_visible(timeout=60000)
                base=ready['origin']+'/api/local/projects'
                pid=page.request.get(base).json()['projects'][0]['id'];url=base+'/'+pid
                for _ in range(100):
                    record=page.request.get(url).json()
                    if (record.get('project') or {}).get('files',{}).get('app/page.client.tsx'):break
                    page.wait_for_timeout(200)
                project=record['project']
                paths={'Square':'M0 0L100 0L100 100L0 100Z','Ellipse':'M50 0C0 0 0 100 50 100C100 100 100 0 50 0Z','Triangle':'M50 0L100 100L0 100Z','Path':'M0 0C20 80 80 20 100 100','Sketch':'M0 0L100 100'}
                shapes=[]
                for i,(name,d) in enumerate(paths.items()):
                    sketch=' data-sketch="true"' if name=='Sketch' else ''
                    shapes.append(f'<svg data-id="vec-{i}" data-name="{name}"{sketch} viewBox="0 0 100 100" style={{{{position:"absolute",left:"{40+i*130}px",top:"100px",width:"100px",height:"100px",overflow:"visible"}}}}><path d="{d}" fill="none" stroke="#333" strokeWidth="3"/></svg>')
                project['files']['app/page.client.tsx']="""'use client';
/** @canvas {"viewports":[{"id":"desktop","label":"Desktop","width":800,"isPrimary":true,"order":0}],"positions":{"desktop":{"x":0,"y":0}}} */
import React from 'react';
export default function Page(){return <div data-id="root" style={{position:'relative',width:'800px',height:'800px'}}>
"""+''.join(shapes)+"</div>;}"
                page.goto('about:blank');record=page.request.get(url).json()
                assert page.request.post(url,data={'project':project,'expectedRevision':record['revision']}).ok
                page.goto(ready['origin']+'/builder/'+pid)
                expect(page.locator('[data-canvas-viewport]').first).to_be_visible(timeout=60000)
                for _ in range(120):
                    frame=next((f for f in page.frames if f.locator('[data-id="vec-0"]').count()),None)
                    if frame:break
                    page.wait_for_timeout(250)
                assert frame
                inspector=page.locator('[data-properties-panel]')
                for i,name in enumerate(paths):
                    page.get_by_text(name,exact=True).first.click()
                    expect(inspector.get_by_text('Transform',exact=True)).to_be_visible()
                    expect(inspector.get_by_text('Filter',exact=True)).to_be_visible()
                    add=inspector.get_by_title('Add animation effect')
                    expect(add).to_be_visible()
                    add.click()
                    expect(page.get_by_text('Hover',exact=True).last).to_be_visible()
                    if name=='Sketch':expect(page.get_by_text('Draw',exact=True)).to_be_visible()
                    add.click(force=True)
                page.get_by_text('Square',exact=True).first.click()
                row=inspector.get_by_text('Transform',exact=True).locator('xpath=ancestor::div[@data-tool-row][1]')
                row.get_by_text('Add',exact=True).click()
                skew=page.get_by_text('Skew',exact=True).last.locator("xpath=ancestor::div[contains(@class,'justify-between')][1]").locator('input').first
                skew.fill('15');skew.press('Enter')
                expect(frame.locator('[data-id="vec-0"]')).not_to_have_css('transform','none')
                page.keyboard.press('Escape')
                page.get_by_text('Triangle',exact=True).first.click()
                inspector.get_by_title('Add animation effect').click()
                page.get_by_text('Hover',exact=True).last.click()
                for _ in range(100):
                    stored=page.request.get(url).json()['project']['files']['app/page.client.tsx']
                    if 'whileHover' in stored:break
                    page.wait_for_timeout(100)
                assert 'whileHover' in stored and 'motion.svg' in stored,stored
                page.keyboard.press('Escape')
                page.get_by_text('Ellipse',exact=True).first.click()
                panel=page.get_by_test_id('element-effects-panel')
                panel.get_by_label('Ativar movimento e superfícies',exact=True).check()
                panel.get_by_label('Preset de interação',exact=True).select_option('magnetic')
                expect(panel.get_by_label('Efeito de superfície',exact=True)).to_have_count(0)
                row=inspector.get_by_text('Filter',exact=True).locator('xpath=ancestor::div[@data-tool-row][1]')
                row.get_by_text('Add',exact=True).click()
                blur=page.get_by_text('Blur',exact=True).last.locator("xpath=ancestor::div[contains(@class,'justify-between')][1]").locator('input').last
                blur.fill('4');blur.press('Enter')
                expect(frame.locator('[data-id="vec-1"]')).to_have_css('filter','blur(4px)')
                page.keyboard.press('Escape')
                for _ in range(100):
                    stored=page.request.get(url).json()['project']['files']['app/page.client.tsx']
                    if 'blur(4px)' in stored and 'data-okestre-effects' in stored:break
                    page.wait_for_timeout(200)
                assert 'blur(4px)' in stored and 'data-okestre-effects' in stored,stored
                page.locator('[data-tutorial="header-preview-button"]').click(force=True)
                origin=page.evaluate('window.__OKESTRE_BUILDER__.preview')
                for _ in range(120):
                    preview=next((f for f in page.frames if f.url.startswith(origin+'/') and f.locator('[data-id="vec-1"]').count()),None)
                    if preview:break
                    page.wait_for_timeout(250)
                assert preview
                shape=preview.locator('[data-id="vec-1"]')
                expect(shape).to_have_css('filter','blur(4px)')
                # Hit the painted contour rather than the unfilled SVG center.
                shape.hover(position={'x':50,'y':2},force=True)
                preview.wait_for_function("Math.abs(parseFloat(document.querySelector('[data-id=vec-1]').style.translate))>0.5 || Math.abs(parseFloat(document.querySelector('[data-id=vec-1]').style.translate.split(' ')[1]))>0.5")
                expect(preview.locator('[data-id="vec-0"]')).not_to_have_css('transform','none')
                tri=preview.locator('[data-id="vec-2"]')
                tri.hover(position={'x':50,'y':2},force=True)
                preview.wait_for_function("getComputedStyle(document.querySelector('[data-id=vec-2]')).transform !== 'none'")
            finally:
                page.screenshot(path='outputs/builder-vector-effects-last.png')
                browser.close()
    finally:manager.close()
