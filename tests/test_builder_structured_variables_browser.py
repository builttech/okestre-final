"""Author structured variables and edit independent instances in the packaged Builder."""
import json
import time
import pytest
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from okestre_desktop.builder import BuilderManager


@pytest.mark.parametrize('fit_width', [False, True])
def test_structured_variables_authoring_and_instances(tmp_path, fit_width):
    manager = BuilderManager(tmp_path, 'http://127.0.0.1:45678')
    # An explicitly staged build keeps the last distributed bundle untouched.
    import os
    if os.environ.get("OKESTRE_TEST_STRUCTURED_STAGE") == "1":
        staged = Path(__file__).parents[1] / "outputs" / "builder-structured-sizing-check"
        assert (staged / "editor/index.html").is_file()
        manager.bundle = staged
    try:
        ready = manager.start(1)
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel='msedge', headless=True)
            page = browser.new_page(viewport={'width': 1600, 'height': 1000})
            errors = []
            page.on('pageerror', lambda error: errors.append(str(error)))
            page.on('console', lambda message: errors.append(message.text) if message.type == 'error' else None)
            page.goto(ready['url'])
            expect(page.locator('[data-canvas-viewport]').first).to_be_visible(timeout=60000)
            base = ready['origin'] + '/api/local/projects'
            project_id = page.request.get(base).json()['projects'][0]['id']
            url = base + '/' + project_id
            for _ in range(100):
                record = page.request.get(url).json()
                if (record.get('project') or {}).get('files', {}).get('app/page.client.tsx'):
                    break
                time.sleep(.15)
            project = record['project']
            project['files']['components/RepeatCard.tsx'] = ''''use client';
import React from 'react';
import {motion} from 'framer-motion';
import {withResponsiveProps} from '@revyme/runtime';
/** @name "RepeatCard" */
/** @propMeta {"title":{"type":"plainText","label":"Título"},"count":{"type":"number","label":"Contador"},"color":{"type":"color","label":"Cor"}} */
const variantConfig=[{name:'default',label:'Default',x:0,y:0,isPrimary:true},{name:'selected',label:'Selected',x:500,y:0},{name:'default-hover',label:'Hover',x:0,y:300,interactionType:'hover',parentVariant:'default'}];
const variants={default:{opacity:1}};
function RepeatCard({title='Todos',count=0,color='#eeeeee',initialVariant='default',style,...rest}:any){
const [variant,setVariant]=React.useState(initialVariant);
return <motion.div data-id="repeat-root" data-name="RepeatCard" {...rest} style={{position:'relative',width:'280px',minHeight:'160px',padding:'16px',backgroundColor:color,...style}} variants={variants} initial={initialVariant} animate={initialVariant}><nav data-id="tabs" style={{display:'flex',gap:'8px'}}><button data-id="tab" data-name="Aba" data-state={variant} onClick={()=>setVariant(variant==="selected"?"default":"selected")} style={{padding:'12px',backgroundColor:'#ddd',color:'#111'}}>{title} {count}</button></nav><main data-id="panels"><article data-id="panel" data-name="Conteúdo" data-state={variant} style={{padding:'12px',color:'#111'}}>{title}</article></main></motion.div>;
}
export default withResponsiveProps(RepeatCard);
'''
            project['files']['app/page.client.tsx'] = ''''use client';
/** @canvas {"viewports":[{"id":"desktop","label":"Desktop","width":800,"isPrimary":true,"order":0}],"positions":{"desktop":{"x":0,"y":0}}} */
import React from 'react';
import RepeatCard from '@/components/RepeatCard';
export default function Page(){return <div data-id="test-page" style={{width:'800px',height:'600px',display:'flex',gap:'30px',alignItems:'center',justifyContent:'center'}}><RepeatCard data-id="first-instance" data-name="First"/><RepeatCard data-id="second-instance" data-name="Second"/></div>;}
'''
            if fit_width:
                project['files']['app/page.client.tsx'] = project['files']['app/page.client.tsx'].replace("alignItems:'center'", "flexDirection:'column',alignItems:'stretch'").replace('data-name="First"/>', 'data-name="First" style={{width:\'auto\'}}/>')
            page.goto('about:blank')
            record = page.request.get(url).json()
            response = page.request.post(url, data={'project': project, 'expectedRevision': record['revision']})
            assert response.ok, response.text()
            editor_url = ready['origin'] + '/builder/' + project_id
            page.goto(editor_url)
            expect(page.locator('[data-canvas-viewport]').first).to_be_visible(timeout=60000)

            def sandbox_frame():
                for _ in range(160):
                    for frame in page.frames:
                        if frame.locator('#sandbox-root').count():
                            return frame
                    page.wait_for_timeout(250)
                raise AssertionError('Sandbox not found')

            sandbox = sandbox_frame()
            instance = sandbox.locator('[data-node-id="first-instance"]').first
            expect(instance).to_be_visible(timeout=30000)
            for _ in range(5):
                if page.get_by_role('button', name='Variables', exact=True).count():
                    break
                box = instance.bounding_box()
                page.mouse.dblclick(box['x'] + box['width'] * .8, box['y'] + box['height'] * .85, delay=100)
                page.wait_for_timeout(500)
            page.get_by_role('button', name='Variables', exact=True).click()
            page.get_by_title('Add a variable', exact=True).click()
            page.get_by_role('button', name='Grupo', exact=True).click()
            config = page.locator('[data-structured-config]')
            config.get_by_label('Cor', exact=True).check()
            config.get_by_role('button', name='Configurar grupo', exact=True).click()
            expect(page.locator('[data-structured-group]')).to_be_visible(timeout=15000)
            page.get_by_title('Add a variable', exact=True).click()
            page.get_by_role('button', name='Repetidor', exact=True).click()
            config.get_by_label('Título', exact=True).check()
            config.get_by_label('Contador', exact=True).check()
            config.get_by_label('Aba · tab', exact=True).check()
            config.get_by_label('Conteúdo · panel', exact=True).check()
            config.get_by_role('button', name='Configurar repetidor', exact=True).click()
            expect(page.locator('[data-structured-repeater]')).to_be_visible(timeout=15000)
            expect(page.locator('[data-structured-repeater] details')).to_have_count(1)
            page.keyboard.press('Escape')
            # The URL page selector is the editor's public navigation contract.
            for _ in range(100):
                saved = page.request.get(url).json()['project']['files']['components/RepeatCard.tsx']
                if '@structuredVariables' in saved and '.map(' in saved:
                    break
                page.wait_for_timeout(200)
            assert '@structuredVariables' in saved and '.map(' in saved
            master_before = saved
            page.goto(editor_url + '?page=home')
            sandbox = sandbox_frame()
            instance = sandbox.locator('[data-node-id="first-instance"]').first
            expect(instance).to_be_visible(timeout=30000)
            page.get_by_text('First', exact=True).first.click()
            panel = page.locator('[data-properties-panel] [data-structured-repeater]')
            expect(panel).to_be_visible(timeout=15000)
            if fit_width:
                expect(instance).to_have_attribute('data-structured-width', 'fit', timeout=15000)
                second_instance = sandbox.locator('[data-node-id="second-instance"]').first
                expect(second_instance).to_have_attribute('data-structured-width', 'inherit')
                assert second_instance.evaluate('(el) => el.offsetWidth') == 280
                initial_width = instance.evaluate('(el) => el.offsetWidth')
                assert 0 < initial_width < 280
            title_input = panel.locator('details').first.get_by_role('textbox').first
            title_input.fill('Primeira')
            title_input.press('Tab')
            panel.get_by_role('button', name='+ Adicionar item', exact=True).click()
            expect(panel.locator('details')).to_have_count(2)
            expect(sandbox.locator('[data-node-id="first-instance"] button[data-id="tab"]').first).to_contain_text('Primeira', timeout=15000)
            expect(sandbox.locator('[data-node-id="first-instance"] button[data-id="tab"]')).to_have_count(2, timeout=15000)
            expect(sandbox.locator('[data-node-id="second-instance"] button[data-id="tab"]')).to_have_count(1, timeout=15000)
            if fit_width:
                sandbox.wait_for_function('(w) => document.querySelector(\'[data-node-id="first-instance"]\').offsetWidth > w', arg=initial_width, timeout=15000)
                assert second_instance.evaluate('(el) => el.offsetWidth') == 280
            # Choose initial variants independently, matching the reported tab scenario.
            panel.get_by_label('Variante inicial do item 2', exact=True).select_option('selected')
            buttons = sandbox.locator('[data-node-id="first-instance"] button[data-id="tab"]')
            expect(buttons.nth(0)).to_have_attribute('data-state', 'default', timeout=15000)
            expect(buttons.nth(1)).to_have_attribute('data-state', 'selected', timeout=15000)
            expect(sandbox.locator('[data-node-id="first-instance"] article[data-id="panel"]').nth(1)).to_have_attribute('data-state', 'selected')
            expect(sandbox.locator('[data-node-id="second-instance"] button[data-id="tab"]')).to_have_attribute('data-state', 'default')
            second_title = panel.locator('details').nth(1).get_by_role('textbox').first
            second_title.fill('Segunda')
            second_title.press('Tab')
            expect(buttons.nth(1)).to_contain_text('Segunda', timeout=15000)
            expect(buttons.nth(0)).to_contain_text('Primeira')

            if fit_width:
                two_width = instance.evaluate('(el) => el.offsetWidth')
            panel.get_by_role('button', name='Duplicar', exact=True).first.click()
            expect(panel.locator('details')).to_have_count(3)
            if fit_width:
                sandbox.wait_for_function('(w) => document.querySelector(\'[data-node-id="first-instance"]\').offsetWidth > w', arg=two_width, timeout=15000)
                three_width = instance.evaluate('(el) => el.offsetWidth')
            panel.get_by_label('Mover item 1 para baixo', exact=True).click()
            panel.get_by_role('button', name='Excluir', exact=True).last.click()
            expect(panel.locator('details')).to_have_count(2)
            if fit_width:
                sandbox.wait_for_function('(w) => document.querySelector(\'[data-node-id="first-instance"]\').offsetWidth < w', arg=three_width, timeout=15000)
                final_width = instance.evaluate('(el) => el.offsetWidth')
            for _ in range(100):
                stored = page.request.get(url).json()['project']['files']
                if 'repetidor=' in stored['app/page.client.tsx']:
                    break
                page.wait_for_timeout(200)
            assert 'repetidor=' in stored['app/page.client.tsx']
            assert stored['components/RepeatCard.tsx'] == master_before
            # Reload verifies persistence; selecting the other instance verifies isolation.
            page.reload()
            sandbox = sandbox_frame()
            second = sandbox.locator('[data-node-id="second-instance"]').first
            expect(second).to_be_visible(timeout=30000)
            page.get_by_text('Second', exact=True).first.click()
            expect(panel).to_be_visible(timeout=15000)
            expect(panel.locator('details')).to_have_count(1)
            first = sandbox.locator('[data-node-id="first-instance"]').first
            page.get_by_text('First', exact=True).first.click()
            expect(panel.locator('details')).to_have_count(2)
            if fit_width:
                expect(first).to_have_attribute('data-structured-width', 'fit')
                sandbox.wait_for_function('(w) => Math.abs(document.querySelector(\'[data-node-id="first-instance"]\').offsetWidth - w) <= 2', arg=final_width, timeout=15000)
                assert second.evaluate('(el) => el.offsetWidth') == 280
            panel.scroll_into_view_if_needed()
            page.screenshot(path=str(Path(__file__).parents[1] / 'outputs/structured-variables-browser.png'))
            assert not [error for error in errors if 'map is not a function' in error or 'ReferenceError' in error], errors
            browser.close()
    finally:
        manager.close()
