"""Independent CMS Single Record authoring across component variants."""
import time
import pytest
from playwright.sync_api import sync_playwright, expect
from okestre_desktop.builder import BuilderManager

def test_cms_variant_record(tmp_path):
    manager=BuilderManager(tmp_path,'http://127.0.0.1:45678')
    try:
        ready=manager.start(1)
        with sync_playwright() as pw:
            browser=pw.chromium.launch(channel='msedge',headless=True)
            page=browser.new_page(viewport={'width':1600,'height':1000})
            page.goto(ready['url'])
            expect(page.locator('[data-canvas-viewport]').first).to_be_visible(timeout=60000)
            base=ready['origin']+'/api/local/projects'
            project_id=page.request.get(base).json()['projects'][0]['id']
            url=base+'/'+project_id
            for _ in range(100):
                record=page.request.get(url).json()
                if record.get('project') and record['project'].get('files',{}).get('app/page.client.tsx'):
                    break
                time.sleep(.15)
            project=record['project']
            files=project['files']
            files['components/RuleCard.tsx']="""'use client';
import React, {useState,useEffect} from 'react';
import {motion} from 'framer-motion';
import {withResponsiveProps} from '@revyme/runtime';
import services from '@/cms/services.json';
/** @name "RuleCard" */
const variantConfig=[{name:'default',label:'Default',x:0,y:0,isPrimary:true},{name:'selected',label:'Selected',x:0,y:220},{name:'rejected',label:'Rejected',x:0,y:440}];
const variants={default:{opacity:1,width:'240px'},selected:{opacity:1,width:'240px'},rejected:{opacity:.6}};
function RuleCard({initialVariant='default',style,...rest}:any){
 return <motion.div data-id="rule-root" data-name="RuleCard" data-variant={initialVariant} {...rest} style={{position:'relative',width:'240px',height:'140px',backgroundColor:'var(--color-surface)',border:'1px solid var(--color-border)',...style}} variants={variants} initial={initialVariant} animate={initialVariant}><div data-id="cms-query-test" data-name="Services" style={{position:"relative",width:"200px",height:"90px",backgroundColor:"#ddd"}}>{services.filter(item => item._id === "a").slice(0, 1).map((item, idx) => <div data-id="cms-row" key={idx} style={{width:"140px",height:"35px"}}><span data-id="rule-label" data-name="Title">{item.title}</span></div>)}</div><span data-id="stable-label">Read more</span></motion.div>;
}
export default withResponsiveProps(RuleCard);
"""
            files['cms/services.schema.json']='{"name":"Services","slug":"services","fields":[{"id":"title","name":"Title","type":"text"}]}'
            files['cms/services.json']='[{"_id":"a","_slug":"strategy","_status":"published","title":"Strategy"},{"_id":"b","_slug":"product","_status":"published","title":"Product"},{"_id":"c","_slug":"software","_status":"published","title":"Software"}]'
            files['app/page.client.tsx']="""'use client';
/** @canvas {"viewports":[{"id":"desktop","label":"Desktop","width":800,"isPrimary":true,"order":0}],"positions":{"desktop":{"x":0,"y":0}}} */
import React from 'react';
import RuleCard from '@/components/RuleCard';
export default function Page(){return <div data-id="rule-page" data-name="Page" style={{width:'800px',height:'600px',display:'flex',alignItems:'center',justifyContent:'center'}}><RuleCard data-id="rule-instance" data-name="RuleCard"/><RuleCard data-id="other-instance" data-name="Other" initialVariant="selected"/></div>;}
"""
            page.goto('about:blank')
            record=page.request.get(url).json()
            response=page.request.post(url,data={'project':project,'expectedRevision':record['revision']})
            assert response.ok,response.text()
            page.goto(ready['origin']+'/builder/'+project_id)
            expect(page.locator('[data-canvas-viewport]').first).to_be_visible(timeout=60000)
            for _ in range(120):
                sandbox=next((f for f in page.frames if f.locator('#sandbox-root').count()),None)
                if sandbox: break
                page.wait_for_timeout(250)
            assert sandbox
            instance=sandbox.locator('[data-node-id="rule-instance"]').first
            expect(instance).to_be_visible(timeout=30000)
            component_canvas=sandbox.locator('[data-content-root][data-project-component-canvas]')
            page.wait_for_timeout(700)
            for _ in range(5):
                if component_canvas.count():break
                box=instance.bounding_box()
                assert box
                page.mouse.dblclick(box['x']+box['width']*.75,box['y']+box['height']*.925,delay=100)
                page.wait_for_timeout(500)
            expect(component_canvas).to_have_count(1,timeout=15000)
            roots=sandbox.locator('[data-content-root] > [data-viewport]')
            expect(roots).to_have_count(3,timeout=15000)
            def root(vp):
                return sandbox.locator(f'[data-viewport="{vp}"][data-id="rule-root"]')
            def select_query(vp):
                node=root(vp).locator('[data-id="cms-query-test"]').first
                expect(node).to_be_visible(timeout=15000)
                b=node.bounding_box()
                assert b
                page.mouse.click(b['x']+b['width']*.9,b['y']+b['height']*.85)
                expect(page.get_by_label('CMS single record',exact=True)).to_be_visible(timeout=10000)
            def title(vp):
                return root(vp).locator('[data-id="rule-label"]').first
            select_query('selected')
            expect(page.get_by_label('CMS single record',exact=True)).to_have_value('a')
            expect(page.get_by_label('CMS record source',exact=True)).to_have_value('inherit')
            page.get_by_label('CMS single record',exact=True).select_option('b')
            expect(title('selected')).to_have_text('Product',timeout=15000)
            expect(title('desktop')).to_have_text('Strategy')
            expect(title('rejected')).to_have_text('Strategy')
            expect(page.get_by_label('CMS record source',exact=True)).to_have_value('variant')
            # Reset the selected override, then set it again; third variant is covered by unit tests.
            page.get_by_text('Reset Record Override',exact=True).click()
            expect(title('selected')).to_have_text('Strategy',timeout=15000)
            expect(page.get_by_label('CMS record source',exact=True)).to_have_value('inherit')
            page.get_by_label('CMS single record',exact=True).select_option('b')
            expect(title('selected')).to_have_text('Product',timeout=15000)
            select_query('desktop')
            expect(page.get_by_label('CMS single record',exact=True)).to_have_value('a')
            page.get_by_label('CMS single record',exact=True).select_option('c')
            expect(title('desktop')).to_have_text('Software',timeout=15000)
            expect(title('selected')).to_have_text('Product')
            for _ in range(100):
                stored=page.request.get(url).json()['project']['files']['components/RuleCard.tsx']
                if 'useResponsiveListConfig' in stored and '"selected"' in stored and '"recordId":"c"' in stored:break
                page.wait_for_timeout(200)
            assert 'useResponsiveListConfig' in stored and '"selected"' in stored and '"recordId":"c"' in stored,stored
            page.goto(ready['origin']+'/builder/'+project_id)
            expect(page.locator('[data-canvas-viewport]').first).to_be_visible(timeout=60000)
            page.locator('[data-tutorial="header-preview-button"]').click(force=True)
            origin=page.evaluate('window.__OKESTRE_BUILDER__.preview')
            for _ in range(120):
                preview=next((f for f in page.frames if f.url.startswith(origin+'/') and f.locator('[data-id="rule-instance"]').count()),None)
                if preview:break
                page.wait_for_timeout(250)
            assert preview
            expect(preview.locator('[data-id="rule-instance"] [data-id="rule-label"]')).to_have_text('Software')
            expect(preview.locator('[data-id="other-instance"] [data-id="rule-label"]')).to_have_text('Product')
            browser.close()
    finally:
        manager.close()
