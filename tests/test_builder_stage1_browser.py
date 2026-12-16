"""Run the sealed stage-1 bundle against a temporary project database."""
import json
from pathlib import Path

from playwright.sync_api import sync_playwright, expect
from okestre_desktop.builder import BuilderManager


def test_sealed_bundle_starts_and_reopens_project(tmp_path):
    root = Path(__file__).parents[1]
    bundle = root / 'outputs/builder-stage1-validated'
    manifest = json.loads((bundle / 'release-manifest.json').read_text(encoding='utf-8'))
    assert manifest['productionCertified'] is False
    manager = BuilderManager(tmp_path, 'http://127.0.0.1:45678')
    manager.bundle = bundle
    try:
        ready = manager.start(1, 'Stage 1 isolated acceptance')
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
export default function Page(){return <main data-id="stage1-page" data-name="Stage1" style={{width:'800px',height:'400px',display:'flex',alignItems:'center',justifyContent:'center',backgroundColor:'#eeeeee',color:'#222222'}}><h1 data-id="stage1-heading" data-name="Heading" style={{fontSize:'32px'}}>Stage 1 pacote validado</h1></main>;}
'''
                page.goto('about:blank')
                record = page.request.get(project_url).json()
                saved = page.request.post(project_url, data={'project': project, 'expectedRevision': record['revision']})
                assert saved.ok, saved.text()
                page.goto(ready['origin'] + '/builder/' + project_id)
                expect(page.locator('[data-canvas-viewport]').first).to_be_visible(timeout=60000)
                for _ in range(150):
                    canvas = next((f for f in page.frames if f.locator('[data-node-id="stage1-heading"]').count()), None)
                    if canvas:
                        break
                    page.wait_for_timeout(100)
                assert canvas, 'Packaged canvas did not render the persisted fixture'
                expect(canvas.locator('[data-node-id="stage1-heading"]').first).to_have_text('Stage 1 pacote validado')
                expect(canvas.locator('[data-node-id="stage1-heading"]').first).to_be_visible()
                assert not errors, errors
                page.screenshot(path=str(tmp_path / 'stage1-editor.png'))
            finally:
                browser.close()
    finally:
        manager.close()
