"""Regression: project backdrop follows the preview theme in component masters."""
import time
from playwright.sync_api import sync_playwright, expect
from okestre_desktop.builder import BuilderManager

def test_project_canvas_background(tmp_path):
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
            url=base+'/'+project_id
            for _ in range(100):
                record=page.request.get(url).json()
                if record.get('project') and record['project'].get('files',{}).get('app/page.client.tsx'):
                    break
                time.sleep(.15)
            project=record['project']
            files=project['files']
            # Custom colors deliberately differ from both Okestre chrome themes.
            files['app/globals.css'] += "\n:root { --color-background:#f0e5d2; --color-text:#272118; }\n:root.dark { --color-background:#172d40; --color-text:#eee9df; }"
            files['components/ThemeCard.tsx']="""'use client';
import React,{useState,useEffect} from 'react';
import {motion} from 'framer-motion';
import {withResponsiveProps} from '@revyme/runtime';
/** @name "ThemeCard" */
const variantConfig=[{name:'default',label:'ThemeCard',x:0,y:0,isPrimary:true},{name:'other',label:'Other',x:350,y:0}];
const variants={default:{},other:{backgroundColor:'#e6b5ab'}};
function ThemeCard({style,initialVariant='default',...rest}:any){
 const [variant,setVariant]=useState(initialVariant);
 useEffect(()=>setVariant(initialVariant),[initialVariant]);
 return <motion.div data-id="theme-card" data-name="ThemeCard" {...rest} style={{position:'relative',width:'280px',height:'100px',border:'1px solid var(--color-text)',color:'var(--color-text)',...style}} variants={variants} initial={initialVariant} animate={variant}><span data-id="theme-label" data-name="Label">Theme probe</span></motion.div>;
}
export default withResponsiveProps(ThemeCard);
"""
            files['app/page.client.tsx']="""'use client';
/** @canvas {"viewports":[{"id":"desktop","label":"Desktop","width":800,"isPrimary":true,"order":0}],"positions":{"desktop":{"x":0,"y":0}}} */
import React from 'react';
import ThemeCard from '@/components/ThemeCard';
export default function Page(){return <div data-id="theme-page" data-name="Page" style={{width:'800px',height:'600px',display:'flex',alignItems:'center',justifyContent:'center'}}><ThemeCard data-id="theme-instance" data-name="ThemeCard"/></div>;}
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
            artboard=sandbox.locator('[data-content-root] > [data-viewport]').first
            expect(artboard).to_be_visible(timeout=30000)
            toggle=page.locator('[title^="Página: tema"]')
            editor=page.locator('html')
            host=editor.get_attribute('data-okestre-theme')
            def switch(mode):
                if editor.get_attribute('data-okestre-canvas-theme')!=mode:
                    toggle.click()
                expect(editor).to_have_attribute('data-okestre-canvas-theme',mode)
                expect(editor).to_have_attribute('data-okestre-theme',host)
            switch('light')
            expect(artboard).to_have_css('background-color','rgb(240, 229, 210)')
            expect(sandbox.locator('#sandbox-root')).to_have_css('background-color','rgba(0, 0, 0, 0)')
            switch('dark')
            expect(artboard).to_have_css('background-color','rgb(23, 45, 64)')
            instance=sandbox.locator('[data-node-id="theme-instance"]').first
            expect(instance).to_be_visible()
            box=instance.bounding_box()
            assert box
            page.mouse.dblclick(box['x']+box['width']/2,box['y']+box['height']/2)
            master=sandbox.locator('[data-content-root][data-project-component-canvas]')
            expect(master).to_have_count(1,timeout=15000)
            backdrop=sandbox.locator('#sandbox-root')
            expect(backdrop).to_have_css('background-color','rgb(23, 45, 64)')
            switch('light')
            expect(backdrop).to_have_css('background-color','rgb(240, 229, 210)')
            expect(master.locator('[data-viewport]').first).to_have_css('background-color','rgba(0, 0, 0, 0)')
            switch('dark')
            expect(backdrop).to_have_css('background-color','rgb(23, 45, 64)')
            browser.close()
    finally:
        manager.close()
