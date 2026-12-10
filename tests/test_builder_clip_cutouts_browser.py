"""Real inspector -> persisted CSS -> responsive preview, using a disposable project."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from okestre_desktop.builder import BuilderManager


def test_clip_cutouts_roundtrip(tmp_path):
    manager = BuilderManager(tmp_path, 'http://127.0.0.1:45678')
    if os.environ.get('OKESTRE_BUILDER_TEST_BUNDLE'):
        manager.bundle = Path(os.environ['OKESTRE_BUILDER_TEST_BUNDLE'])
    try:
        ready = manager.start(1)
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel='msedge', headless=True)
            try:
                page = browser.new_page(viewport={'width':1600,'height':1000})
                page.goto(ready['url'])
                expect(page.locator('[data-canvas-viewport]').first).to_be_visible(timeout=60000)
                base=ready['origin']+'/api/local/projects'
                pid=page.request.get(base).json()['projects'][0]['id']
                url=base+'/'+pid
                for _ in range(100):
                    record=page.request.get(url).json()
                    if (record.get('project') or {}).get('files',{}).get('app/page.client.tsx'):break
                    page.wait_for_timeout(200)
                project=record['project']
                project['files']['app/page.client.tsx'] = """'use client';
/** @canvas {"viewports":[{"id":"desktop","label":"Desktop","width":800,"isPrimary":true,"order":0}],"positions":{"desktop":{"x":0,"y":0}}} */
import React from 'react';
export default function Page(){return <main data-id="page-root" style={{background:'#fff',padding:20}}><div data-id="cut-card" data-name="Cutout Card" style={{width:'400px',height:'320px',background:'linear-gradient(120deg,#123456,#654321)',borderRadius:'20px',clipPath:'polygon(0% 0%, 100% 0%, 100% 100%, 0% 100%)'}}><span data-id="cut-label">Content retained</span></div></main>;}
"""
                page.goto('about:blank')
                record=page.request.get(url).json()
                assert page.request.post(url,data={'project':project,'expectedRevision':record['revision']}).ok
                page.goto(ready['origin']+'/builder/'+pid)
                expect(page.locator('[data-canvas-viewport]').first).to_be_visible(timeout=60000)
                page.get_by_text('Cutout Card',exact=True).first.click()
                inspector=page.locator('[data-properties-panel]')
                row=inspector.get_by_text('Clip Path',exact=True).first.locator('xpath=ancestor::div[@data-tool-row][1]')
                expect(row).to_be_visible()
                # Native SingleEntryRow opens its value preview.
                row.get_by_text('polygon',exact=True).click()
                page.locator('[data-okestre-cutout-entry]').click()
                page.get_by_role('button',name='Na borda',exact=True).click()
                controls=page.locator('[data-okestre-cutout-controls]')
                expect(controls).to_be_visible()
                controls.get_by_role('button',name='Direita',exact=True).click()
                controls.get_by_role('button',name='Centro',exact=True).click()
                controls.get_by_role('button',name='Diagonal',exact=True).click()
                expect(controls.get_by_role('button',name='Diagonal',exact=True)).to_have_attribute('aria-pressed','true')
                radius=controls.get_by_label('Raio',exact=True)
                radius.fill('40%')
                radius.press('Enter')
                expect(radius).to_have_value('40%')
                for _ in range(100):
                    saved=page.request.get(url).json()['project']['files']['app/page.client.tsx']
                    if 'clipPath' in saved and '-1% -1%' in saved and '40% 0%' in saved:break
                    page.wait_for_timeout(150)
                assert '-1% -1%' in saved and '40% 0%' in saved and 'Content retained' in saved and 'linear-gradient' in saved,saved
                page.reload()
                expect(page.locator('[data-canvas-viewport]').first).to_be_visible(timeout=60000)
                page.get_by_text('Cutout Card',exact=True).first.click()
                row=page.locator('[data-properties-panel]').get_by_text('Clip Path',exact=True).first.locator('xpath=ancestor::div[@data-tool-row][1]')
                row.get_by_text('polygon',exact=True).click()
                expect(controls.get_by_role('button',name='Direita',exact=True)).to_have_attribute('aria-pressed','true')
                expect(controls.get_by_role('button',name='Diagonal',exact=True)).to_have_attribute('aria-pressed','true')
                expect(controls.get_by_label('Raio',exact=True)).to_have_value('40%')
                page.keyboard.press('Escape')
                page.locator('[data-tutorial="header-preview-button"]').click(force=True)
                origin=page.evaluate('window.__OKESTRE_BUILDER__.preview')
                for _ in range(120):
                    preview=next((f for f in page.frames if f.url.startswith(origin+'/') and f.locator('[data-id="cut-card"]').count()),None)
                    if preview:break
                    page.wait_for_timeout(250)
                assert preview
                card=preview.locator('[data-id="cut-card"]')
                expect(card).to_contain_text('Content retained')
                assert '-1% -1%' in card.evaluate('(el)=>getComputedStyle(el).clipPath')
                assert card.evaluate("""el=>{const r=el.getBoundingClientRect();const hit=(x,y)=>el.contains(el.ownerDocument.elementFromPoint(r.left+r.width*x,r.top+r.height*y));return !hit(.98,.5)&&hit(.5,.5)&&hit(.98,.15)}""")
            finally:
                browser.close()
    finally:
        manager.close()


def test_subtract_shapes_roundtrip(tmp_path):
    manager = BuilderManager(tmp_path, 'http://127.0.0.1:45678')
    if os.environ.get('OKESTRE_BUILDER_TEST_BUNDLE'):
        manager.bundle = Path(os.environ['OKESTRE_BUILDER_TEST_BUNDLE'])
    try:
        ready = manager.start(1)
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel='msedge', headless=True)
            try:
                page = browser.new_page(viewport={'width':1600,'height':1000})
                page.goto(ready['url'])
                expect(page.locator('[data-canvas-viewport]').first).to_be_visible(timeout=60000)
                base=ready['origin']+'/api/local/projects'
                pid=page.request.get(base).json()['projects'][0]['id']
                url=base+'/'+pid
                for _ in range(100):
                    record=page.request.get(url).json()
                    if (record.get('project') or {}).get('files',{}).get('app/page.client.tsx'):break
                    page.wait_for_timeout(200)
                project=record['project']
                project['files']['app/page.client.tsx'] = """'use client';
/** @canvas {"viewports":[{"id":"desktop","label":"Desktop","width":800,"isPrimary":true,"order":0}],"positions":{"desktop":{"x":0,"y":0}}} */
import React from 'react';
export default function Page(){return <main data-id="page-root" style={{background:'#fff',padding:20}}><div data-id="cut-card" data-name="Cutout Card" style={{width:'400px',height:'320px',background:'linear-gradient(120deg,#123456,#654321)',borderRadius:'20px',clipPath:'polygon(0% 0%, 100% 0%, 100% 100%, 0% 100%)'}}><span data-id="cut-label">Content retained</span></div></main>;}
"""
                page.goto('about:blank')
                record=page.request.get(url).json()
                assert page.request.post(url,data={'project':project,'expectedRevision':record['revision']}).ok
                page.goto(ready['origin']+'/builder/'+pid)
                expect(page.locator('[data-canvas-viewport]').first).to_be_visible(timeout=60000)
                page.get_by_text('Cutout Card',exact=True).first.click()
                inspector=page.locator('[data-properties-panel]')
                row=inspector.get_by_text('Clip Path',exact=True).first.locator('xpath=ancestor::div[@data-tool-row][1]')
                expect(row).to_be_visible()
                # Native SingleEntryRow opens its value preview.
                row.get_by_text('polygon',exact=True).click()
                for mode in ['Circle','Ellipse','Inset','Polygon']:
                    page.get_by_text(mode,exact=True).last.click()
                    expect(page.locator('[data-okestre-cutout-entry]')).to_be_visible()
                    expect(page.locator('[data-okestre-subtract-entry]')).to_have_count(0)
                page.locator('[data-okestre-cutout-entry]').click()
                page.locator('[data-okestre-subtract-entry]').click()
                controls=page.locator('[data-okestre-subtract-controls]')
                expect(controls).to_be_visible()
                controls.get_by_role('button',name='Elipse',exact=True).click()
                controls.get_by_role('button',name='＋',exact=True).click()
                controls.get_by_role('button',name='Subtrair Triangle',exact=True).click()
                expect(controls.get_by_role('button',name='Recorte 2',exact=True)).to_have_attribute('aria-pressed','true')
                for _ in range(100):
                    saved=page.request.get(url).json()['project']['files']['app/page.client.tsx']
                    if 'polygon(evenodd,' in saved and '12.5% 0%' in saved:break
                    page.wait_for_timeout(150)
                assert 'polygon(evenodd,' in saved and '12.5% 0%' in saved and 'Content retained' in saved,saved
                page.reload()
                expect(page.locator('[data-canvas-viewport]').first).to_be_visible(timeout=60000)
                page.get_by_text('Cutout Card',exact=True).first.click()
                row=page.locator('[data-properties-panel]').get_by_text('Clip Path',exact=True).first.locator('xpath=ancestor::div[@data-tool-row][1]')
                row.get_by_text('polygon',exact=True).click()
                expect(controls.get_by_role('button',name='Recorte 2',exact=True)).to_be_visible()
                controls.get_by_role('button',name='Recorte 2',exact=True).click()
                for label,value in [('X · horizontal','-10%'),('Y · vertical','-5%')]:
                    field=controls.get_by_label(label,exact=True)
                    field.fill(value)
                    field.press('Enter')
                    expect(field).to_have_value(value)
                for _ in range(100):
                    saved=page.request.get(url).json()['project']['files']['app/page.client.tsx']
                    if '-20001%' in saved and '-10%' in saved and '-5%' in saved:break
                    page.wait_for_timeout(150)
                assert '-20001%' in saved and '-10%' in saved and '-5%' in saved,saved
                page.reload()
                expect(page.locator('[data-canvas-viewport]').first).to_be_visible(timeout=60000)
                page.get_by_text('Cutout Card',exact=True).first.click()
                row=page.locator('[data-properties-panel]').get_by_text('Clip Path',exact=True).first.locator('xpath=ancestor::div[@data-tool-row][1]')
                row.get_by_text('polygon',exact=True).click()
                expect(page.locator('[data-okestre-custom-mode]')).to_be_visible()
                controls.get_by_role('button',name='Recorte 2',exact=True).click()
                expect(controls.get_by_label('X · horizontal',exact=True)).to_have_value('-10%')
                expect(controls.get_by_label('Y · vertical',exact=True)).to_have_value('-5%')
                page.keyboard.press('Escape')
                page.locator('[data-tutorial="header-preview-button"]').click(force=True)
                origin=page.evaluate('window.__OKESTRE_BUILDER__.preview')
                for _ in range(120):
                    preview=next((f for f in page.frames if f.url.startswith(origin+'/') and f.locator('[data-id="cut-card"]').count()),None)
                    if preview:break
                    page.wait_for_timeout(250)
                assert preview
                card=preview.locator('[data-id="cut-card"]')
                expect(card).to_contain_text('Content retained')
                assert 'evenodd' in card.evaluate('(el)=>getComputedStyle(el).clipPath')
                assert card.evaluate("""el=>{const r=el.getBoundingClientRect();const hit=(x,y)=>el.contains(el.ownerDocument.elementFromPoint(r.left+r.width*x,r.top+r.height*y));return !hit(.5,.5)&&!hit(.05,.15)&&hit(.8,.2)&&hit(.8,.8)}""")
            finally:
                browser.close()
    finally:
        manager.close()
