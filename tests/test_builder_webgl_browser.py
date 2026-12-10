"""WebGL 2 / Three.js native scenes: insertion, local dependency, preview, GLB and error state."""
import base64
import json
import struct
from pathlib import Path
from zipfile import ZipFile

from playwright.sync_api import sync_playwright, expect
from okestre_desktop.builder import BuilderManager

ROOT=Path(__file__).resolve().parents[1]
REL='src/code/project/default-code-components/OkestreWebGL.ts'

def sources():
    with ZipFile(ROOT/'outputs/builder-visual/builder-source.zip') as z:
        raw=z.read(next(n for n in z.namelist() if n.replace('\\','/').endswith(REL))).decode('utf-8')
    decoder=json.JSONDecoder()
    entries=decoder.raw_decode(raw.split('[] = ',1)[1])[0]
    engine=decoder.raw_decode(raw.split('export const THREE_ENGINE_SOURCE=',1)[1])[0]
    return dict(entries),engine

def tiny_glb():
    binary=struct.pack('<18f',-.65,-.5,0,.65,-.5,0,0,.7,0,0,0,1,0,0,1,0,0,1)
    doc={'asset':{'version':'2.0'},'scene':0,'scenes':[{'nodes':[0]}],'nodes':[{'mesh':0}],
         'meshes':[{'primitives':[{'attributes':{'POSITION':0,'NORMAL':1},'material':0}]}],
         'materials':[{'doubleSided':True,'pbrMetallicRoughness':{'baseColorFactor':[.1,.8,.3,1],'metallicFactor':0}}],
         'buffers':[{'byteLength':len(binary)}],
         'bufferViews':[{'buffer':0,'byteOffset':0,'byteLength':36},{'buffer':0,'byteOffset':36,'byteLength':36}],
         'accessors':[{'bufferView':0,'componentType':5126,'count':3,'type':'VEC3','min':[-.65,-.5,0],'max':[.65,.7,0]},{'bufferView':1,'componentType':5126,'count':3,'type':'VEC3'}]}
    data=json.dumps(doc,separators=(',',':')).encode();data+=b' '*((-len(data))%4)
    glb=struct.pack('<4sII',b'glTF',2,12+8+len(data)+8+len(binary))+struct.pack('<I4s',len(data),b'JSON')+data+struct.pack('<I4s',len(binary),b'BIN\0')+binary
    return 'data:model/gltf-binary;base64,'+base64.b64encode(glb).decode()

def test_webgl_catalog_and_real_model(tmp_path):
    templates,engine=sources()
    assert len(templates)==5
    manager=BuilderManager(tmp_path,'http://127.0.0.1:45678')
    try:
        ready=manager.start(1)
        with sync_playwright() as pw:
            browser=pw.chromium.launch(channel='msedge',headless=True,args=['--enable-unsafe-swiftshader','--use-angle=swiftshader'])
            page=browser.new_page(viewport={'width':1600,'height':1100},reduced_motion='reduce')
            errors=[]
            page.on('pageerror',lambda e:errors.append(str(e)))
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
                page.locator('[data-tutorial="insert-button"]').evaluate('(el)=>el.click()')
                page.get_by_text('3D Elements',exact=True).first.hover()
                secondary=page.locator('[data-editor-panel="left-secondary"]')
                card=secondary.locator('[data-toolbar-item="cs-okestreOkestreTerrainWebGL"]')
                expect(card).to_be_visible(timeout=10000)
                card.scroll_into_view_if_needed()
                canvas=next(f for f in page.frames if f.locator('[data-id="root"]').count())
                box=canvas.locator('[data-id="root"]').first.bounding_box();cb=card.bounding_box()
                page.mouse.move(cb['x']+cb['width']/2,cb['y']+cb['height']/2);page.mouse.down()
                page.mouse.move(box['x']+box['width']*.65,box['y']+box['height']*.4,steps=15);page.mouse.up()
                expect(canvas.locator('[data-okestre-webgl="terrain"]')).to_be_visible(timeout=60000)
                expect(canvas.locator('[data-okestre-webgl="terrain"]')).to_have_attribute('data-okestre3d-status','ready',timeout=60000)
                for _ in range(100):
                    dropped=page.request.get(url).json()['project']['files']
                    if 'components/OkestreTerrainWebGL.tsx' in dropped and 'lib/okestre-three-engine.js' in dropped:break
                    page.wait_for_timeout(100)
                assert dropped['lib/okestre-three-engine.js']==engine
                project['files'].update(templates)
                # Deliberately omit the engine to validate automatic dependency repair on project load.
                tags=[Path(p).stem for p in templates]
                imports='\n'.join(f"import {tag} from '@/components/{tag}';" for tag in tags)
                nodes=[]
                for i,tag in enumerate(tags):
                    extra=' modelUrl='+json.dumps(tiny_glb()) if tag=='OkestreModelViewerWebGL' else ''
                    nodes.append(f'<{tag} data-id="webgl-{i}" animate={{false}}{extra} style={{{{width:"240px",height:"180px"}}}}/>')
                nodes.append('<OkestreModelViewerWebGL data-id="invalid-model" modelUrl="data:model/gltf-binary;base64,AAAA" style={{width:"240px",height:"180px"}}/>')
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
                for _ in range(200):
                    frame=next((f for f in page.frames if f.locator('[data-okestre-webgl]').count()==6),None)
                    if frame:break
                    page.wait_for_timeout(250)
                assert frame,errors
                for i in range(5):
                    expect(frame.locator(f'[data-id="webgl-{i}"] [data-okestre-webgl], [data-id="webgl-{i}"][data-okestre-webgl]')).to_have_attribute('data-okestre3d-status','ready',timeout=60000)
                expect(frame.locator('[data-id="invalid-model"] [data-okestre-webgl], [data-id="invalid-model"][data-okestre-webgl]')).to_have_attribute('data-okestre3d-status','error',timeout=30000)
                page.locator('[data-tutorial="header-preview-button"]').click(force=True)
                origin=page.evaluate('window.__OKESTRE_BUILDER__.preview')
                preview=None
                for _ in range(200):
                    preview=next((f for f in page.frames if f.url.startswith(origin+'/') and f.locator('[data-okestre-webgl]').count()==6),None)
                    if preview:break
                    page.wait_for_timeout(250)
                assert preview,errors
                for i in range(5):
                    host=preview.locator(f'[data-id="webgl-{i}"]')
                    host.scroll_into_view_if_needed()
                    expect(host).to_have_attribute('data-okestre3d-status','ready',timeout=60000)
                    el=host.locator('canvas[data-scene-webgl]')
                    expect(el).to_be_visible()
                    assert el.evaluate('c=>!!c.getContext("webgl2")')
                    assert el.evaluate('c=>c.width>10&&c.height>10')
                expect(preview.locator('[data-id="invalid-model"]')).to_have_attribute('data-okestre3d-status','error')
                terrain=preview.locator('[data-okestre-webgl="terrain"] canvas')
                terrain.scroll_into_view_if_needed();page.wait_for_timeout(300)
                before=terrain.screenshot();terrain.focus();terrain.press('ArrowRight');page.wait_for_timeout(300)
                assert terrain.screenshot()!=before
            finally:
                page.screenshot(path=str(ROOT/'outputs/builder-webgl-last.png'))
                browser.close()
    finally:manager.close()
