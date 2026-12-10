"""Native Noise gallery, deterministic pixels, overlay behavior and Preview."""
import json
from pathlib import Path
from zipfile import ZipFile
from playwright.sync_api import sync_playwright, expect
from okestre_desktop.builder import BuilderManager

ROOT=Path(__file__).resolve().parents[1]
REL='src/code/project/default-code-components/OkestreNoises.ts'

def templates():
    source=ROOT/'outputs/builder-source-path-final'/REL
    if source.exists(): raw=source.read_text(encoding='utf-8')
    else:
        with ZipFile(ROOT/'outputs/builder-visual/builder-source.zip') as z:
            raw=z.read(next(n for n in z.namelist() if n.replace('\\','/').endswith(REL))).decode('utf-8')
    return dict(json.loads(raw.split(' = ',1)[1].strip().removesuffix(';')))

def test_noises_gallery_and_rendering(tmp_path):
    sources=templates()
    tags=[Path(p).stem for p in sources]
    assert len(tags)==20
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
                cursors=page.get_by_text('Cursors',exact=True).first
                noises=page.get_by_text('Noises',exact=True).first
                expect(noises).to_be_visible()
                assert noises.bounding_box()['y']>cursors.bounding_box()['y']
                page.get_by_text('Utility',exact=True).first.hover()
                secondary=page.locator('[data-editor-panel="left-secondary"]')
                expect(secondary.locator('[data-toolbar-item="cs-filmGrain"]')).to_have_count(0)
                noises.hover()
                expect(secondary.locator('[data-toolbar-item]')).to_have_count(26,timeout=10000)
                expect(secondary.locator('[data-okestre-noise]')).to_have_count(20)
                canvas=next(f for f in page.frames if f.locator('[data-id="root"]').count())
                box=canvas.locator('[data-id="root"]').first.bounding_box()
                card=secondary.locator('[data-toolbar-item="cs-okestreOkestreSimplexNoise"]')
                expect(card).to_be_visible()
                cb=card.bounding_box()
                page.mouse.move(cb['x']+cb['width']/2,cb['y']+cb['height']/2)
                page.mouse.down()
                page.mouse.move(box['x']+box['width']*.65,box['y']+box['height']*.4,steps=15)
                page.mouse.up()
                expect(canvas.locator('[data-okestre-noise="simplex"]')).to_be_visible(timeout=20000)
                for _ in range(100):
                    dropped=page.request.get(url).json()['project']['files']
                    if 'components/OkestreSimplexNoise.tsx' in dropped and '<OkestreSimplexNoise' in dropped.get('app/page.client.tsx',''):break
                    page.wait_for_timeout(100)
                assert 'components/OkestreSimplexNoise.tsx' in dropped and '<OkestreSimplexNoise' in dropped.get('app/page.client.tsx','')
                project['files'].update(sources)
                imports='\n'.join(f"import {tag} from '@/components/{tag}';" for tag in tags)
                nodes=[]
                for i,tag in enumerate(tags):
                    nodes.append(f'<div style={{{{position:"relative",width:"200px",height:"90px",background:"#777"}}}}><button data-probe="{i}" onClick={{e=>e.currentTarget.dataset.clicked="yes"}} style={{{{position:"absolute",left:"60px",top:"25px"}}}}>Test</button><{tag} data-id="noise-{i}" seed={{42}} style={{{{position:"absolute",inset:0,width:"100%",height:"100%"}}}}/></div>')
                nodes.extend(f'<OkestreSimplexNoise data-id="seed-{seed}-{i}" seed={{{seed}}} style={{{{width:"200px",height:"90px"}}}}/>' for i,seed in enumerate([42,43]))
                project['files']['app/page.client.tsx']="""'use client';
/** @canvas {"viewports":[{"id":"desktop","label":"Desktop","width":800,"isPrimary":true,"order":0}],"positions":{"desktop":{"x":0,"y":0}}} */
import React from 'react';
"""+imports+"\nexport default function Page(){return <div data-id=\"root\" style={{display:'grid',gridTemplateColumns:'repeat(3,200px)',gap:'8px',width:'800px',minHeight:'800px'}}>\n"+''.join(nodes)+"</div>;}"
                page.goto('about:blank');record=page.request.get(url).json()
                response=page.request.post(url,data={'project':project,'expectedRevision':record['revision']})
                assert response.ok,response.text()
                page.goto(ready['origin']+'/builder/'+pid)
                expect(page.locator('[data-canvas-viewport]').first).to_be_visible(timeout=60000)
                for _ in range(120):
                    frame=next((f for f in page.frames if f.locator('[data-okestre-noise]').count()==22),None)
                    if frame:break
                    page.wait_for_timeout(250)
                assert frame,'Not all textures mounted in Canvas'
                page.locator('[data-tutorial="header-preview-button"]').click(force=True)
                origin=page.evaluate('window.__OKESTRE_BUILDER__.preview')
                for _ in range(150):
                    preview=next((f for f in page.frames if f.url.startswith(origin+'/') and f.locator('[data-okestre-noise]').count()==22),None)
                    if preview:break
                    page.wait_for_timeout(250)
                assert preview,'Not all textures mounted in Preview'
                for i in range(20):
                    el=preview.locator(f'[data-id="noise-{i}"] canvas')
                    expect(el).to_be_visible()
                    assert el.evaluate("""c=>{const a=c.getContext('2d').getImageData(0,0,c.width,c.height).data;return a.some((v,i)=>i%4===3&&v>0)}"""),i
                snapshot=lambda selector:preview.locator(selector).evaluate('c=>c.toDataURL()')
                all_pixels=[snapshot(f'[data-id="noise-{i}"] canvas') for i in range(20)]
                assert len(set(all_pixels))==20
                assert all_pixels[0]==snapshot('[data-id="seed-42-0"] canvas')
                assert all_pixels[0]!=snapshot('[data-id="seed-43-1"] canvas')
                button=preview.locator('[data-probe="0"]')
                button.click()
                expect(button).to_have_attribute('data-clicked','yes')
                glitch='[data-okestre-noise="glitch"] canvas'
                fixed=snapshot(glitch);page.wait_for_timeout(350);assert snapshot(glitch)==fixed
                page.emulate_media(reduced_motion='no-preference')
                preview.locator(glitch).scroll_into_view_if_needed()
                preview.wait_for_function('''fixed=>document.querySelector('[data-okestre-noise="glitch"] canvas').toDataURL()!==fixed''',arg=fixed,timeout=10000)
            finally:
                page.screenshot(path='outputs/builder-noises-last.png')
                browser.close()
    finally:manager.close()
