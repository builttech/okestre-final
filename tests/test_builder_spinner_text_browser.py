"""Real Builder canvas regression for native Spinner Text."""
import json
import re
import time
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from okestre_desktop.builder import BuilderManager

ROOT=Path(__file__).resolve().parents[1]

def test_spinner_text_cycles_in_canvas(tmp_path):
    manager=BuilderManager(tmp_path,'http://127.0.0.1:45678')
    try:
        ready=manager.start(1)
        with sync_playwright() as pw:
            browser=pw.chromium.launch(channel='msedge',headless=True)
            page=browser.new_page(viewport={'width':1500,'height':950})
            page.goto(ready['url'])
            expect(page.locator('[data-canvas-viewport]').first).to_be_visible(timeout=60000)
            base=ready['origin']+'/api/local/projects'
            project_id=page.request.get(base).json()['projects'][0]['id']
            project_url=base+'/'+project_id
            for _ in range(100):
                record=page.request.get(project_url).json()
                if record.get('project') and record['project'].get('files',{}).get('app/page.client.tsx'):
                    break
                time.sleep(.15)
            assert record.get('project')
            project=record['project']
            source=(ROOT/'builder/SpinnerText.ts').read_text(encoding='utf-8')
            project['files']['components/SpinnerText.tsx']=json.loads(re.search(r'export const SPINNER_TEXT_COMPONENT = (.*);',source).group(1))
            project['files']['app/page.client.tsx']="""'use client';
/** @canvas {"viewports":[{"id":"desktop","label":"Desktop","width":800,"isPrimary":true,"order":0}],"positions":{"desktop":{"x":0,"y":0}}} */
import React from 'react';
import SpinnerText from '@/components/SpinnerText';
export default function Page(){return <div data-id="spinner-test-root" data-name="Frame" style={{width:'800px',minHeight:'600px',display:'flex',alignItems:'center',justifyContent:'center'}}>
<SpinnerText data-id="spinner-test" data-name="Spinner Text" intervalMs={800} style={{width:'300px',height:'40px'}}/>
</div>;}
"""
            page.goto('about:blank')
            record=page.request.get(project_url).json()
            response=page.request.post(project_url,data={'project':project,'expectedRevision':record['revision']})
            assert response.ok,response.text()
            page.goto(ready['origin']+'/builder/'+project_id)
            expect(page.locator('[data-canvas-viewport]').first).to_be_visible(timeout=60000)
            for _ in range(120):
                frame=next((f for f in page.frames if f.locator('[data-spinner-text-message]').count()),None)
                if frame: break
                page.wait_for_timeout(250)
            assert frame, 'Spinner Text missing in canvas'
            message=frame.locator('[data-spinner-text-message]').first
            root=frame.locator('[data-spinner-text]').first
            expect(root).to_be_visible()
            seen=set()
            for _ in range(24):
                seen.add(message.text_content())
                page.wait_for_timeout(200)
            assert {'Processando...','Analisando informações...','Preparando resultados...','Finalizando...'} <= seen,seen
            icon=frame.locator('[data-spinner-text-icon]').first
            box=root.bounding_box()
            ib=icon.bounding_box()
            assert box and ib and ib['x']>=box['x']-1 and ib['x']+ib['width']<=box['x']+box['width']+1
            assert abs((ib['y']+ib['height']/2)-(box['y']+box['height']/2))<2
            page.emulate_media(reduced_motion='reduce')
            expect(frame.locator('[data-spinner-text-rotation]').first).to_have_css('animation-name','none')
            browser.close()
    finally:
        manager.close()
