"""Dimensions presets through the real Builder inspector and standalone preview."""
import time
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
from okestre_desktop.builder import BuilderManager

def test_dimension_presets_canvas_save_preview(tmp_path):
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
export default function Page(){return <main data-id="page-root"><div data-id="dimension-parent" data-name="Dimension Parent" style={{display:'flex',flexDirection:'row',position:'relative',width:'800px',height:'400px',gap:'10px',background:'#eee'}}><div data-id="dimension-card" data-name="Dimension Card" style={{position:'relative',flex:'1 0 0px',height:'80px',background:'#abc'}}>Card</div><div data-id="sibling" style={{width:'100px',height:'40px'}}>Sibling</div></div></main>;}'''
                project['files']['app/globals.css']=project['files']['app/globals.css'].replace(':root {', ':root {\n --width-card: 240px;\n --width-half: 50%;\n --height-card: 120px;\n --height-vh: 20vh;\n',1)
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
                def apply_preset(axis,label):
                    page.locator(f'[data-dimension-row="{axis}"]').get_by_title(axis.title(),exact=True).click()
                    page.get_by_text('Presets',exact=True).last.hover()
                    page.get_by_role('button',name=label,exact=True).click()
                expect(page.get_by_label('Preset width',exact=True)).to_have_count(0)
                apply_preset('width','Card');apply_preset('height','Card')
                card=sandbox.locator('[data-id="dimension-card"]')
                expect(card).to_have_css('width','240px',timeout=15000)
                expect(card).to_have_css('height','120px')
                expect(page.locator('[data-dimension-preset="width"]')).to_contain_text('Card')
                apply_preset('width','Half')
                expect(card).to_have_css('width','400px')
                expect(page.locator('[data-dimension-preset="width"]')).to_contain_text('Half')
                page.locator('[data-tutorial="presets-button"]').dispatch_event('click')
                page.get_by_text('Half',exact=True).first.click()
                editor=page.locator('[data-tool-popup] input').first
                editor.fill('60');editor.press('Enter')
                expect(card).to_have_css('width','480px',timeout=15000)
                page.keyboard.press('Escape')
                page.get_by_title('Create new width preset',exact=True).click()
                page.get_by_text('New Width',exact=True).click()
                name=page.get_by_placeholder('New width name...',exact=True)
                name.fill('Wide');name.press('Enter')
                expect(page.get_by_text('Wide',exact=True).first).to_be_visible(timeout=15000)
                page.keyboard.press('Escape')
                apply_preset('width','Card')
                expect(page.locator('[data-dimension-preset="width"]')).to_contain_text('Card')
                expect(card).to_have_css('width','240px')
                page.get_by_role('button',name='Desvincular preset de Width',exact=True).click()
                expect(page.locator('[data-dimension-row="width"] input').first).to_have_value('240')
                expect(card).to_have_css('width','240px')
                page.locator('[data-dimension-row="width"]').get_by_title('Width',exact=True).click()
                page.get_by_text('Presets',exact=True).last.hover()
                page.get_by_role('button',name='Create width preset',exact=True).click()
                page.get_by_placeholder('Preset name',exact=True).fill('Native Card')
                page.get_by_role('button',name='Save & Apply',exact=True).click()
                expect(card).to_have_css('width','240px')
                apply_preset('width','Card')
                apply_preset('height','Vh')
                expect(card).not_to_have_css('height','120px')
                apply_preset('height','Card')
                for _ in range(100):
                    saved=page.request.get(url).json()['project']['files']
                    if 'var(--width-card)' in saved['app/page.client.tsx'] and 'var(--height-card)' in saved['app/page.client.tsx']:break
                    page.wait_for_timeout(200)
                assert 'var(--width-card)' in saved['app/page.client.tsx']
                assert 'var(--height-card)' in saved['app/page.client.tsx']
                page.screenshot(path='outputs/builder-dimensions-presets.png')
                page.reload();expect(page.locator('[data-canvas-viewport]').first).to_be_visible(timeout=60000)
                if not page.locator('[data-layer-node-id="dimension-card"]').count():
                    page.locator('[data-layer-node-id="dimension-parent"]').locator('button').first.click()
                page.locator('[data-layer-node-id="dimension-card"]').click()
                expect(page.locator('[data-dimension-preset="width"]')).to_contain_text('Card')
                page.locator('[data-tutorial="header-preview-button"]').click(force=True)
                origin=page.evaluate('window.__OKESTRE_BUILDER__.preview')
                for _ in range(120):
                    preview=next((f for f in page.frames if f.url.startswith(origin+'/') and f.locator('[data-id="dimension-card"]').count()),None)
                    if preview:break
                    page.wait_for_timeout(250)
                assert preview
                expect(preview.locator('[data-id="dimension-card"]')).to_have_css('width','240px',timeout=20000)
                expect(preview.locator('[data-id="dimension-card"]')).to_have_css('height','120px')
                assert not errors,errors
            finally:browser.close()
    finally:manager.close()





