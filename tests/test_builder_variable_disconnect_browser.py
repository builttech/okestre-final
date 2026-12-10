"""Connection-level animation authoring and real runtime playback."""
import time
import pytest
from playwright.sync_api import sync_playwright, expect
from okestre_desktop.builder import BuilderManager

def test_disconnect_text_variable(tmp_path):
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
import {withResponsiveProps,RevymeSplitText} from '@revyme/runtime';
/** @name "RuleCard" */
/** @propMeta {"content":{"type":"plainText"}} */
const variantConfig=[{name:'default',label:'Default',x:0,y:0,isPrimary:true},{name:'selected',label:'Selected',x:0,y:220},{name:'rejected',label:'Rejected',x:0,y:440}];
const variants={default:{opacity:1,width:'240px'},selected:{opacity:1,width:'240px'},rejected:{opacity:.6}};
function RuleCard({initialVariant='default',content='Original text',style,...rest}:any){
 return <motion.div data-id="rule-root" data-name="RuleCard" data-variant={initialVariant} {...rest} style={{position:'relative',width:'240px',height:'140px',backgroundColor:'var(--color-surface)',border:'1px solid var(--color-border)',...style}} variants={variants} initial={initialVariant} animate={initialVariant}><motion.h2 data-id="rule-label" data-name="Label" style={{fontSize:18,color:'#222'}} data-text-anim='{"animationType":"word","opacity":0}'><RevymeSplitText spec={{animationType:'word',opacity:0}}>{content}</RevymeSplitText></motion.h2><motion.p data-id="stable-label" data-name="Other text" style={{fontSize:14,color:'#222'}}>{content}</motion.p></motion.div>;
}
export default withResponsiveProps(RuleCard);
"""
            files['app/page.client.tsx']="""'use client';
/** @canvas {"viewports":[{"id":"desktop","label":"Desktop","width":800,"isPrimary":true,"order":0}],"positions":{"desktop":{"x":0,"y":0}}} */
import React from 'react';
import RuleCard from '@/components/RuleCard';
export default function Page(){return <div data-id="rule-page" data-name="Page" style={{width:'800px',height:'600px',display:'flex',alignItems:'center',justifyContent:'center'}}><RuleCard data-id="rule-instance" data-name="RuleCard"/><RuleCard data-id="other-instance" data-name="Other" initialVariant="rejected"/></div>;}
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
            inspector=page.locator('[data-properties-panel]')
            def select_text(vp,id):
                node=sandbox.locator(f'[data-viewport="{vp}"][data-id="rule-root"] [data-id="{id}"]')
                expect(node).to_be_visible(timeout=15000)
                box=node.bounding_box()
                assert box
                page.mouse.click(box['x']+box['width']*.5,box['y']+box['height']*.5)
            select_text('selected','rule-label')
            pill=inspector.locator('[title="Remove variable binding"]')
            expect(pill).to_be_visible(timeout=15000)
            pill.click()
            expect(pill).to_have_count(0,timeout=15000)
            select_text('desktop','rule-label')
            expect(pill).to_be_visible(timeout=15000)
            label=inspector.get_by_text('Content',exact=True).first
            label.click(button='right')
            menu=page.get_by_text('Remove Variable',exact=True)
            expect(menu).to_be_visible(timeout=10000)
            menu.click()
            expect(pill).to_have_count(0,timeout=15000)
            select_text('desktop','stable-label')
            expect(pill).to_be_visible(timeout=15000)
            for _ in range(100):
                stored=page.request.get(url).json()['project']['files']['components/RuleCard.tsx']
                if 'RevymeSplitText' in stored and 'Original text' in stored and 'selected' in stored and stored.count('{content}')==1:break
                page.wait_for_timeout(200)
            assert 'RevymeSplitText' in stored and 'data-text-anim' in stored and stored.count('{content}')==1,stored
            browser.close()
    finally:
        manager.close()
