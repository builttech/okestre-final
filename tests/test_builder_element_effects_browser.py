"""Author effects through the compiled inspector; save, reload and execute preview."""
import time
import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from okestre_desktop.builder import BuilderManager

def test_element_effects_inspector_save_preview(tmp_path):
    manager=BuilderManager(tmp_path,'http://127.0.0.1:45678')
    if os.environ.get('OKESTRE_BUILDER_TEST_BUNDLE'):
        manager.bundle=Path(os.environ['OKESTRE_BUILDER_TEST_BUNDLE'])
    try:
        ready=manager.start(1)
        with sync_playwright() as pw:
            browser=pw.chromium.launch(channel='msedge',headless=True)
            try:
                page=browser.new_page(viewport={'width':1500,'height':1000})
                page.goto(ready['url'])
                expect(page.locator('[data-canvas-viewport]').first).to_be_visible(timeout=60000)
                base=ready['origin']+'/api/local/projects'
                pid=page.request.get(base).json()['projects'][0]['id'];url=base+'/'+pid
                for _ in range(100):
                    record=page.request.get(url).json()
                    if (record.get('project') or {}).get('files',{}).get('app/page.client.tsx'):break
                    time.sleep(.15)
                project=record['project']
                project['files']['app/page.client.tsx']='''"use client";
/** @canvas {"viewports":[{"id":"desktop","label":"Desktop","width":800,"isPrimary":true,"order":0}],"positions":{"desktop":{"x":0,"y":0}}} */
import React from 'react';
export default function Page(){return <main data-id="page-root"><div data-id="manual-card" data-name="Manual Card" style={{position:'relative',width:'800px',height:'550px',padding:'60px',background:'#333',color:'#fff'}}><button data-id="manual-action" onClick={e=>e.currentTarget.textContent='Enviado'}>Enviar</button><input data-id="manual-input" defaultValue="Preservado"/></div></main>;}
'''
                page.goto('about:blank');record=page.request.get(url).json()
                assert page.request.post(url,data={'project':project,'expectedRevision':record['revision']}).ok
                page.goto(ready['origin']+'/builder/'+pid)
                expect(page.locator('[data-canvas-viewport]').first).to_be_visible(timeout=60000)
                for _ in range(120):
                    sandbox=next((f for f in page.frames if f.locator('[data-id="manual-card"]').count()),None)
                    if sandbox:break
                    page.wait_for_timeout(200)
                assert sandbox
                page.get_by_text('Manual Card',exact=True).first.click()
                panel=page.get_by_test_id('element-effects-panel')
                expect(panel).to_be_visible(timeout=15000)
                panel.get_by_label('Ativar movimento e superfícies',exact=True).check()
                panel.get_by_label('Preset de interação',exact=True).select_option('magnetic')
                panel.get_by_label('Efeito de superfície',exact=True).select_option('waves')
                expect(panel.get_by_role('alert')).to_have_count(0)
                for _ in range(100):
                    saved=page.request.get(url).json()['project']['files']
                    if 'data-okestre-effects' in saved['app/page.client.tsx'] and 'okestre-element-effects' in saved.get('app/page.client.tsx',''):break
                    page.wait_for_timeout(200)
                assert 'data-okestre-effects' in saved['app/page.client.tsx']
                assert 'onClick' in saved['app/page.client.tsx'] and 'Preservado' in saved['app/page.client.tsx']
                assert 'startElementEffects' in saved['app/okestre-element-effects.tsx']
                page.screenshot(path='outputs/builder-element-effects-inspector.png')
                page.reload();expect(page.locator('[data-canvas-viewport]').first).to_be_visible(timeout=60000)
                page.locator('[data-tutorial="header-preview-button"]').click(force=True)
                origin=page.evaluate('window.__OKESTRE_BUILDER__.preview')
                for _ in range(120):
                    preview=next((f for f in page.frames if f.url.startswith(origin+'/') and f.locator('[data-id="manual-card"]').count()),None)
                    if preview:break
                    page.wait_for_timeout(250)
                assert preview
                card=preview.locator('[data-id="manual-card"]')
                expect(card.locator('[data-okestre-fx-layer]')).to_have_count(1,timeout=20000)
                card.hover(position={'x':650,'y':400})
                preview.wait_for_function("parseFloat(document.querySelector('[data-id=manual-card]').style.translate)>1")
                preview.get_by_role('button',name='Enviar').click()
                expect(preview.get_by_role('button',name='Enviado')).to_be_visible()
                expect(preview.locator('input')).to_have_value('Preservado')
                page.screenshot(path=str(Path('outputs')/'builder-element-effects-preview.png'))
                # Electron opens the OS browser: no opener, cookies, or shared storage.
                page.evaluate("window.open=url=>{window.externalPreviewUrl=url;return null}")
                page.get_by_role('button',name='Open in browser',exact=False).click()
                page.wait_for_function('!!window.externalPreviewUrl')
                external_url=page.evaluate('window.externalPreviewUrl')
                isolated=browser.new_context()
                external=isolated.new_page();external.goto(external_url)
                assert external.evaluate('window.opener') is None
                expect(external.get_by_role('button',name='Enviar')).to_be_visible(timeout=30000)
                expect(external.locator('[data-okestre-fx-layer]')).to_have_count(1)
                external.reload()
                expect(external.get_by_role('button',name='Enviar')).to_be_visible(timeout=30000)
                external.get_by_role('button',name='Enviar').click()
                expect(external.get_by_role('button',name='Enviado')).to_be_visible()
                expect(external.locator('input')).to_have_value('Preservado')
                assert isolated.request.post(ready['origin']+'/api/native/browser-preview',data={'files':[]}).status==401
                assert isolated.request.get(origin+'/api/native/browser-preview/invalid').status==410
                from urllib.parse import urlparse,parse_qs
                token=parse_qs(urlparse(external_url).query)['nativePreview'][0]
                endpoint=origin+'/api/native/browser-preview/'+token
                snapshot=isolated.request.get(endpoint).json()
                assert isolated.request.get(endpoint+'?version='+str(snapshot['version'])).status==204
                assert isolated.request.get(endpoint,headers={'Origin':'https://invalid.example'}).status==403
                snapshot['id']=token
                snapshot['files']=[[p,s.replace('>Enviar</button>','>Atualizado</button>') if p=='app/page.client.tsx' else s] for p,s in snapshot['files']]
                assert page.request.post(ready['origin']+'/api/native/browser-preview',data=snapshot).ok
                expect(external.get_by_role('button',name='Atualizado')).to_be_visible(timeout=10000)
                external.screenshot(path='outputs/builder-external-preview.png')
                isolated.close()
            finally:
                page.screenshot(path='outputs/builder-element-effects-last.png')
                browser.close()
    finally:manager.close()



