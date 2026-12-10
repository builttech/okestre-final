"""Native overlays inside reusable component masters and isolated instances."""
import time
import pytest
from playwright.sync_api import sync_playwright, expect
from okestre_desktop.builder import BuilderManager

@pytest.mark.parametrize('kind,interaction',[('Dropdown nativo','Hover'),('Modal nativo','Click'),('Direita','Click')])
def test_component_native_overlay(tmp_path,kind,interaction):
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
const variants={default:{opacity:1,width:'240px'},selected:{opacity:1,width:'240px'},rejected:{opacity:.6}};
function RuleCard({initialVariant='default',style,...rest}:any){
 return <motion.div data-id="rule-root" data-name="RuleCard" data-variant={initialVariant} {...rest} style={{position:'relative',overflow:'hidden',contain:'paint',width:'240px',height:'140px',backgroundColor:'var(--color-surface)',border:'1px solid var(--color-border)',...style}} variants={variants} initial={initialVariant} animate={initialVariant}><button data-id="cms-query-test" data-name="Open Overlay" style={{position:"relative",width:"200px",height:"90px",backgroundColor:"#ddd"}} onClick={e=>e.currentTarget.dataset.clicked="yes"}>Open overlay</button><span data-id="stable-label">Read more</span></motion.div>;
}
export default withResponsiveProps(RuleCard);
"""
            files['app/page.client.tsx']="""'use client';
/** @canvas {"viewports":[{"id":"desktop","label":"Desktop","width":800,"isPrimary":true,"order":0}],"positions":{"desktop":{"x":0,"y":0}}} */
import React from 'react';
import RuleCard from '@/components/RuleCard';
export default function Page(){return <div data-id="root" data-name="Page" style={{width:'800px',height:'600px',display:'flex',alignItems:'center',justifyContent:'center'}}><RuleCard data-id="rule-instance" data-name="RuleCard"/><RuleCard data-id="other-instance" data-name="Other" initialVariant="selected"/></div>;}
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
            node=root('desktop').locator('[data-id="cms-query-test"]').first
            expect(node).to_be_visible(timeout=15000)
            b=node.bounding_box()
            assert b
            page.mouse.click(b['x']+b['width']*.8,b['y']+b['height']*.6)
            add=page.get_by_title('Add overlay',exact=True)
            expect(add).to_be_visible(timeout=15000)
            add.click()
            menu=page.get_by_role('menu',name='Adicionar overlay')
            expect(menu.get_by_role('button',name='Modal nativo',exact=False)).to_be_enabled()
            expect(menu.get_by_role('button',name='Direita',exact=True)).to_be_enabled()
            menu.get_by_role('button',name=kind,exact=False).click()
            if interaction=='Hover':
                page.get_by_text('Show On',exact=True).wait_for(timeout=10000)
                page.get_by_role('combobox').filter(has=page.get_by_role('option',name='Hover',exact=True)).select_option('hover')
            for _ in range(100):
                source=page.request.get(url).json()['project']['files']['components/RuleCard.tsx']
                if 'cleanupNativeTrigger' in source and '"trigger":"'+interaction.lower()+'"' in source:break
                page.wait_for_timeout(200)
            assert 'cleanupNativeTrigger' in source and '"trigger":"'+interaction.lower()+'"' in source,source
            assert 'ovFind(' in source,source
            page.goto(ready['origin']+'/builder/'+project_id)
            expect(page.locator('[data-canvas-viewport]').first).to_be_visible(timeout=60000)
            page.locator('[data-tutorial="header-preview-button"]').click(force=True)
            origin=page.evaluate('window.__OKESTRE_BUILDER__.preview')
            preview=None
            for _ in range(150):
                preview=next((f for f in page.frames if f.url.startswith(origin+'/') and f.locator('[data-id="rule-instance"]').count()),None)
                if preview:break
                page.wait_for_timeout(250)
            assert preview
            first=preview.locator('[data-id="rule-instance"]')
            second=preview.locator('[data-id="other-instance"]')
            a=first.locator('[data-id="cms-query-test"]')
            b=second.locator('[data-id="cms-query-test"]')
            if interaction=='Hover': b.hover()
            else:
                b.click()
                expect(b).to_have_attribute('data-clicked','yes')
            overlay=second.locator('[data-overlay]')
            expect(overlay).to_be_visible(timeout=8000)
            expect(first.locator('[data-overlay]')).to_have_count(0)
            assert overlay.evaluate("e=>e.matches(':popover-open')")
            if kind=='Dropdown nativo':
                overlay.hover()
                expect(overlay).to_be_visible()
                preview.locator('[data-id="root"]').hover(position={'x':5,'y':5})
            else:
                expect(overlay.get_by_role('dialog')).to_be_visible()
                rect=overlay.bounding_box()
                assert rect and rect['width']>240 and rect['height']>140,rect
                overlay.get_by_role('button',name='Fechar').click()
            expect(overlay).to_have_count(0,timeout=8000)
            if interaction=='Hover':a.hover()
            else:a.click()
            expect(first.locator('[data-overlay]')).to_be_visible(timeout=8000)
            expect(second.locator('[data-overlay]')).to_have_count(0)
            browser.close()
    finally:
        manager.close()
