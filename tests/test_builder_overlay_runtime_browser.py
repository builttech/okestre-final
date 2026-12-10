"""Native overlay menu choices and viewport bounds."""
import time
import pytest
from playwright.sync_api import sync_playwright, expect
from okestre_desktop.builder import BuilderManager

@pytest.mark.parametrize('kind',['Dropdown nativo','Modal nativo','Direita'])
def test_native_overlay_runtime(tmp_path,kind):
    manager=BuilderManager(tmp_path,'http://127.0.0.1:45678')
    try:
        ready=manager.start(1)
        with sync_playwright() as pw:
            browser=pw.chromium.launch(channel='msedge',headless=True)
            page=browser.new_page(viewport={'width':1600,'height':1100})
            try:
                page.goto(ready['url'])
                expect(page.locator('[data-canvas-viewport]').first).to_be_visible(timeout=60000)
                base=ready['origin']+'/api/local/projects'
                pid=page.request.get(base).json()['projects'][0]['id']
                url=base+'/'+pid
                for _ in range(150):
                    record=page.request.get(url).json()
                    if (record.get('project') or {}).get('files',{}).get('app/page.client.tsx'):break
                    page.wait_for_timeout(100)
                project=record['project']
                project['files']['app/page.client.tsx']="""'use client';
/** @canvas {"viewports":[{"id":"desktop","label":"Desktop","width":800,"isPrimary":true,"order":0}],"positions":{"desktop":{"x":0,"y":0}}} */
import React from 'react';
export default function Page(){return <div data-id="root" data-name="Root" style={{position:'relative',display:'flex',flexDirection:'column',gap:40,padding:30,width:'800px',height:'700px',background:'#fff'}}>
<button data-id="cursor-one" data-name="Cursor One" style={{width:240,height:100,background:'#ddd',color:'#111'}} onClick={e=>e.currentTarget.dataset.clicked="yes"}>First cursor</button>
<button data-id="cursor-two" data-name="Cursor Two" style={{width:240,height:100,cursor:'pointer',background:'#bbb',color:'#111'}}>Second cursor</button>
<div data-id="plain" data-name="Plain" style={{width:240,height:100,background:'#eee'}}>Plain</div></div>;}
"""
                page.goto('about:blank')
                record=page.request.get(url).json()
                response=page.request.post(url,data={'project':project,'expectedRevision':record['revision']})
                assert response.ok,response.text()
                page.goto(ready['origin']+'/builder/'+pid)
                expect(page.locator('[data-canvas-viewport]').first).to_be_visible(timeout=60000)
                for _ in range(120):
                    sandbox=next((f for f in page.frames if f.locator('[data-id="cursor-one"]').count()),None)
                    if sandbox:break
                    page.wait_for_timeout(250)
                assert sandbox
                def select(id):
                    loc=sandbox.locator('[data-id="'+id+'"]').first
                    expect(loc).to_be_visible(timeout=15000)
                    box=loc.bounding_box()
                    assert box
                    page.mouse.click(box['x']+box['width']*.8,box['y']+box['height']*.75)
                    page.wait_for_timeout(500)
                select('cursor-one')
                add=page.get_by_title('Add overlay',exact=True)
                expect(add).to_be_visible(timeout=15000)
                add.click()
                menu=page.get_by_role('menu',name='Adicionar overlay')
                expect(menu).to_be_visible()
                native=menu.get_by_role('button',name='Dropdown nativo',exact=False)
                modal=menu.get_by_role('button',name='Modal nativo',exact=False)
                expect(native).to_be_enabled()
                expect(modal).to_be_enabled()
                expect(menu.get_by_text('Offcanvas nativo',exact=True)).to_be_visible()
                expect(menu.get_by_role('button',name='Positioned near trigger',exact=False)).to_be_enabled()
                menu.get_by_role('button',name=kind,exact=False).click()
                for _ in range(100):
                    source=page.request.get(url).json()['project']['files']['app/page.client.tsx']
                    if 'data-overlay-trigger' in source and 'nativeSurface' in source:break
                    page.wait_for_timeout(200)
                assert 'cleanupNativeTrigger' in source,source
                errors=[]
                page.on('pageerror',lambda e:errors.append(str(e)))
                page.locator('[data-tutorial="header-preview-button"]').click(force=True)
                origin=page.evaluate('window.__OKESTRE_BUILDER__.preview')
                preview=None
                for _ in range(150):
                    preview=next((f for f in page.frames if f.url.startswith(origin+'/') and f.locator('[data-id="cursor-one"]').count()),None)
                    if preview:break
                    page.wait_for_timeout(250)
                assert preview,errors
                trigger=preview.locator('[data-id="cursor-one"]')
                overlay=preview.locator('[data-overlay]')
                trigger.click()
                expect(trigger).to_have_attribute('data-clicked','yes')
                expect(overlay).to_be_visible(timeout=5000)
                if kind!='Dropdown nativo':
                    overlay.get_by_role('button',name='Fechar').click()
                else:
                    preview.locator('[data-id="plain"]').click()
                expect(overlay).to_have_count(0,timeout=5000)
                assert not errors,errors
            finally:
                browser.close()
    finally:
        manager.close()
