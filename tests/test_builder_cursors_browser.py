"""Native cursor cards, pointer-transparent overlays, shared tracking and fallbacks."""
import json
from pathlib import Path
from zipfile import ZipFile
from playwright.sync_api import sync_playwright, expect
from okestre_desktop.builder import BuilderManager

ROOT=Path(__file__).resolve().parents[1]
REL='src/code/project/default-code-components/OkestreCursors.ts'

def templates():
    source=ROOT/'outputs/builder-source-path-final'/REL
    if source.exists(): raw=source.read_text(encoding='utf-8')
    else:
        with ZipFile(ROOT/'outputs/builder-visual/builder-source.zip') as z:
            raw=z.read(next(n for n in z.namelist() if n.replace('\\','/').endswith(REL))).decode('utf-8')
    return dict(json.loads(raw.split(' = ',1)[1].strip().removesuffix(';')))

def test_cursors_gallery_and_runtime(tmp_path):
    sources=templates()
    tags=[Path(p).stem for p in sources]
    assert len(tags)==20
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
                pid=page.request.get(base).json()['projects'][0]['id'];url=base+'/'+pid
                for _ in range(150):
                    record=page.request.get(url).json()
                    if (record.get('project') or {}).get('files',{}).get('app/page.client.tsx'):break
                    page.wait_for_timeout(100)
                project=record['project']
                page.locator('[data-tutorial="insert-button"]').evaluate('(el) => el.click()')
                page.get_by_text('Cursors',exact=True).first.hover()
                secondary=page.locator('[data-editor-panel="left-secondary"]')
                expect(secondary.locator('[data-toolbar-item]')).to_have_count(24,timeout=10000)
                expect(secondary.locator('[data-okestre-cursor]')).to_have_count(20)
                canvas=next(f for f in page.frames if f.locator('[data-id="root"]').count())
                box=canvas.locator('[data-id="root"]').first.bounding_box()
                card=secondary.locator('[data-toolbar-item="cs-okestreOkestreMagneticCursor"]')
                expect(card).to_be_visible()
                cb=card.bounding_box()
                page.mouse.move(cb['x']+cb['width']/2,cb['y']+cb['height']/2)
                page.mouse.down()
                page.mouse.move(box['x']+box['width']*.65,box['y']+box['height']*.4,steps=15)
                page.mouse.up()
                expect(canvas.locator('[data-okestre-cursor="magnetic"]')).to_be_visible(timeout=20000)
                for _ in range(100):
                    dropped=page.request.get(url).json()['project']['files']
                    if 'components/OkestreMagneticCursor.tsx' in dropped and '<OkestreMagneticCursor' in dropped.get('app/page.client.tsx',''):break
                    page.wait_for_timeout(100)
                assert 'components/OkestreMagneticCursor.tsx' in dropped and '<OkestreMagneticCursor' in dropped.get('app/page.client.tsx','')
                project['files'].update(sources)
                imports='\n'.join(f"import {tag} from '@/components/{tag}';" for tag in tags)
                nodes=[]
                for i,tag in enumerate(tags):
                    kind=tag.removeprefix('Okestre').removesuffix('Cursor').lower()
                    extra=' hideNative={true}' if i==0 else ''
                    if kind=='elastic':extra+=' scope="page"'
                    if kind=='adaptive':extra+=' scope="target" targetSelector="[data-cursor-target]"'
                    nodes.append(f'<div style={{{{position:"relative",width:"240px",height:"100px",background:"#e5e7eb"}}}}><button data-cursor-target={{{"true" if kind=="adaptive" else "undefined"}}} data-probe="{kind}" onClick={{e=>e.currentTarget.dataset.clicked="yes"}} style={{{{position:"absolute",left:"80px",top:"35px"}}}}>Test</button><{tag} data-id="cursor-{i}"{extra} style={{{{position:"absolute",inset:0,width:"100%",height:"100%"}}}}/></div>')
                project['files']['app/page.client.tsx']="""'use client';
/** @canvas {"viewports":[{"id":"desktop","label":"Desktop","width":800,"isPrimary":true,"order":0}],"positions":{"desktop":{"x":0,"y":0}}} */
import React from 'react';
"""+imports+"\nexport default function Page(){return <div data-id=\"root\" style={{display:'grid',gridTemplateColumns:'repeat(3,240px)',gap:'8px',width:'800px',minHeight:'800px'}}>\n"+''.join(nodes)+"</div>;}"
                page.goto('about:blank');record=page.request.get(url).json()
                response=page.request.post(url,data={'project':project,'expectedRevision':record['revision']})
                assert response.ok,response.text()
                page.goto(ready['origin']+'/builder/'+pid)
                expect(page.locator('[data-canvas-viewport]').first).to_be_visible(timeout=60000)
                for _ in range(120):
                    frame=next((f for f in page.frames if f.locator('[data-okestre-cursor]').count()==20),None)
                    if frame:break
                    page.wait_for_timeout(250)
                assert frame,'Not all 20 cursors mounted in Canvas'
                page.locator('[data-tutorial="header-preview-button"]').click(force=True)
                origin=page.evaluate('window.__OKESTRE_BUILDER__.preview')
                for _ in range(150):
                    preview=next((f for f in page.frames if f.url.startswith(origin+'/') and f.locator('[data-okestre-cursor]').count()==20),None)
                    if preview:break
                    page.wait_for_timeout(250)
                assert preview,'Not all 20 cursors mounted in Preview'
                expect(preview.locator('[data-okestre-cursor-overlay]')).to_have_count(20,timeout=10000)
                assert preview.evaluate("window[Symbol.for('okestre.cursor.pointer.v1')].listeners.size")==20
                for tag in tags:
                    kind=tag.removeprefix('Okestre').removesuffix('Cursor').lower()
                    button=preview.locator(f'[data-probe="{kind}"]')
                    button.scroll_into_view_if_needed()
                    button.hover()
                    overlay=preview.locator(f'[data-okestre-cursor-overlay="{kind}"]')
                    expect(overlay).to_be_visible()
                    # Movement is needed by particle effects; verify painted pixels for every preset.
                    b=button.bounding_box()
                    page.mouse.move(b['x']+5,b['y']+5)
                    page.mouse.move(b['x']+b['width']-3,b['y']+b['height']-3,steps=6)
                    preview.wait_for_function("""kind => {
                       const c=document.querySelector('[data-okestre-cursor-overlay="'+kind+'"]');
                       if(!c||c.style.display==='none')return false;
                       const a=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
                       return a.some((v,i)=>i%4===3&&v>0);
                    }""",arg=kind,timeout=5000)
                    if kind=='magnetic':
                        assert preview.locator('html').get_attribute('data-okestre-hide-pointer') is not None
                        button.click()
                        expect(button).to_have_attribute('data-clicked','yes')
                    else:
                        expect(preview.locator('html')).not_to_have_attribute('data-okestre-hide-pointer','')
                page.emulate_media(reduced_motion='reduce')
                expect(preview.locator('[data-okestre-cursor-overlay]')).to_have_count(0)
                assert preview.evaluate("!window[Symbol.for('okestre.cursor.pointer.v1')]")
                assert preview.locator('html').get_attribute('data-okestre-hide-pointer') is None
            finally:
                page.screenshot(path='outputs/builder-cursors-last.png')
                browser.close()
    finally:manager.close()
