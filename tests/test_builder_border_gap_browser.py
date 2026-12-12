"""Dimensions presets through the real Builder inspector and standalone preview."""
import time
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
from okestre_desktop.builder import BuilderManager

def test_border_sides_and_gap_presets(tmp_path):
    manager=BuilderManager(tmp_path,'http://127.0.0.1:45678')
    try:
        ready=manager.start(1)
        with sync_playwright() as pw:
            browser=pw.chromium.launch(channel='msedge',headless=True)
            try:
                page=browser.new_page(viewport={'width':1600,'height':1000})
                errors=[]
                page.on('pageerror',lambda e:errors.append(str(e)))
                page.goto(ready['url'])
                expect(page.locator('[data-canvas-viewport]').first).to_be_visible(timeout=60000)
                base=ready['origin']+'/api/local/projects'
                pid=page.request.get(base).json()['projects'][0]['id'];url=base+'/'+pid
                for _ in range(100):
                    record=page.request.get(url).json()
                    if (record.get('project') or {}).get('files',{}).get('app/page.client.tsx'):break
                    time.sleep(.15)
                project=record['project']
                project['files']['app/page.client.tsx']='''"use client";
/** @canvas {"viewports":[{"id":"desktop","label":"Desktop","width":800,"isPrimary":true,"order":0}],"positions":{"desktop":{"x":0,"y":0}}} */
import React from 'react';
export default function Page(){return <main data-id="page-root"><div data-id="dimension-parent" data-name="Dimension Parent" style={{display:'flex',flexDirection:'row',position:'relative',width:'800px',height:'400px',gap:'10px',background:'#eee'}}><div data-id="dimension-card" data-name="Dimension Card" style={{position:'relative',display:'flex',gap:'var(--space-card)',width:'240px',height:'120px',border:'1px solid red',borderTopWidth:'2px',background:'#abc'}}>Card</div><div data-id="sibling" style={{width:'100px',height:'40px'}}>Sibling</div></div></main>;}'''
                project['files']['app/globals.css']=project['files']['app/globals.css'].replace(':root {', ':root {\n --space-card: 16px;\n --border-card-width: 4px;\n --border-card-style: solid;\n --border-card-color: #0000ff;\n --width-card: 240px;\n --width-half: 50%;\n --height-card: 120px;\n --height-vh: 20vh;\n',1)
                page.goto('about:blank');record=page.request.get(url).json()
                assert page.request.post(url,data={'project':project,'expectedRevision':record['revision']}).ok
                page.goto(ready['origin']+'/builder/'+pid)
                expect(page.locator('[data-canvas-viewport]').first).to_be_visible(timeout=60000)
                for _ in range(120):
                    sandbox=next((f for f in page.frames if f.locator('[data-id="dimension-card"]').count()),None)
                    if sandbox:break
                    page.wait_for_timeout(200)
                assert sandbox
                if not page.locator('[data-layer-node-id="dimension-card"]').count():
                    page.locator('[data-layer-node-id="dimension-parent"]').locator('button').first.click()
                page.locator('[data-layer-node-id="dimension-card"]').click()
                card=sandbox.locator('[data-id="dimension-card"]')
                expect(page.locator('[data-gap-preset="gap"]')).to_contain_text('Card')
                expect(card).to_have_css('gap','16px')
                page.get_by_role('button',name='Mixed',exact=False).click()
                def bind_side(label):
                    page.locator('[data-tool-popup]').get_by_title(label,exact=True).click()
                    page.get_by_text('Presets',exact=True).last.hover()
                    page.get_by_role('button',name='Card',exact=True).click()
                    expect(page.locator(f'[data-border-side-preset="{label}"]')).to_contain_text('Card')
                bind_side('Top')
                expect(card).to_have_css('border-top-width','4px')
                expect(card).to_have_css('border-right-width','1px')
                expect(card).to_have_css('border-top-color','rgb(0, 0, 255)')
                page.get_by_role('button',name='Overlay',exact=True).click()
                bind_side('Left')
                for _ in range(60):
                    widths=card.evaluate("e=>({top:getComputedStyle(e,'::after').borderTopWidth,left:getComputedStyle(e,'::after').borderLeftWidth})")
                    if widths=={'top':'4px','left':'4px'}:break
                    page.wait_for_timeout(200)
                assert widths=={'top':'4px','left':'4px'},widths
                page.get_by_role('button',name='Desvincular preset da borda Top',exact=True).click()
                expect(page.locator('[data-border-side-preset="Top"]')).to_have_count(0)
                expect(page.locator('[data-border-side-preset="Left"]')).to_be_visible()
                page.screenshot(path='outputs/builder-border-gap-presets.png')
                page.keyboard.press('Escape')
                page.get_by_role('button',name='Desvincular preset de Gap',exact=True).click()
                expect(card).to_have_css('gap','16px')
                expect(page.locator('[data-gap-preset="gap"]')).to_have_count(0)
                for _ in range(100):
                    saved=page.request.get(url).json()['project']['files']['app/page.client.tsx']
                    if 'var(--border-card-width)' in saved:break
                    page.wait_for_timeout(200)
                assert 'var(--border-card-width)' in saved
                page.wait_for_timeout(500)
                page.reload();expect(page.locator('[data-canvas-viewport]').first).to_be_visible(timeout=60000)
                if not page.locator('[data-layer-node-id="dimension-card"]').count():
                    page.locator('[data-layer-node-id="dimension-parent"]').locator('button').first.click()
                page.locator('[data-layer-node-id="dimension-card"]').click()
                page.get_by_role('button',name='Mixed',exact=False).click()
                expect(page.locator('[data-border-side-preset="Left"]')).to_be_visible()
                expect(page.locator('[data-border-side-preset="Top"]')).to_have_count(0)
                page.keyboard.press('Escape')
                page.locator('[data-tutorial="header-preview-button"]').click(force=True)
                origin=page.evaluate('window.__OKESTRE_BUILDER__.preview')
                for _ in range(120):
                    preview=next((f for f in page.frames if f.url.startswith(origin+'/') and f.locator('[data-id="dimension-card"]').count()),None)
                    if preview:break
                    page.wait_for_timeout(250)
                assert preview
                pc=preview.locator('[data-id="dimension-card"]')
                expect(pc).to_have_css('gap','16px')
                assert pc.evaluate("e=>getComputedStyle(e,'::after').borderLeftWidth")=='4px'
                assert not errors,errors
            finally:browser.close()
    finally:manager.close()
