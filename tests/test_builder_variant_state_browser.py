"""Conditional connections authored through the real canvas and persisted in a temporary project."""
import time
from playwright.sync_api import sync_playwright, expect
from okestre_desktop.builder import BuilderManager

def test_variant_state_preview(tmp_path):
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
/** @name "RuleCard" */
const variantConfig=[{name:'default',label:'Default',x:0,y:0,isPrimary:true},{name:'selected',label:'Selected',x:0,y:220},{name:'rejected',label:'Rejected',x:0,y:440}];
const variants={default:{opacity:1},selected:{opacity:.8},rejected:{opacity:.6}};
function RuleCard({initialVariant='default',style,...rest}:any){
 return <motion.div data-id="rule-root" data-name="RuleCard" data-variant={initialVariant} {...rest} style={{position:'relative',width:'240px',height:'90px',backgroundColor:'var(--color-surface)',border:'1px solid var(--color-border)',...style}} variants={variants} initial={initialVariant} animate={initialVariant}><span data-id="rule-label" data-name="Label">Rule probe</span></motion.div>;
}
export default withResponsiveProps(RuleCard);
"""
            files['app/page.client.tsx']="""'use client';
/** @canvas {"viewports":[{"id":"desktop","label":"Desktop","width":800,"isPrimary":true,"order":0}],"positions":{"desktop":{"x":0,"y":0}}} */
import React from 'react';
import RuleCard from '@/components/RuleCard';
export default function Page(){return <div data-id="rule-page" data-name="Page" style={{width:'800px',height:'600px',display:'flex',alignItems:'center',justifyContent:'center'}}><RuleCard data-id="rule-instance" data-name="RuleCard" enabled={true}/><RuleCard data-id="rule-instance-2" data-name="RuleCard" enabled={false}/></div>;}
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
            box=instance.bounding_box()
            assert box
            page.mouse.dblclick(box['x']+box['width']/2,box['y']+box['height']/2)
            expect(sandbox.locator('[data-content-root][data-project-component-canvas]')).to_have_count(1,timeout=15000)
            roots=sandbox.locator('[data-content-root] > [data-viewport]')
            expect(roots).to_have_count(3,timeout=15000)
            source=sandbox.locator('[data-viewport="desktop"][data-id="rule-root"]')
            target=sandbox.locator('[data-viewport="selected"][data-id="rule-root"]')
            expect(source).to_be_visible()
            box=source.bounding_box()
            assert box
            page.mouse.click(box['x']+box['width']*.75,box['y']+box['height']*.6)
            handle=page.locator('svg:has(> title:text-is("Drag to connect variants"))')
            expect(handle).to_be_visible(timeout=10000)
            h=handle.bounding_box()
            t=target.bounding_box()
            assert h and t
            page.mouse.move(h['x']+h['width']/2,h['y']+h['height']/2)
            page.mouse.down()
            page.mouse.move(t['x']+t['width']/2,t['y']+t['height']/2,steps=12)
            page.wait_for_timeout(250)
            page.mouse.up()
            action=page.get_by_label('Connection action',exact=True)
            expect(action).to_be_visible(timeout=10000)
            action.select_option('conditional')
            variable=page.get_by_label('Condition variable',exact=True)
            expect(variable).to_have_value('')
            submit=page.get_by_role('button',name='Create Connection',exact=True)
            expect(submit).to_be_disabled()
            expect(submit).to_have_css('opacity','0.45')
            variable.select_option('__create__')
            page.get_by_label('Variable name',exact=True).fill('enabled')
            page.get_by_label('Variable default',exact=True).select_option('true')
            page.get_by_role('button',name='Add variable',exact=True).click()
            expect(variable).to_have_value('enabled')
            expect(submit).to_be_enabled()
            page.get_by_role('button',name='+ Add action',exact=True).click()
            page.get_by_label('Action 1 variable',exact=True).select_option('enabled')
            page.get_by_label('Action 1 type',exact=True).select_option('toggle')
            page.get_by_label('Condition operator',exact=True).select_option('false')
            page.get_by_label('False destination',exact=True).select_option('rejected')
            page.get_by_role('button',name='Create Connection',exact=True).click()
            node=page.locator('[data-variant-condition-node]')
            expect(node).to_be_visible(timeout=15000)
            expect(page.locator('[data-condition-branch="true"]')).to_have_count(1)
            expect(page.locator('[data-condition-branch="false"]')).to_have_count(1)
            expect(node).to_contain_text('Actions + If / Else')
            for _ in range(100):
                stored=page.request.get(url).json()['project']['files']['components/RuleCard.tsx']
                if '__okestreSetLocal' in stored and 'actions' in stored: break
                page.wait_for_timeout(250)
            assert '__okestreSetLocal' in stored and 'actions' in stored,stored
            # Return from the master to the page using the authenticated editor.
            preview=page
            preview.on('pageerror',lambda error: print('preview error:',str(error)[:500]))
            preview.get_by_role('button',name='Home',exact=True).click()
            expect(sandbox.locator('[data-content-root][data-project-component-canvas]')).to_have_count(0,timeout=15000)
            expect(preview.locator('[data-canvas-viewport]').first).to_be_visible(timeout=30000)
            origin=preview.evaluate('window.__OKESTRE_BUILDER__.preview')
            preview.locator('[data-tutorial="header-preview-button"]').click(force=True)
            for _ in range(120):
                frame=next((f for f in preview.frames if f.url.startswith(origin+'/') and f.locator('[data-variant]').count()>=2),None)
                if frame: break
                preview.wait_for_timeout(250)
            assert frame, [(f.url,f.locator('[data-variant]').count()) for f in preview.frames]
            cards=frame.get_by_text('Rule probe',exact=True)
            expect(cards).to_have_count(2)
            first=cards.nth(0).locator('xpath=ancestor::*[@data-variant][1]')
            second=cards.nth(1).locator('xpath=ancestor::*[@data-variant][1]')
            expect(first).to_have_attribute('data-variant','default')
            expect(second).to_have_attribute('data-variant','default')
            cards.nth(0).click()
            expect(first).to_have_attribute('data-variant','selected')
            expect(second).to_have_attribute('data-variant','default')
            cards.nth(1).click()
            expect(second).to_have_attribute('data-variant','rejected')
            expect(first).to_have_attribute('data-variant','selected')
            browser.close()
    finally:
        manager.close()
