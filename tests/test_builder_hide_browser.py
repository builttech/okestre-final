"""Regression: Hide property and Layers eye must persist visibility."""
import os
import time
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from okestre_desktop.builder import BuilderManager

def test_hide_and_show_layer(tmp_path):
    manager=BuilderManager(tmp_path,'http://127.0.0.1:45678')
    stage=os.environ.get("OKESTRE_TEST_HIDE_STAGE")
    if stage == 'native-rollback':
        manager.bundle=Path(__file__).parents[1]/'outputs'/'builder-native-rollback-check'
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
                if (record.get('project') or {}).get('files',{}).get('app/page.client.tsx'):
                    break
                time.sleep(.15)
            project=record['project']
            project['files']['app/page.client.tsx']="""'use client';
/** @canvas {"viewports":[{"id":"desktop","label":"Desktop","width":800,"isPrimary":true,"order":0}],"positions":{"desktop":{"x":0,"y":0}}} */
import React from 'react';
export default function Page(){return <div data-id="hide-page" data-name="Page" style={{width:'800px',height:'600px',display:'flex',alignItems:'center',justifyContent:'center',gap:'24px'}}><div data-id="hide-target" data-name="HideTarget" style={{width:'240px',height:'90px',display:'flex',alignItems:'center',backgroundColor:'#eee'}}>Details</div><div data-id="hide-sibling" data-name="Sibling" style={{width:'100px',height:'90px'}}>Sibling</div></div>;}
"""
            page.goto('about:blank')
            record=page.request.get(url).json()
            response=page.request.post(url,data={'project':project,'expectedRevision':record['revision']})
            assert response.ok,response.text()
            page.goto(ready['origin']+'/builder/'+project_id)
            expect(page.locator('[data-canvas-viewport]').first).to_be_visible(timeout=60000)
            for _ in range(160):
                sandbox=next((f for f in page.frames if f.locator('#sandbox-root').count()),None)
                if sandbox: break
                page.wait_for_timeout(250)
            assert sandbox
            target=sandbox.locator('[data-node-id="hide-target"]').first
            expect(target).to_be_visible(timeout=30000)
            box=target.bounding_box()
            page.mouse.click(box['x']+box['width']/2,box['y']+box['height']/2)
            row=page.locator('[data-tool-row]',has=page.get_by_text('Hide',exact=True)).filter(has=page.get_by_role('button',name='Yes',exact=True)).last
            expect(row).to_be_visible(timeout=15000)
            def saved_hidden(hidden):
                import re
                for _ in range(60):
                    code=page.request.get(url).json()['project']['files']['app/page.client.tsx']
                    target_code=code.split('data-id="hide-target"',1)[-1].split('</div>',1)[0]
                    if bool(re.search(r"display\s*:\s*['\"]none['\"]",target_code))==hidden:
                        return
                    page.wait_for_timeout(200)
                raise AssertionError(code)
            row.get_by_role('button',name='Yes',exact=True).click()
            expect(target).to_be_hidden(timeout=8000)
            saved_hidden(True)
            expect(target).to_be_hidden()
            layer=page.locator('[data-layer-node-id="hide-target"]').first
            expect(layer.get_by_title('Show layer',exact=True)).to_be_visible()
            layer.get_by_title('Show layer',exact=True).click()
            expect(target).to_be_visible(timeout=15000)
            expect(target).to_have_css('display','flex')
            saved_hidden(False)
            layer.hover()
            layer.get_by_title('Hide layer',exact=True).click()
            expect(target).to_be_hidden(timeout=8000)
            saved_hidden(True)
            page.reload()
            expect(page.locator('[data-canvas-viewport]').first).to_be_visible(timeout=60000)
            for _ in range(160):
                sandbox=next((f for f in page.frames if f.locator('#sandbox-root').count()),None)
                if sandbox: break
                page.wait_for_timeout(250)
            assert sandbox
            target=sandbox.locator('[data-node-id="hide-target"]').first
            expect(target).to_be_hidden(timeout=15000)
            layer=page.locator('[data-layer-node-id="hide-target"]').first
            layer.click()
            expect(row).to_be_visible()
            row.get_by_role('button',name='No',exact=True).click()
            expect(target).to_be_visible(timeout=15000)
            expect(target).to_have_css('display','flex')
            saved_hidden(False)
            expect(sandbox.locator('[data-node-id="hide-sibling"]').first).to_be_visible()
            browser.close()
    finally:
        manager.close()


def test_hide_master_model(tmp_path):
    manager=BuilderManager(tmp_path,'http://127.0.0.1:45678')
    stage=os.environ.get("OKESTRE_TEST_HIDE_STAGE")
    if stage == 'native-rollback':
        manager.bundle=Path(__file__).parents[1]/'outputs'/'builder-native-rollback-check'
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
                if (record.get('project') or {}).get('files',{}).get('app/page.client.tsx'):
                    break
                time.sleep(.15)
            project=record['project']
            project['files']['components/StaticCard.tsx'] = ''''use client';
import React from 'react';
import {motion} from 'framer-motion';
import {withResponsiveProps} from '@revyme/runtime';
/** @name "StaticCard" */
/** @propMeta {"title":{"type":"plainText","label":"Título"},"count":{"type":"number","label":"Contador"},"color":{"type":"color","label":"Cor"}} */
const variantConfig=[{name:'default',label:'Default',x:0,y:0,isPrimary:true},{name:'selected',label:'Selected',x:500,y:0},{name:'default-hover',label:'Hover',x:0,y:300,interactionType:'hover',parentVariant:'default'}];
const variants={default:{opacity:1}};
function StaticCard({title='Todos',count=0,color='#eeeeee',initialVariant='default',style,...rest}:any){
const [variant,setVariant]=React.useState(initialVariant);
return <motion.div data-id="static-root" data-name="StaticCard" {...rest} style={{position:'relative',width:'280px',minHeight:'160px',padding:'16px',backgroundColor:color,...style}} variants={variants} initial={initialVariant} animate={initialVariant}><nav data-id="tabs" style={{display:'flex',gap:'8px'}}><button data-id="tab" data-name="Aba" data-state={variant} onClick={()=>setVariant(variant==="selected"?"default":"selected")} style={{padding:'12px',backgroundColor:'#ddd',color:'#111'}}>{title} {count}</button></nav><main data-id="panels"><article data-id="panel" data-name="Conteúdo" data-state={variant} style={{padding:'12px',color:'#111'}}>{title}</article></main></motion.div>;
}
export default withResponsiveProps(StaticCard);
'''
            project['files']['app/page.client.tsx'] = ''''use client';
/** @canvas {"viewports":[{"id":"desktop","label":"Desktop","width":800,"isPrimary":true,"order":0}],"positions":{"desktop":{"x":0,"y":0}}} */
import React from 'react';
import StaticCard from '@/components/StaticCard';
export default function Page(){return <div data-id="test-page" style={{width:'800px',height:'600px',display:'flex',gap:'30px',alignItems:'center',justifyContent:'center'}}><StaticCard data-id="first-instance" data-name="First"/><StaticCard data-id="second-instance" data-name="Second"/></div>;}
'''

            page.goto('about:blank')
            record=page.request.get(url).json()
            response=page.request.post(url,data={'project':project,'expectedRevision':record['revision']})
            assert response.ok,response.text()
            page.goto(ready['origin']+'/builder/'+project_id)
            expect(page.locator('[data-canvas-viewport]').first).to_be_visible(timeout=60000)
            for _ in range(160):
                sandbox=next((f for f in page.frames if f.locator('#sandbox-root').count()),None)
                if sandbox: break
                page.wait_for_timeout(250)
            assert sandbox
            instance=sandbox.locator('[data-node-id="first-instance"]').first
            expect(instance).to_be_visible(timeout=30000)
            for _ in range(5):
                if page.get_by_role('button', name='Variables', exact=True).count():
                    break
                box=instance.bounding_box()
                page.mouse.dblclick(box['x']+box['width']*.8,box['y']+box['height']*.85,delay=100)
                page.wait_for_timeout(500)
            target=sandbox.locator('[data-node-id="tab"]').first
            expect(target).to_be_visible(timeout=15000)
            box=target.bounding_box()
            page.mouse.click(box['x']+box['width']/2,box['y']+box['height']/2)
            layer=page.locator('[data-layer-node-id="tab"]').first
            row=page.locator('[data-tool-row]').filter(has=page.get_by_text('Hide',exact=True)).filter(has=page.get_by_role('button',name='Yes',exact=True)).last
            expect(row).to_be_visible(timeout=15000)
            row.get_by_role('button',name='Yes',exact=True).click()
            try:
                expect(target).to_be_hidden(timeout=8000)
                expect(layer.get_by_title('Show layer',exact=True)).to_be_visible(timeout=8000)
            finally:
                print('MASTER AFTER HIDE:',page.request.get(url).json()['project']['files']['components/StaticCard.tsx'])
            layer.get_by_title('Show layer',exact=True).click()
            expect(target).to_be_visible(timeout=15000)
            variables=page.get_by_role('button',name='Variables',exact=True)
            expect(variables).to_be_visible(timeout=15000)
            variables.click()
            page.get_by_title('Add a variable',exact=True).click()
            expect(page.get_by_role('button',name='Plain Text',exact=True)).to_be_visible()
            expect(page.get_by_role('button',name='Number',exact=True)).to_be_visible()
            for label in ('Grupo','Repetidor','Group','Repeater'):
                expect(page.get_by_role('button',name=label,exact=True)).to_have_count(0)
            browser.close()
    finally:
        manager.close()
