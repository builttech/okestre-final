"""Exercise visual states on the preview and standalone Next app."""
import os,json
from pathlib import Path
import pytest
from playwright.sync_api import sync_playwright,expect
import test_builder_stage3_browser as harness

ROOT=Path(__file__).resolve().parents[1]
WORK=ROOT/'outputs/states-proof'
BUNDLE=Path(os.getenv('STATES_BUNDLE',ROOT/'outputs/builder-visual'))

@pytest.fixture(scope='module')
def sites():
    with pytest.MonkeyPatch.context() as mp:
        mp.setattr(harness,'PROOF',WORK/'app')
        mp.setattr(harness,'BUNDLE',BUNDLE)
        assert (WORK/'app/.next/BUILD_ID').is_file()
        yield from harness.sites.__wrapped__(None)

@pytest.mark.parametrize('engine',['chromium','firefox','webkit'])
def test_states(sites,engine):
    raw=(WORK/'fixture.json').read_text(encoding='utf8')
    with sync_playwright() as pw:
        browser=getattr(pw,engine).launch()
        try:
            for key,url in sites.items():
                print(engine,key,flush=True)
                page=browser.new_page(viewport={'width':390,'height':660})
                errors=[]
                page.on('pageerror',lambda err:errors.append(str(err)))
                if key=='preview':
                    page.add_init_script("""window.addEventListener('message',e=>{
                    if(e.data?.type==='preview:ready')window.postMessage({type:'preview:project-files',files:Object.entries("""+raw+""")},location.origin)})""")
                page.goto(url,wait_until='networkidle')

                page.set_default_timeout(5000)
                def card(name):
                    return page.locator('[data-id="'+name+'"]').first
                def state(name,value=''):
                    expect(card(name)).to_have_attribute('data-variant','default'+('-'+value if value else ''))
                    expect(card(name).locator('span').first).to_have_css('color','rgb(255, 0, 0)' if value else 'rgb(0, 0, 0)')
                state('Pick')
                card('Pick').hover()
                state('Pick','hover')
                card('Pick').click()
                state('Pick','hover-and-selected')
                page.mouse.move(380,600)
                state('Pick','selected')
                expect(page.locator('[data-id=Pick]').nth(1)).to_have_attribute('data-variant','default')
                card('Pick').press('Space')
                state('Pick')
                card('Box').locator('input').check()
                state('Box','checked')
                card('Box').locator('input').uncheck()
                state('Box')
                entry=card('Entry').locator('input')
                entry.fill('invalid')
                state('Entry','invalid')
                entry.fill('a@b.com')
                state('Entry','filled')
                entry.fill('')
                entry.evaluate('el=>el.readOnly=true')
                state('Entry','read-only')
                card('Within').locator('input').focus()
                state('Within','focus-within')
                page.keyboard.press('Tab')
                state('VisibleKey','focus-visible')
                state('Within')
                card('Disclosure').click()
                state('Disclosure','expanded')
                card('Disclosure').click()
                state('Disclosure')
                card('Popup').locator('summary').click()
                state('Popup','open')
                card('Popup').locator('summary').click()
                state('Popup')
                if 'components/RuleCard.tsx' in json.loads(raw):
                    probe=card('rule-root')
                    probe.click()
                    expect(probe).to_have_attribute('data-variant','default-hover-and-selected')
                    expect(probe.locator('span')).to_have_css('color','rgb(10, 90, 230)')
                    page.mouse.move(380,600)
                    expect(probe).to_have_attribute('data-variant','default-selected')
                    expect(probe.locator('span')).not_to_have_css('color','rgb(10, 90, 230)')
                if 'components/Opener.tsx' in json.loads(raw):
                    trigger=card('main-trigger')
                    trigger.click()
                    expect(card('overlay-main-1')).to_be_visible()
                    expect(trigger).to_have_attribute('data-variant','default-open')
                    page.mouse.click(380,620)
                    expect(card('overlay-main-1')).not_to_be_visible()
                    expect(trigger).to_have_attribute('data-variant','default')
                assert not errors,errors
                page.close()
        finally:
            browser.close()

import time
from okestre_desktop.builder import BuilderManager
def test_states_canvas(tmp_path):
    manager=BuilderManager(tmp_path,'http://127.0.0.1:45678')
    manager.bundle=BUNDLE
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
const variantConfig=[{name:'default',label:'Default',x:0,y:0,isPrimary:true},{name:'selected',label:'Other',x:0,y:220},{name:'rejected',label:'Rejected',x:0,y:440}];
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

            for count,label in enumerate(['Selected','Hover','Hover + Selected'],4):
                add=page.locator('[title="Add interaction state"]').first
                expect(add).to_be_visible(timeout=10000)
                add.dispatch_event('click',{'clientX':650,'clientY':300})
                if count==4:
                    for item in ['Focus Within','Focus Visible','Selected','Checked','Open','Expanded','Filled','Invalid','Read Only']:
                        expect(page.get_by_text(item,exact=True).last).to_be_attached()
                page.get_by_text(label,exact=True).last.click(timeout=4000)
                expect(roots).to_have_count(count,timeout=10000)
                page.wait_for_timeout(900)
            expect(sandbox.locator('[data-viewport="default-hover-and-selected"] [data-id="rule-label"]').first).to_be_attached()
            for _ in range(50):
                saved=page.request.get(url).json()['project']['files']['components/RuleCard.tsx']
                if 'hover-and-selected' in saved: break
                page.wait_for_timeout(200)
            assert 'hover-and-selected' in saved
            WORK.mkdir(exist_ok=True)
            (WORK/'canvas.tsx').write_text(saved,encoding='utf8')
            fixture=WORK/'fixture.json'
            if fixture.exists() and 'components/RuleCard.tsx' in json.loads(fixture.read_text(encoding='utf8')):
                page.goto('about:blank')
                record=page.request.get(url).json()
                project=record['project']
                project['files']['components/RuleCard.tsx']=json.loads(fixture.read_text(encoding='utf8'))['components/RuleCard.tsx']
                assert page.request.post(url,data={'project':project,'expectedRevision':record['revision']}).ok
                page.close()
                page=browser.new_page(viewport={'width':1600,'height':1000})
                page.goto(ready['url'])
                page.goto(ready['origin']+'/builder/'+project_id)
                expect(page.locator('[data-canvas-viewport]').first).to_be_visible(timeout=60000)
                for _ in range(120):
                    sandbox=next((f for f in page.frames if f.locator('#sandbox-root').count()),None)
                    if sandbox: break
                    page.wait_for_timeout(250)
                assert sandbox
                page.wait_for_timeout(2000)
                for _ in range(3):
                    if sandbox.locator('[data-content-root][data-project-component-canvas]').count(): break
                    instance=sandbox.locator('[data-node-id="rule-instance"]').first
                    expect(instance).to_be_visible(timeout=15000)
                    box=instance.bounding_box()
                    page.mouse.dblclick(box['x']+box['width']*.8,box['y']+box['height']*.65)
                    page.wait_for_timeout(1200)
                expect(sandbox.locator('[data-content-root][data-project-component-canvas]')).to_have_count(1,timeout=5000)
                expect(sandbox.locator('[data-viewport="default-hover-and-selected"] [data-id="rule-label"]').first).to_have_css('color','rgb(10, 90, 230)',timeout=12000)
                expect(sandbox.locator('[data-viewport="desktop"] [data-id="rule-label"]').first).not_to_have_css('color','rgb(10, 90, 230)')
            browser.close()
    finally:
        manager.close()
