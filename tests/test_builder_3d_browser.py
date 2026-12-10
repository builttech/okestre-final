"""3D Elements native catalog, insertion, Canvas, Preview, and interaction."""
import json
from pathlib import Path
from zipfile import ZipFile
from playwright.sync_api import sync_playwright, expect
from okestre_desktop.builder import BuilderManager

ROOT=Path(__file__).resolve().parents[1]
REL='src/code/project/default-code-components/Okestre3DElements.ts'

def templates():
    with ZipFile(ROOT/'outputs/builder-visual/builder-source.zip') as z:
        raw=z.read(next(n for n in z.namelist() if n.replace('\\','/').endswith(REL))).decode('utf-8')
    return dict(json.loads(raw.split(' = ',1)[1].strip().removesuffix(';')))

def test_3d_gallery_and_preview(tmp_path):
    sources=templates()
    tags=[Path(p).stem for p in sources]
    assert len(tags)==9
    manager=BuilderManager(tmp_path,'http://127.0.0.1:45678')
    try:
        ready=manager.start(1)
        with sync_playwright() as pw:
            browser=pw.chromium.launch(channel='msedge',headless=True)
            page=browser.new_page(viewport={'width':1600,'height':1100},reduced_motion='reduce')
            try:
                page.goto(ready['url'])
                expect(page.locator('[data-canvas-viewport]').first).to_be_visible(timeout=60000)
                base=ready['origin']+'/api/local/projects'
                pid=page.request.get(base).json()['projects'][0]['id'];url=base+'/'+pid
                for _ in range(150):
                    record=page.request.get(url).json()
                    if (record.get('project') or {}).get('files',{}).get('app/page.client.tsx'):break
                    page.wait_for_timeout(100)
                project=record['project']
                page.locator('[data-tutorial="insert-button"]').evaluate('(el) => el.click()')
                noises=page.get_by_text('Noises',exact=True).first
                category=page.get_by_text('3D Elements',exact=True).first
                expect(category).to_be_visible()
                assert category.bounding_box()['y']>noises.bounding_box()['y']
                category.hover()
                secondary=page.locator('[data-editor-panel="left-secondary"]')
                expect(secondary.locator('[data-toolbar-item]')).to_have_count(14,timeout=10000)
                canvas=next(f for f in page.frames if f.locator('[data-id="root"]').count())
                box=canvas.locator('[data-id="root"]').first.bounding_box()
                card=secondary.locator('[data-toolbar-item="cs-okestreOkestreInteractiveGlobe3D"]')
                expect(card).to_be_visible()
                cb=card.bounding_box()
                page.mouse.move(cb['x']+cb['width']/2,cb['y']+cb['height']/2)
                page.mouse.down()
                page.mouse.move(box['x']+box['width']*.65,box['y']+box['height']*.4,steps=15)
                page.mouse.up()
                expect(canvas.locator('[data-okestre-3d="globe"]')).to_be_visible(timeout=30000)
                for _ in range(100):
                    dropped=page.request.get(url).json()['project']['files']
                    if 'components/OkestreInteractiveGlobe3D.tsx' in dropped and '<OkestreInteractiveGlobe3D' in dropped.get('app/page.client.tsx',''):break
                    page.wait_for_timeout(100)
                assert 'components/OkestreInteractiveGlobe3D.tsx' in dropped and '<OkestreInteractiveGlobe3D' in dropped.get('app/page.client.tsx','')
                project['files'].update(sources)
                imports='\n'.join(f"import {tag} from '@/components/{tag}';" for tag in tags)
                nodes=[f'<{tag} data-id="scene-{i}" animate={{false}} style={{{{width:"240px",height:"180px"}}}}/>' for i,tag in enumerate(tags)]
                project['files']['app/page.client.tsx']="""'use client';
/** @canvas {"viewports":[{"id":"desktop","label":"Desktop","width":800,"isPrimary":true,"order":0}],"positions":{"desktop":{"x":0,"y":0}}} */
import React from 'react';
"""+imports+"\nexport default function Page(){return <div data-id=\"root\" style={{display:'grid',gridTemplateColumns:'repeat(3,240px)',gap:'8px',width:'800px',minHeight:'600px'}}>\n"+''.join(nodes)+"</div>;}"
                page.goto('about:blank');record=page.request.get(url).json()
                response=page.request.post(url,data={'project':project,'expectedRevision':record['revision']})
                assert response.ok,response.text()
                page.goto(ready['origin']+'/builder/'+pid)
                expect(page.locator('[data-canvas-viewport]').first).to_be_visible(timeout=60000)
                frame=None
                for _ in range(160):
                    frame=next((f for f in page.frames if f.locator('[data-okestre-3d]').count()==9),None)
                    if frame:break
                    page.wait_for_timeout(250)
                assert frame,'Not all scenes mounted in Canvas'
                page.locator('[data-tutorial="header-preview-button"]').click(force=True)
                origin=page.evaluate('window.__OKESTRE_BUILDER__.preview')
                preview=None
                for _ in range(160):
                    preview=next((f for f in page.frames if f.url.startswith(origin+'/') and f.locator('[data-okestre-3d]').count()==9),None)
                    if preview:break
                    page.wait_for_timeout(250)
                assert preview,'Not all scenes mounted in Preview'
                for i in range(9):
                    el=preview.locator(f'[data-id="scene-{i}"] canvas')
                    el.scroll_into_view_if_needed()
                    expect(el).to_be_visible()
                    preview.wait_for_function('''i=>{const c=document.querySelector('[data-id="scene-'+i+'"] canvas');const a=c.getContext('2d').getImageData(0,0,c.width,c.height).data;return a.some((v,j)=>j%4===0&&v>40)}''',arg=i,timeout=10000)
                globe=preview.locator('[data-okestre-3d="globe"] canvas')
                globe.scroll_into_view_if_needed()
                before=globe.evaluate('c=>c.toDataURL()')
                globe.focus();globe.press('ArrowRight')
                preview.wait_for_function('''before=>document.querySelector('[data-okestre-3d="globe"] canvas').toDataURL()!==before''',arg=before)
                map_el=preview.locator('[data-okestre-3d="map"] canvas')
                map_el.scroll_into_view_if_needed()
                # Equirectangular projection: select central Brazil near -52,-12.
                map_el.evaluate('''c=>{c.parentElement.addEventListener('okestre:3d-select',e=>c.dataset.country=e.detail.country); }''')
                box=map_el.bounding_box();r=min(box['width']*.46,box['height']*.9)
                map_el.click(position={'x':box['width']/2-52/180*r,'y':box['height']/2+12/90*r/2})
                expect(map_el).to_have_attribute('data-country','Brazil')
            finally:
                page.screenshot(path=str(ROOT/'outputs/builder-3d-last.png'))
                browser.close()
    finally:manager.close()
