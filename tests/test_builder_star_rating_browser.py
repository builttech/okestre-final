"""Real Builder preview regression for Star Rating pointer and keyboard focus."""
import json
import re
import time
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from okestre_desktop.builder import BuilderManager

ROOT=Path(__file__).resolve().parents[1]

def test_star_rating_pointer_focus(tmp_path):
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
            source=(ROOT/'builder/StarRating.ts').read_text(encoding='utf-8')
            project['files']['components/StarRating.tsx']=json.loads(re.search(r'export const STAR_RATING_COMPONENT = (.*);',source).group(1))
            project['files']['app/page.client.tsx']="""'use client';
/** @canvas {"viewports":[{"id":"desktop","label":"Desktop","width":800,"isPrimary":true,"order":0}],"positions":{"desktop":{"x":0,"y":0}}} */
import React from 'react';
import StarRating from '@/components/StarRating';
export default function Page(){return <div data-id="rating-test-root" data-name="Frame" style={{width:'800px',minHeight:'600px',display:'flex',alignItems:'center',justifyContent:'center'}}>
<StarRating data-id="rating-test" data-name="Star Rating" allowHalf={true} showValue={true} style={{width:'320px',height:'100px'}}/>
</div>;}
"""
            page.goto('about:blank')
            record=page.request.get(project_url).json()
            response=page.request.post(project_url,data={'project':project,'expectedRevision':record['revision']})
            assert response.ok,response.text()
            page.goto(ready['origin']+'/builder/'+project_id)
            expect(page.locator('[data-canvas-viewport]').first).to_be_visible(timeout=60000)
            preview_origin=page.evaluate('window.__OKESTRE_BUILDER__.preview')
            page.locator('[data-tutorial="header-preview-button"]').click(force=True)
            for _ in range(120):
                frame=next((f for f in page.frames if f.url.startswith(preview_origin+'/') and f.locator('[data-star-slider]').count()),None)
                if frame: break
                page.wait_for_timeout(250)
            assert frame, [(f.url, f.locator('[data-star-slider]').count()) for f in page.frames]
            slider=frame.locator('[data-star-slider]').first
            expect(slider).to_be_visible()
            star=slider.locator('[data-rating-star="5"]')
            box=star.bounding_box()
            assert box
            star.click(position={'x':box['width']*.75,'y':box['height']*.5})
            expect(slider).to_have_attribute('aria-valuenow','5')
            expect(slider).to_have_css('outline-style','none')
            expect(slider).to_have_css('box-shadow','none')
            expect(slider).to_have_css('border-top-width','0px')
            slider.press('ArrowLeft')
            expect(slider).to_have_attribute('aria-valuenow','4.5')
            expect(slider).to_have_css('outline-style','solid')
            expect(slider).to_have_css('outline-width','1px')
            star.click(position={'x':box['width']*.75,'y':box['height']*.5})
            expect(slider).to_have_attribute('aria-valuenow','5')
            expect(slider).to_have_css('outline-style','none')
            expect(slider).to_have_css('box-shadow','none')
            browser.close()
    finally:
        manager.close()
