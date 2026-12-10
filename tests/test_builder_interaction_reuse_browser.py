"""Connection-level animation authoring and real runtime playback."""
import time
import pytest
from playwright.sync_api import sync_playwright, expect
from okestre_desktop.builder import BuilderManager

@pytest.mark.parametrize('mode',['element','multiple'])
def test_exact_text_target_and_reuse(tmp_path,mode):
    split='word'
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
 return <motion.div data-id="rule-root" data-name="RuleCard" data-variant={initialVariant} {...rest} style={{position:'relative',width:'240px',height:'140px',backgroundColor:'var(--color-surface)',border:'1px solid var(--color-border)',...style}} variants={variants} initial={initialVariant} animate={initialVariant}><span data-id="rule-label" data-name="Label">{initialVariant === 'selected' ? 'Teste' : 'Builtt Strategy'}</span><motion.div data-id="rule-frame" data-name="Frame Content" style={{width:140,height:24,backgroundColor:"#888"}}><span data-id="stable-label" data-name="Stable label">Read more</span></motion.div>{initialVariant === 'selected' ? <span key="new-description" data-id="new-description" data-name="Description" style={{display:"block"}}>New description</span> : <span key="old-description" data-id="old-description" data-name="Description" style={{display:"block"}}>Old description</span>}</motion.div>;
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
            source=sandbox.locator('[data-viewport="desktop"][data-id="rule-root"]')
            target=sandbox.locator('[data-viewport="selected"][data-id="rule-root"]')
            expect(source).to_be_visible()
            box=source.bounding_box()
            assert box
            page.mouse.click(box['x']+box['width']*.75,box['y']+box['height']*.92)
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
            animation=page.get_by_label('Interaction animation',exact=True)
            expect(animation).to_be_visible(timeout=10000)
            animation.select_option('text')
            page.get_by_label('Animation target',exact=True).select_option(mode)
            page.get_by_label('Layer matching',exact=True).select_option('automatic')
            # Both Description branches have the same layer name but distinct IDs.
            desc=page.locator('label[title="old-description"] input')
            expect(desc).to_be_visible()
            desc.check()
            if mode=='multiple':
                expect(page.locator('label[title="rule-label"] input')).to_be_checked()
            page.get_by_label('Text animation preset',exact=True).select_option('Editorial Wipe')
            page.get_by_label('Text animation split',exact=True).select_option('word')
            page.get_by_role('button',name='Play Animation',exact=True).click()
            page.get_by_role('button',name='Create Connection',exact=True).click()
            for _ in range(100):
                stored=page.request.get(url).json()['project']['files']['components/RuleCard.tsx']
                if '@okestre-edge-motion:start' in stored:break
                page.wait_for_timeout(200)
            assert '@okestre-edge-motion:start' in stored,stored
            assert '"old-description"' in stored and '"preset":"text"' in stored,stored
            source=sandbox.locator('[data-viewport="desktop"][data-id="rule-root"]')
            expect(source).to_be_visible(timeout=15000)
            b=source.bounding_box()
            page.mouse.click(b['x']+b['width']*.75,b['y']+b['height']*.92)
            inspector=page.locator('[data-properties-panel]')
            inspector.get_by_text('Selected',exact=True).first.click()
            expect(page.get_by_label('Interaction animation',exact=True)).to_have_value('text')
            expect(page.get_by_label('Animation target',exact=True)).to_have_value(mode)
            expect(page.locator('label[title="old-description"] input')).to_be_checked()
            page.get_by_role('button',name='Update',exact=True).click()
            # One action on the primary variant adds linked fallback interactions.
            reuse=page.get_by_role('button',name='Reuse Primary Interactions · All Variants',exact=True)
            expect(reuse).to_be_visible()
            reuse.click()
            for _ in range(100):
                stored=page.request.get(url).json()['project']['files']['components/RuleCard.tsx']
                if "from: '*'" in stored and '"reuse"' in stored:break
                page.wait_for_timeout(200)
            assert "from: '*'" in stored and '"reuse"' in stored,stored
            # Reopen the page, then test its actual Preview rather than a simulated card.
            page.goto(ready['origin']+'/builder/'+project_id)
            expect(page.locator('[data-canvas-viewport]').first).to_be_visible(timeout=60000)
            page.locator('[data-tutorial="header-preview-button"]').click(force=True)
            origin=page.evaluate('window.__OKESTRE_BUILDER__.preview')
            for _ in range(120):
                preview=next((f for f in page.frames if f.url.startswith(origin+'/') and f.locator('[data-okestre-edge-root]').count()),None)
                if preview:break
                page.wait_for_timeout(250)
            assert preview,'Preview did not render component with animation'
            root=preview.locator('[data-id="rule-instance"][data-okestre-edge-root]')
            other=preview.locator('[data-id="other-instance"][data-okestre-edge-root]')
            expect(other).to_have_attribute('data-variant','rejected')
            expect(root).to_have_attribute('data-variant','default')
            expect(root.locator('[data-id="rule-label"]')).to_have_text('Builtt Strategy')
            expect(other.locator('[data-id="rule-label"]')).to_have_text('Builtt Strategy')
            expect(root.locator('[data-id="old-description"]')).to_have_text('Old description')
            preview.evaluate("""() => {
              window.__contentCalls=[];
              const original=Element.prototype.animate;
              Element.prototype.animate=function(frames,options){
                if(this.hasAttribute('data-okestre-content-exit')||this.hasAttribute('data-okestre-text-unit')){
                  window.__contentCalls.push({id:this.getAttribute('data-id'),exit:this.getAttribute('data-okestre-content-exit'),unit:this.getAttribute('data-okestre-text-unit'),text:this.textContent,instance:this.closest('[data-okestre-edge-root]')?.getAttribute('data-id'),frames,options});
                }
                return original.call(this,frames,options);
              };
            }""")
            root.click(position={'x':220,'y':125})
            expect(root).to_have_attribute('data-variant','selected')
            expect(root.locator('[data-id="rule-label"]')).to_have_text('Teste')
            preview.wait_for_function("window.__contentCalls.some(c=>c.unit==='word' && c.text==='New')")
            calls=preview.evaluate('window.__contentCalls')
            expected=['New','description']+(['Teste'] if mode=='multiple' else [])
            assert sorted(c['text'] for c in calls if c['unit']=='word')==sorted(expected),calls
            expect(preview.locator('[data-okestre-text-overlay]')).to_have_count(0,timeout=8000)
            expect(root.locator('[data-id="stable-label"]')).to_have_text('Read more')
            expect(other).to_have_attribute('data-variant','rejected')
            preview.evaluate('window.__contentCalls=[]')
            other.click(position={'x':220,'y':125})
            expect(other).to_have_attribute('data-variant','selected')
            preview.wait_for_function("window.__contentCalls.some(c=>c.unit==='word' && c.text==='New')")
            calls=preview.evaluate('window.__contentCalls')
            assert sorted(c['text'] for c in calls if c['unit']=='word')==sorted(expected),calls
            expect(preview.locator('[data-okestre-text-overlay]')).to_have_count(0,timeout=8000)
            browser.close()
    finally:
        manager.close()
