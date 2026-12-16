"""Run the sealed stage-2 bundle against a temporary project database."""
import json
import os
from pathlib import Path

from playwright.sync_api import sync_playwright, expect
from okestre_desktop.builder import BuilderManager


def test_sealed_bundle_starts_and_reopens_project(tmp_path):
    root = Path(__file__).parents[1]
    bundle = Path(os.environ.get('BUILDER_STAGE2_BUNDLE', str(root / 'outputs/builder-stage2-validated')))
    if not os.environ.get('BUILDER_STAGE2_BUNDLE'):
        manifest = json.loads((bundle / 'release-manifest.json').read_text(encoding='utf-8'))
        assert manifest['productionCertified'] is False
    stage4=json.loads((bundle / 'release-manifest.json').read_text(encoding='utf-8'))['stage'] in ('R01-R12','R01-R15')
    manager = BuilderManager(tmp_path, 'http://127.0.0.1:45678')
    manager.bundle = bundle
    try:
        ready = manager.start(1, 'Stage 2 isolated acceptance')
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel='msedge', headless=True)
            try:
                page = browser.new_page(viewport={'width': 1600, 'height': 1000})
                errors = []
                page.on('pageerror', lambda error: errors.append(str(error)))
                page.goto(ready['url'])
                expect(page.locator('[data-canvas-viewport]').first).to_be_visible(timeout=60000)
                response = page.request.get(ready['origin'] + '/api/local/projects')
                assert response.ok
                projects = response.json()['projects']
                assert projects
                project_id = projects[0]['id']
                project_url = ready['origin'] + '/api/local/projects/' + project_id
                for _ in range(100):
                    record = page.request.get(project_url).json()
                    if (record.get('project') or {}).get('files', {}).get('app/page.client.tsx'):
                        break
                    page.wait_for_timeout(100)
                project = record['project']
                assert project and project['files']
                # Fixture lives only in tmp_path's isolated SQLite database.
                project['files']['app/page.client.tsx'] = ''''use client';
/** @canvas {"viewports":[{"id":"desktop","label":"Desktop","width":800,"isPrimary":true,"order":0}],"positions":{"desktop":{"x":0,"y":0}}} */
import React from 'react';
export default function Page(){return <main data-id="stage2-page" data-name="Stage1" style={{width:'800px',height:'400px',display:'flex',alignItems:'center',justifyContent:'center',backgroundColor:'#eeeeee',color:'#222222'}}><p data-id="stage2-heading" data-name="Text" style={{fontSize:'13px',lineHeight:'13px',padding:'8px',margin:'0px',width:'max-content',height:'min-content',boxSizing:'border-box'}}>5</p></main>;}
'''
                page.goto('about:blank')
                record = page.request.get(project_url).json()
                saved = page.request.post(project_url, data={'project': project, 'expectedRevision': record['revision']})
                assert saved.ok, saved.text()
                page.goto(ready['origin'] + '/builder/' + project_id)
                expect(page.locator('[data-canvas-viewport]').first).to_be_visible(timeout=60000)
                for _ in range(150):
                    canvas = next((f for f in page.frames if f.locator('[data-node-id="stage2-heading"]').count()), None)
                    if canvas:
                        break
                    page.wait_for_timeout(100)
                assert canvas, 'Packaged canvas did not render the persisted fixture'
                expect(canvas.locator('[data-node-id="stage2-heading"]').first).to_have_text('5')
                expect(canvas.locator('[data-node-id="stage2-heading"]').first).to_be_visible()
                text_node = canvas.locator('[data-node-id="stage2-heading"]').first
                expect(text_node).to_be_visible()
                assert text_node.evaluate("e => e.offsetHeight") == 29
                # Native selection and size menu: no direct project mutation for the fit operation.
                bounds=text_node.bounding_box()
                assert bounds
                page.mouse.click(bounds['x']+bounds['width']/2,bounds['y']+bounds['height']/2)
                width = page.get_by_text('Width', exact=True).last
                expect(width).to_be_visible(timeout=15000)
                width.click(button='right')
                page.get_by_text('Ajustar ao texto', exact=True).click()
                for _ in range(100):
                    if text_node.evaluate("e => getComputedStyle(e).paddingTop") == '0px':
                        break
                    page.wait_for_timeout(100)
                assert text_node.evaluate("e => getComputedStyle(e).padding") == '0px'
                assert text_node.evaluate("e => e.offsetHeight") == 13
                height_row=page.locator('[data-dimension-row=height]').last
                expect(height_row.locator('input').first).to_have_value('13',timeout=10000)
                page.screenshot(path=str(tmp_path / 'stage2-text-fit.png'))
                page.get_by_role('button', name='Configurar projeto', exact=True).click()
                panel=page.locator('[data-visual-project-panel]')
                expect(panel).to_be_visible()
                panel.get_by_text('Modelos e APIs', exact=True).click()
                panel.get_by_role('button',name='Criar modelo',exact=True).click()
                panel.get_by_label('Nome do modelo',exact=True).fill('Customer')
                panel.get_by_label('Nome do modelo',exact=True).press('Tab')
                panel.get_by_label('Endpoint REST',exact=True).fill('/customers')
                panel.get_by_label('Endpoint REST',exact=True).press('Tab')
                panel.get_by_role('button',name='Salvar modelo',exact=True).click()
                expect(panel.get_by_role('button',name='Editar modelo Customer',exact=True)).to_be_visible()
                if stage4:
                    panel.get_by_label('URL pública da API no preview').fill('http://127.0.0.1:46841')
                    panel.get_by_role('button',name='Salvar API do preview').click()
                    expect(panel.get_by_text('API do preview salva.')).to_be_visible(timeout=20000)
                panel.get_by_role('button',name='Criar ação HTTP',exact=True).click()
                if stage4:
                    panel.get_by_label('Modelo da resposta').select_option('Customer')
                    panel.get_by_label('Esperar uma lista').check()
                panel.get_by_label('Nome da ação',exact=True).fill('saveCustomer')
                panel.get_by_label('Endpoint da ação',exact=True).fill('https://invalid.test')
                panel.get_by_role('button',name='Salvar ação',exact=True).click()
                expect(panel.get_by_role('alert')).to_contain_text('endpoint relativo')
                panel.get_by_label('Endpoint da ação',exact=True).fill('/customers')
                panel.get_by_role('button',name='Salvar ação',exact=True).click()
                expect(panel.get_by_text('Ação salva no projeto.',exact=True)).to_be_visible(timeout=20000)
                panel.get_by_role('button',name='Desfazer',exact=True).click()
                expect(panel.get_by_role('button',name='Editar ação saveCustomer')).to_have_count(0)
                panel.get_by_role('button',name='Refazer',exact=True).click()
                expect(panel.get_by_role('button',name='Editar ação saveCustomer')).to_be_visible()
                panel.get_by_role('button',name='Salvar projeto',exact=True).click()
                expect(panel.get_by_text('Projeto salvo.',exact=True)).to_be_visible(timeout=20000)
                page.reload()
                expect(page.get_by_role('button',name='Configurar projeto',exact=True)).to_be_visible(timeout=60000)
                page.get_by_role('button',name='Configurar projeto',exact=True).click()
                expect(page.get_by_role('button',name='Editar ação saveCustomer')).to_be_visible()
                if stage4:
                    panel.get_by_role('button',name='Editar ação saveCustomer').click()
                    expect(panel.get_by_label('Modelo da resposta')).to_have_value('Customer')
                    expect(panel.get_by_label('Esperar uma lista')).to_be_checked()
                    expect(panel.get_by_label('URL pública da API no preview')).to_have_value('http://127.0.0.1:46841')
                assert not errors, errors
                page.screenshot(path=str(tmp_path / 'stage2-editor.png'))
            finally:
                browser.close()
    finally:
        manager.close()
