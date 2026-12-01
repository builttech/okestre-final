"""The page uses one rules panel without a dedicated exclusive selection card."""
import time
from playwright.sync_api import sync_playwright, expect
from okestre_desktop.builder import BuilderManager

def test_unified_component_rules_panel(tmp_path):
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
const variantConfig=[{name:'default',label:'cliente-default',x:0,y:0,isPrimary:true},{name:'selected',label:'cliente-select',x:0,y:220},{name:'professional',label:'profissional-default',x:0,y:440},{name:'professional-selected',label:'profissional-select',x:0,y:660}];
const variants={default:{opacity:1},selected:{opacity:.8},professional:{opacity:1},'professional-selected':{opacity:.8}};
const connections = [{from:'default',to:'selected',trigger:'click'},{from:'selected',to:'default',trigger:'click'}];
function RuleCard({initialVariant='default',style,...rest}:any){
 const [variant, setVariant] = useState(initialVariant);
 useEffect(() => { setVariant(initialVariant); }, [initialVariant]);
 return <motion.div onTap={()=>{const _n = variant === 'default' ? 'selected' : variant === 'selected' ? 'default' : null; if (_n) setVariant(_n);}} data-id="rule-root" data-name="RuleCard" data-variant={variant} {...rest} style={{position:'relative',width:'240px',height:'90px',backgroundColor:'var(--color-surface)',border:'1px solid var(--color-border)',...style}} variants={variants} initial={initialVariant} animate={variant}><span data-id="rule-label" data-name="Label">Rule probe</span></motion.div>;
}
export default withResponsiveProps(RuleCard);
"""
            files['app/page.client.tsx']="""'use client';
/** @canvas {"viewports":[{"id":"desktop","label":"Desktop","width":800,"isPrimary":true,"order":0}],"positions":{"desktop":{"x":0,"y":0}}} */
import React from 'react';
import RuleCard from '@/components/RuleCard';
export default function Page(){return <div data-id="rule-page" data-name="Page" style={{width:'800px',height:'600px',display:'flex',alignItems:'center',justifyContent:'center'}}><RuleCard data-id="rule-instance" data-name="Cliente" initialVariant="selected"/><RuleCard data-id="rule-instance-2" data-name="Profissional" initialVariant="professional-selected"/></div>;}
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
            page.mouse.click(box['x']+box['width']/2,box['y']+box['height']/2)
            create=page.get_by_text('+ Criar regra',exact=True)
            expect(create).to_be_visible()
            expect(page.get_by_text('Seleção exclusiva',exact=True)).to_have_count(0)
            expect(page.get_by_text('+ Criar grupo de seleção',exact=True)).to_have_count(0)
            create.click()
            config=page.get_by_role('region',name='Configuração da regra')
            expect(config).to_be_visible()
            config.locator('select').nth(1).select_option('click')
            conditions=page.get_by_role('region',name='Condições da regra')
            conditions.get_by_role('button',name='Remover',exact=True).click()
            actions=page.get_by_role('region',name='Ações quando verdadeiro')
            actions.locator('select').nth(0).select_option('rule-instance-2')
            actions.locator('select').nth(1).select_option('variant')
            actions.locator('select').nth(2).select_option('professional')
            page.get_by_role('button',name='Salvar regra',exact=True).click()
            expect(page.locator('[aria-label="Regras existentes"]')).to_be_visible(timeout=15000)
            for _ in range(100):
                stored=page.request.get(url).json()['project']['files']['app/page.client.tsx']
                if '@revymeComponentLogic:' in stored: break
                page.wait_for_timeout(250)
            assert '@revymeComponentLogic:' in stored
            assert 'exclusiveGroup' not in stored
            browser.close()
    finally:
        manager.close()
