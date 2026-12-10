"""Cursor inspector: library assignment, replacement, persistence and scoped runtime."""
import time
from playwright.sync_api import sync_playwright, expect
from okestre_desktop.builder import BuilderManager

def test_cursor_library_inspector_and_preview(tmp_path):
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
<button data-id="cursor-two" data-name="Cursor Two" style={{width:240,height:100,cursor:'pointer',background:'#bbb',color:'#111'}} onClick={e=>e.currentTarget.dataset.clicked="yes"}>Second cursor</button>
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
                add=page.get_by_title('Add cursor',exact=True)
                expect(add).to_be_visible(timeout=15000)
                add.click()
                expect(page.get_by_text('Web',exact=True)).to_be_visible()
                expect(page.get_by_text('Component',exact=True)).to_be_visible()
                page.get_by_text('Library',exact=True).click()
                gallery=page.get_by_role('group',name='Cursor library presets')
                expect(gallery.get_by_role('button')).to_have_count(24,timeout=10000)
                page.get_by_label('Search cursor library').fill('Neon')
                expect(gallery.get_by_role('button')).to_have_count(1)
                gallery.get_by_role('button',name='Neon Cursor',exact=True).click()
                expect(page.get_by_title('Remove library cursor')).to_be_visible(timeout=10000)
                page.get_by_title('Customize cursor',exact=True).click()
                panel=page.get_by_test_id('cursor-customize-panel')
                expect(panel).to_be_visible(timeout=10000)
                panel.get_by_label('Size',exact=True).fill('64')
                panel.get_by_label('Color',exact=True).fill('#ff0000')
                panel.get_by_label('Stroke',exact=True).fill('4')
                panel.get_by_label('Cursor preset name').fill('Brand Neon')
                panel.get_by_role('button',name='Save as preset',exact=True).click()
                expect(panel.get_by_label('Saved cursor preset')).not_to_have_value('')
                panel.get_by_role('button',name='Test cursor',exact=True).click()
                expect(page.locator('[data-okestre-cursor-overlay="neon"]')).to_be_attached(timeout=10000)
                sample=panel.get_by_test_id('cursor-customize-preview')
                sample.hover(position={'x':30,'y':30})
                sample.hover(position={'x':60,'y':45})
                page.wait_for_timeout(300)
                expect(page.locator('[data-okestre-cursor-overlay="neon"]')).to_be_visible(timeout=10000)
                panel.get_by_role('button',name='Stop preview',exact=True).click()
                panel.get_by_role('button',name='Apply',exact=True).click()
                expect(panel).to_have_count(0)
                page.get_by_title('Customize cursor',exact=True).click()
                expect(panel.get_by_label('Size',exact=True)).to_have_value('64')
                expect(panel.get_by_label('Color',exact=True)).to_have_value('#ff0000')
                panel.get_by_role('button',name='Reset to default',exact=True).click()
                expect(panel.get_by_label('Size',exact=True)).to_have_value('38')
                panel.get_by_label('Saved cursor preset').select_option(label='Brand Neon')
                expect(panel.get_by_label('Size',exact=True)).to_have_value('64')
                panel.get_by_role('button',name='Apply',exact=True).click()
                # Change a second element which already has a native CSS pointer.
                select('cursor-two')
                expect(page.get_by_text('Choose cursor',exact=True)).to_be_visible(timeout=10000)
                page.get_by_text('Choose cursor',exact=True).click()
                page.get_by_role('button',name='My Presets (1)',exact=True).click()
                page.get_by_role('group',name='My cursor presets').get_by_role('button',name='Brand Neon').click()
                page.get_by_title('Customize cursor',exact=True).click()
                expect(panel.get_by_label('Size',exact=True)).to_have_value('64')
                expect(panel.get_by_label('Color',exact=True)).to_have_value('#ff0000')
                panel.get_by_role('button',name='Apply',exact=True).click()
                page.get_by_text('Neon Cursor',exact=True).click()
                page.get_by_label('Search cursor library').fill('Glow')
                gallery.get_by_role('button',name='Glow Cursor',exact=True).click()
                expect(page.get_by_title('Remove library cursor')).to_be_visible(timeout=10000)
                # Replace without disturbing the first target, or adding a canvas layer.
                page.get_by_text('Glow Cursor',exact=True).click()
                page.get_by_label('Search cursor library').fill('Magnetic')
                gallery.get_by_role('button',name='Magnetic Cursor',exact=True).click()
                for _ in range(100):
                    files=page.request.get(url).json()['project']['files']
                    source=files.get('app/page.client.tsx','')
                    if 'data-okestre-library-cursor="OkestreNeonCursor"' in source and 'data-okestre-library-cursor="OkestreMagneticCursor"' in source:break
                    page.wait_for_timeout(150)
                assert 'OkestreNeonCursor' in source and 'OkestreMagneticCursor' in source and 'OkestreGlowCursor' not in source,source
                assert source.count('data-okestre-library-cursor=')==2,source
                assert 'pointer' in source and 'data-id="plain"' in source,source
                assert '<OkestreCursorLibraryHost' in files['app/layout.tsx']
                assert files['app/layout.tsx'].count('<OkestreCursorLibraryHost')==1
                assert 'lib/okestre-cursor-library.tsx' in files
                assert 'Brand Neon' in files['lib/okestre-cursor-presets.json']
                assert '#ff0000' in source
                # Reload to prove persisted assignment and render actual published preview.
                page.goto(ready['origin']+'/builder/'+pid)
                expect(page.locator('[data-canvas-viewport]').first).to_be_visible(timeout=60000)
                page.locator('[data-tutorial="header-preview-button"]').click(force=True)
                origin=page.evaluate('window.__OKESTRE_BUILDER__.preview')
                for _ in range(150):
                    preview=next((f for f in page.frames if f.url.startswith(origin+'/') and f.locator('[data-id="cursor-one"]').count()),None)
                    if preview:break
                    page.wait_for_timeout(250)
                assert preview,'Preview not rendered'
                expect(preview.locator('[data-okestre-cursor-library-host]')).to_have_count(1,timeout=20000)
                one=preview.locator('[data-id="cursor-one"]')
                two=preview.locator('[data-id="cursor-two"]')
                plain=preview.locator('[data-id="plain"]')
                neon=preview.locator('[data-okestre-cursor-overlay="neon"]')
                magnetic=preview.locator('[data-okestre-cursor-overlay="magnetic"]')
                preview.evaluate("""() => {
                    window.__cursorStrokes=[];
                    const original=CanvasRenderingContext2D.prototype.stroke;
                    CanvasRenderingContext2D.prototype.stroke=function(...args){
                      if(this.canvas.dataset.okestreCursorOverlay==='neon') window.__cursorStrokes.push([this.strokeStyle,this.lineWidth]);
                      return original.apply(this,args);
                    };
                }""")
                one.hover()
                expect(neon).to_be_visible(timeout=10000)
                expect(magnetic).to_be_hidden()
                preview.wait_for_function("window.__cursorStrokes.some(([color,width])=>color==='#ff0000'&&width===4)",timeout=10000)
                one.click()
                expect(one).to_have_attribute('data-clicked','yes')
                two.hover()
                expect(magnetic).to_be_visible(timeout=10000)
                expect(neon).to_be_hidden()
                assert two.evaluate('(el)=>getComputedStyle(el).cursor')=='pointer'
                two.click()
                expect(two).to_have_attribute('data-clicked','yes')
                plain.hover()
                expect(neon).to_be_hidden()
                expect(magnetic).to_be_hidden()
                page.emulate_media(reduced_motion='reduce')
                expect(preview.locator('[data-okestre-cursor-library-host]')).to_have_count(0,timeout=10000)
                page.emulate_media(reduced_motion='no-preference')
                # Remove persisted assignment through inspector.
                page.goto(ready['origin']+'/builder/'+pid)
                expect(page.locator('[data-canvas-viewport]').first).to_be_visible(timeout=60000)
                for _ in range(120):
                    sandbox=next((f for f in page.frames if f.locator('[data-id="cursor-two"]').count()),None)
                    if sandbox:break
                    page.wait_for_timeout(250)
                assert sandbox
                select('cursor-two')
                page.get_by_title('Remove library cursor').click()
                expect(page.get_by_title('Remove library cursor')).to_have_count(0,timeout=10000)
                for _ in range(100):
                    source=page.request.get(url).json()['project']['files']['app/page.client.tsx']
                    if 'OkestreMagneticCursor' not in source:break
                    page.wait_for_timeout(100)
                assert 'OkestreMagneticCursor' not in source and 'OkestreNeonCursor' in source and 'pointer' in source
            finally:
                page.screenshot(path='outputs/builder-cursor-library-last.png')
                browser.close()
    finally:
        manager.close()
