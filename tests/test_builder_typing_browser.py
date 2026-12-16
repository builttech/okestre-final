"""Exercise actual generated overlays on the preview and standalone Next app."""
import os,json
from pathlib import Path
import pytest
from playwright.sync_api import sync_playwright,expect
import test_builder_stage3_browser as harness

ROOT=Path(__file__).resolve().parents[1]
WORK=ROOT/'outputs/typing-proof'
BUNDLE=Path(os.getenv('TYPING_BUNDLE',ROOT/'outputs/builder-visual'))

@pytest.fixture(scope='module')
def sites():
    with pytest.MonkeyPatch.context() as mp:
        mp.setattr(harness,'PROOF',WORK/'app')
        mp.setattr(harness,'BUNDLE',BUNDLE)
        assert (WORK/'app/.next/BUILD_ID').is_file()
        yield from harness.sites.__wrapped__(None)

@pytest.mark.parametrize('engine',['chromium','firefox','webkit'])
def test_typing(sites,engine):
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
                page.set_default_timeout(6000)
                field=page.get_by_label('Prompt')
                menu=page.locator('[data-overlay]').first
                expect(field).to_be_visible(timeout=15000)
                field.click()
                expect(menu).not_to_be_visible()
                field.fill('nome@empresa')
                expect(menu).to_be_visible()
                expect(field).to_be_focused()
                field.fill('nomeempresa')
                expect(menu).not_to_be_visible()
                field.fill('/')
                expect(menu).to_be_visible()
                field.press('Escape')
                expect(menu).not_to_be_visible()
                other=page.get_by_label('Other')
                other.fill('Linha\n#abc')
                expect(menu).to_be_visible()
                other.fill('Linha\nabc')
                expect(menu).not_to_be_visible()
                action=page.get_by_label('Action')
                action.fill('#')
                expect(menu.get_by_text('Run')).to_be_visible()
                menu.get_by_text('Run').click()
                expect(page).to_have_title('done')
                expect(action).to_have_value('#')
                assert not errors,errors
                page.close()
        finally:
            browser.close()



@pytest.mark.parametrize('tag',['input','InputText','ButtonElement','ButtonOutline','Checkbox','Chip','Textarea'])
def test_editor_typing(tmp_path,tag):
    from okestre_desktop.builder import BuilderManager
    kind='Dropdown nativo' if tag in ('input','InputText','Textarea') else 'Modal nativo'
    opens_on_click=tag not in ('input','InputText','Textarea')
    manager=BuilderManager(tmp_path,'http://127.0.0.1:45678')
    manager.bundle=BUNDLE
    try:
        ready=manager.start(1)
        with sync_playwright() as pw:
            browser=pw.chromium.launch(channel='msedge',headless=True)
            page=browser.new_page(viewport={'width':1600,'height':1100})
            try:
                page.goto(ready['url'])
                expect(page.locator('[data-canvas-viewport]').first).to_be_visible(timeout=60000)
                base=ready['origin']+'/api/local/projects'
                pid=page.request.get(base).json()['projects'][0]['id']
                url=base+'/'+pid
                for _ in range(150):
                    record=page.request.get(url).json()
                    if (record.get('project') or {}).get('files',{}).get('app/page.client.tsx'):break
                    page.wait_for_timeout(100)
                project=record['project']
                project['files']['app/page.client.tsx']="""'use client';
/** @canvas {"viewports":[{"id":"desktop","label":"Desktop","width":800,"isPrimary":true,"order":0}],"positions":{"desktop":{"x":0,"y":0}}} */
import React from 'react';
export default function Page(){return <div data-id="root" data-name="Root" style={{position:'relative',display:'flex',flexDirection:'column',gap:40,padding:30,width:'800px',height:'700px',background:'#fff'}}>
<input data-id="cursor-one" data-name="Prompt" aria-label="Prompt" style={{width:240,height:50,background:'#ddd',color:'#111'}}/>
<button data-id="cursor-two" data-name="Cursor Two" style={{width:240,height:100,cursor:'pointer',background:'#bbb',color:'#111'}}>Second cursor</button>
<div data-id="plain" data-name="Plain" style={{width:240,height:100,background:'#eee'}}>Plain</div></div>;}
"""
                if tag!='input':
                    sources=json.loads((ROOT/'outputs/elements-fixture.json').read_text(encoding='utf8'))
                    files=project['files']
                    path='app/page.client.tsx'
                    files[f'components/{tag}.tsx']=sources[f'components/{tag}.tsx']
                    source=files[path].replace("import React",f"import {tag} from '@/components/{tag}';\nimport React")
                    files[path]=source.replace('<input data-id="cursor-one"',f'<{tag} data-id="cursor-one"')
                page.goto('about:blank')
                record=page.request.get(url).json()
                response=page.request.post(url,data={'project':project,'expectedRevision':record['revision']})
                assert response.ok,response.text()
                page.goto(ready['origin']+'/builder/'+pid)
                expect(page.locator('[data-canvas-viewport]').first).to_be_visible(timeout=60000)
                for _ in range(120):
                    sandbox=next((f for f in page.frames if f.locator('[data-id="cursor-one"]').count()),None)
                    if sandbox:break
                    page.wait_for_timeout(250)
                assert sandbox
                def select(id):
                    loc=sandbox.locator('[data-id="'+id+'"]').first
                    expect(loc).to_be_visible(timeout=15000)
                    box=loc.bounding_box()
                    assert box
                    page.mouse.click(box['x']+box['width']*.8,box['y']+box['height']*.75)
                    page.wait_for_timeout(500)
                select('cursor-one')
                add=page.get_by_title('Add overlay',exact=True)
                expect(add).to_be_visible(timeout=15000)
                add.click()
                menu=page.get_by_role('menu',name='Adicionar overlay')
                expect(menu).to_be_visible()
                native=menu.get_by_role('button',name='Dropdown nativo',exact=False)
                modal=menu.get_by_role('button',name='Modal nativo',exact=False)
                expect(native).to_be_enabled()
                expect(modal).to_be_enabled()
                expect(menu.get_by_text('Offcanvas nativo',exact=True)).to_be_visible()
                expect(menu.get_by_role('button',name='Positioned near trigger',exact=False)).to_be_enabled()
                menu.get_by_role('button',name=kind,exact=False).click()

                interaction=page.get_by_label('Interação do overlay')
                if opens_on_click:
                    expect(interaction).to_have_value('click',timeout=10000)
                    for _ in range(100):
                        if 'data-overlay-trigger' in page.request.get(url).json()['project']['files']['app/page.client.tsx']:break
                        page.wait_for_timeout(200)
                else:
                    expect(interaction).to_have_value('typing',timeout=10000)
                    interaction.select_option('click')
                    expect(page.get_by_label('Caracteres de abertura')).to_have_count(0)
                    interaction.select_option('typing')
                    chars='/' if tag=='InputText' else '!@'
                    encoded='%2F' if tag=='InputText' else '!%40'
                    control=page.get_by_label('Caracteres de abertura')
                    control.fill('')
                    control.press_sequentially(chars,delay=120)
                    expect(control).to_have_value(chars)
                    expect(page.get_by_text('Filtrar ao digitar')).to_have_count(0)
                    expect(page.get_by_label('Itens do menu')).to_have_count(0)
                    expect(page.get_by_text('Aplicar gatilhos')).to_have_count(0)
                    for _ in range(100):
                        source=page.request.get(url).json()['project']['files']['app/page.client.tsx']
                        if encoded in source and 'data-overlay-trigger' in source:break
                        page.wait_for_timeout(200)
                    assert encoded in source
                page.reload()
                expect(page.locator('[data-canvas-viewport]').first).to_be_visible(timeout=60000)
                import zipfile
                page.get_by_text('Export',exact=True).first.click()
                with page.expect_download(timeout=35000) as result:
                    page.get_by_text('Export project',exact=True).click()
                with zipfile.ZipFile(result.value.path()) as bundle:
                    assert any((b'cleanupNativeTrigger' if opens_on_click else b'__okTyping') in bundle.read(f) for f in bundle.namelist() if f.endswith('.tsx'))
                    bundle.extractall(tmp_path/'export')
                page.locator('[data-tutorial="header-preview-button"]').click(force=True)
                origin=page.evaluate('window.__OKESTRE_BUILDER__.preview')
                for _ in range(100):
                    preview=next((f for f in page.frames if f.url.startswith(origin) and f.locator('[data-id=cursor-one]').count()),None)
                    if preview:break
                    page.wait_for_timeout(200)
                assert preview
                field=preview.locator('[data-id=cursor-one]').first
                if opens_on_click:
                    field.click()
                    expect(preview.locator('[data-overlay]').first).to_be_visible()
                    if tag=='Checkbox':
                        expect(field.locator('input[type=checkbox]')).to_be_checked()
                    return
                if tag=='InputText':
                    field=field.locator('input:not([type=hidden])').first
                elif tag=='Textarea':
                    field=field.locator('textarea').first
                field.click()
                panel=preview.locator('[data-overlay]').first
                page.keyboard.type('texto?')
                expect(panel).not_to_be_visible()
                page.keyboard.type(chars[0])
                expect(panel).to_be_visible()
                expect(field).to_be_focused()
                page.keyboard.type('abc')
                expect(panel).to_be_visible()
                for _ in range(4):field.press('Backspace')
                expect(panel).not_to_be_visible()
                expect(field).to_have_value('texto?')
                page.keyboard.type(chars[-1])
                expect(panel).to_be_visible()
                field.press('Backspace')
                expect(panel).not_to_be_visible()
            finally:
                browser.close()
    finally:
        manager.close()
