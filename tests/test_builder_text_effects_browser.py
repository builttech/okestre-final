"""Validate the native text effects catalogue and rendered components."""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from okestre_desktop.builder import BuilderManager

ROOT=Path(__file__).resolve().parents[1]
TEMPLATES=ROOT/'outputs/builder-source-path-final/src/code/project/default-code-components/OkestreTextEffects.ts'

def test_text_effects_gallery_canvas_and_preview(tmp_path):
    source=TEMPLATES.read_text(encoding='utf-8')
    templates=dict(json.loads(source.split(' = ',1)[1].strip().removesuffix(';')))
    tags=[Path(p).stem for p in templates]
    assert len(tags)==20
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
                for _ in range(150):
                    record=page.request.get(url).json()
                    if (record.get('project') or {}).get('files',{}).get('app/page.client.tsx'):break
                    page.wait_for_timeout(100)
                project=record['project']
                # Native Insert catalogue: all 20 new cards and the original 11.
                # Embedded Builder hides its native rail; the Desktop shell activates the same panel.
                page.locator('[data-tutorial="insert-button"]').evaluate('(el) => el.click()')
                page.get_by_text('Text Effects',exact=True).first.hover()
                secondary=page.locator('[data-editor-panel="left-secondary"]')
                expect(secondary.locator('[data-toolbar-item]')).to_have_count(31,timeout=10000)
                expect(secondary.locator('[data-toolbar-item^="cs-okestre"]')).to_have_count(20)
                expect(secondary.locator('[data-okestre-text-effect]')).to_have_count(20)
                # A real drag exercises the installation route, not only pre-seeded source.
                canvas=next(f for f in page.frames if f.locator('[data-id="root"]').count())
                root=canvas.locator('[data-id="root"]').first
                box=root.bounding_box()
                card=secondary.locator('[data-toolbar-item="cs-okestreBlurText"]')
                expect(card).to_be_visible()
                cb=card.bounding_box()
                page.mouse.move(cb['x']+cb['width']/2,cb['y']+cb['height']/2)
                page.mouse.down()
                page.mouse.move(box['x']+box['width']*.65,box['y']+box['height']*.4,steps=15)
                page.mouse.up()
                expect(canvas.locator('[data-okestre-text-effect="BlurText"]')).to_be_visible(timeout=20000)
                for _ in range(100):
                    dropped=page.request.get(url).json()['project']['files']
                    if 'components/BlurText.tsx' in dropped and '<BlurText' in dropped.get('app/page.client.tsx',''):break
                    page.wait_for_timeout(100)
                assert 'components/BlurText.tsx' in dropped and '<BlurText' in dropped.get('app/page.client.tsx','')
                project['files'].update(templates)
                imports='\n'.join(f"import {tag} from '@/components/{tag}';" for tag in tags)
                nodes='\n'.join(f'<{tag} data-id="effect-{i}" text="{("1234" if tag=="NumberTicker" else "Efeito "+str(i))}" color="#123456" fontSize={{22}} duration={{0.4}} loop={{true}} style={{{{width:"240px",height:"90px"}}}}/>' for i,tag in enumerate(tags))
                project['files']['app/page.client.tsx']="""'use client';
/** @canvas {"viewports":[{"id":"desktop","label":"Desktop","width":800,"isPrimary":true,"order":0}],"positions":{"desktop":{"x":0,"y":0}}} */
import React from 'react';
"""+imports+"\nexport default function Page(){return <div data-id=\"root\" style={{display:'grid',gridTemplateColumns:'repeat(3,240px)',gap:'8px',width:'800px',minHeight:'800px'}}>\n"+nodes+"</div>;}"
                page.goto('about:blank')
                record=page.request.get(url).json()
                response=page.request.post(url,data={'project':project,'expectedRevision':record['revision']})
                assert response.ok,response.text()
                page.goto(ready['origin']+'/builder/'+pid)
                expect(page.locator('[data-canvas-viewport]').first).to_be_visible(timeout=60000)
                for _ in range(120):
                    frame=next((f for f in page.frames if f.locator('[data-okestre-text-effect]').count()==20),None)
                    if frame:break
                    page.wait_for_timeout(250)
                assert frame,'Not all 20 effects mounted in Canvas'
                expect(frame.locator('[data-okestre-text-effect]')).to_have_count(20)
                page.locator('[data-tutorial="header-preview-button"]').click(force=True)
                origin=page.evaluate('window.__OKESTRE_BUILDER__.preview')
                for _ in range(150):
                    preview=next((f for f in page.frames if f.url.startswith(origin+'/') and f.locator('[data-okestre-text-effect]').count()==20),None)
                    if preview:break
                    page.wait_for_timeout(250)
                assert preview,'Not all 20 effects mounted in Preview'
                for tag in tags:
                    el=preview.locator(f'[data-okestre-text-effect="{tag}"]')
                    expect(el).to_have_count(1)
                    expect(el).to_be_visible()
                blur=preview.locator('[data-okestre-text-effect="BlurText"] [aria-hidden=true] > span')
                expect(blur).not_to_have_css('animation-name','none')
                ticker=preview.locator('[data-okestre-text-effect="NumberTicker"]')
                assert ticker.locator('[aria-hidden=true]').count()==1
                assert '1234+' in ticker.text_content()
                page.emulate_media(reduced_motion='reduce')
                expect(blur).to_have_css('animation-name','none')
                assert preview.locator('[data-okestre-text-effect="ScrambleText"] [aria-hidden=true]').text_content()=='Efeito 4'
            finally:
                page.screenshot(path='outputs/builder-text-effects-last.png')
                browser.close()
    finally:manager.close()
