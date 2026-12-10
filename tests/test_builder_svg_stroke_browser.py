"""Real editor coverage for precision SVG stroke width and paint-only commits."""
from playwright.sync_api import sync_playwright, expect
from okestre_desktop.builder import BuilderManager
import re
import pytest

ARC='M120 0C53.7 0 0 53.7 0 120C0 186.3 53.7 240 120 240'
SVG=f'''<svg data-id="stroke-shape" data-name="Ellipse" viewBox="0 0 120 240" preserveAspectRatio="none" style={{{{position:'absolute',left:'30px',top:'30px',width:'120px',height:'240px',overflow:'visible'}}}}><path d="{ARC}" fill="none" stroke="#3D3131" strokeWidth="1" /></svg>'''

@pytest.mark.parametrize('component',[False,True])
def test_svg_stroke_width(tmp_path,component):
    manager=BuilderManager(tmp_path,'http://127.0.0.1:45678')
    try:
        ready=manager.start(1)
        with sync_playwright() as pw:
            browser=pw.chromium.launch(channel='msedge',headless=True)
            page=browser.new_page(viewport={'width':1600,'height':1000})
            try:
                page.goto(ready['url'])
                expect(page.locator('[data-canvas-viewport]').first).to_be_visible(timeout=60000)
                base=ready['origin']+'/api/local/projects'
                pid=page.request.get(base).json()['projects'][0]['id']
                url=base+'/'+pid
                for _ in range(150):
                    record=page.request.get(url).json()
                    if record.get('project') and record['project'].get('files',{}).get('app/page.client.tsx'):
                        break
                    page.wait_for_timeout(100)
                project=record['project']
                files=project['files']
                header="""'use client';
/** @canvas {"viewports":[{"id":"desktop","label":"Desktop","width":800,"isPrimary":true,"order":0}],"positions":{"desktop":{"x":0,"y":0}}} */
import React from 'react';
"""
                if component:
                    files['components/StrokeProbe.tsx']="""'use client';
import React from 'react';
import {motion} from 'framer-motion';
import {withResponsiveProps} from '@revyme/runtime';
/** @name "StrokeProbe" */
const variantConfig=[{name:'default',label:'Default',x:0,y:0,isPrimary:true},{name:'selected',label:'Selected',x:280,y:0}];
const variants={default:{opacity:1},selected:{opacity:1}};
function StrokeProbe({initialVariant='default',style,...rest}:any){
 return <motion.div data-id="stroke-component" data-name="StrokeProbe" data-variant={initialVariant} {...rest} style={{position:'relative',width:'240px',height:'300px',...style}} variants={variants} initial={initialVariant} animate={initialVariant}>"""+SVG+"""</motion.div>;
}
export default withResponsiveProps(StrokeProbe);
"""
                    files['app/page.client.tsx']=header+"""import StrokeProbe from '@/components/StrokeProbe';
export default function Page(){return <div data-id="root" style={{position:'relative',width:'800px',height:'800px'}}><StrokeProbe data-id="stroke-instance" data-name="StrokeProbe"/></div>;}
"""
                else:
                    files['app/page.client.tsx']=header+"export default function Page(){return <div data-id=\"root\" style={{position:'relative',width:'800px',height:'800px'}}>"+SVG+"</div>;}"
                page.goto('about:blank')
                record=page.request.get(url).json()
                response=page.request.post(url,data={'project':project,'expectedRevision':record['revision']})
                assert response.ok,response.text()
                page.goto(ready['origin']+'/builder/'+pid)
                expect(page.locator('[data-canvas-viewport]').first).to_be_visible(timeout=60000)
                for _ in range(120):
                    frame=next((f for f in page.frames if f.locator('#sandbox-root').count()),None)
                    if frame: break
                    page.wait_for_timeout(250)
                assert frame
                if component:
                    instance=frame.locator('[data-node-id="stroke-instance"]').first
                    expect(instance).to_be_visible(timeout=30000)
                    component_canvas=frame.locator('[data-content-root][data-project-component-canvas]')
                    page.wait_for_timeout(700)
                    for _ in range(5):
                        if component_canvas.count():break
                        box=instance.bounding_box()
                        page.mouse.dblclick(box['x']+box['width']*.8,box['y']+box['height']*.5,delay=100)
                        page.wait_for_timeout(500)
                    expect(component_canvas).to_have_count(1,timeout=10000)
                    wrapper=frame.locator('[data-viewport="selected"] [data-id="stroke-shape"]')
                    primary=frame.locator('[data-viewport="desktop"] [data-id="stroke-shape"] path')
                else:
                    wrapper=frame.locator('[data-id="stroke-shape"]').first
                expect(wrapper).to_be_visible(timeout=15000)
                path=wrapper.locator('path').first
                before=path.get_attribute('d')
                box=wrapper.bounding_box()
                page.mouse.dblclick(box['x']+box['width']*.5,box['y']+box['height']*.5,delay=100)
                expect(frame.locator('[data-svg-editor-overlay] ellipse').first).to_be_visible(timeout=10000)
                field=page.get_by_label('Stroke width',exact=True)
                expect(field).to_have_value('1')
                row=field.locator('xpath=../..')
                plus=row.locator('button').last
                minus=row.locator('button').nth(-2)
                for n in ('1.1','1.2','1.3'):
                    plus.click()
                    expect(field).to_have_value(n,timeout=3000)
                    expect(path).to_have_attribute('stroke-width',n,timeout=3000)
                field.fill('0,5');field.press('Enter')
                expect(path).to_have_attribute('stroke-width','0.5')
                minus.click()
                expect(path).to_have_attribute('stroke-width','0.4')
                field.fill('12.5');field.press('Enter')
                expect(path).to_have_attribute('stroke-width','12.5')
                assert re.sub(r'\s+','',path.get_attribute('d'))==re.sub(r'\s+','',before)
                box=wrapper.bounding_box()
                page.mouse.click(box['x']+box['width']*.7,box['y']+box['height']*.5)
                page.keyboard.press('Enter')
                expect(frame.locator('[data-svg-editor-overlay]')).to_have_count(0,timeout=10000)
                filename='components/StrokeProbe.tsx' if component else 'app/page.client.tsx'
                for _ in range(100):
                    stored=page.request.get(url).json()['project']['files'][filename]
                    if '12.5' in stored:break
                    page.wait_for_timeout(100)
                assert '12.5' in stored,stored
                if component:
                    expect(primary).to_have_attribute('stroke-width','1')
                else:
                    expect(path).to_have_attribute('stroke-width','12.5')
            finally:
                page.screenshot(path='outputs/builder-stroke-last.png')
                browser.close()
    finally:
        manager.close()
