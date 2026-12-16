"""Run against a generated proof directory. Only loopback servers are used."""
import json
import os
import socket
import subprocess
import threading
import time
import urllib.request
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path

INPUT_FILES = None
APP_DIR = None

import pytest
from playwright.sync_api import expect, sync_playwright
from test_builder_stage3_browser import Preview

ROOT = Path(__file__).resolve().parents[1]
BUNDLE = Path(os.getenv('STAGE5_BUNDLE',ROOT/'outputs/builder-stage5-validated'))
PROOF = Path(os.getenv('STAGE5_PROOF',ROOT/'outputs/stage5-proof'))


class Pages(Preview):
    def do_GET(self):
        if self.path in ['/agents','/prova']:
            self.path='/index.html'
        super().do_GET()


@pytest.fixture(scope='module')
def sites():
    work=APP_DIR or PROOF/'app-export'
    server=ThreadingHTTPServer(('127.0.0.1',0),partial(Pages,directory=str(BUNDLE/'preview')))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    with socket.socket() as sock:
        sock.bind(('127.0.0.1',0))
        port=sock.getsockname()[1]
    url=f'http://127.0.0.1:{port}'
    app=subprocess.Popen(['node',str(work/'node_modules/next/dist/bin/next'),'start','-H','127.0.0.1','-p',str(port)],cwd=work)
    try:
        for _ in range(120):
            try:
                urllib.request.urlopen(url,timeout=2).close()
                break
            except OSError:
                time.sleep(.15)
        else:
            pytest.fail('Next failed to start')
        yield {'preview':f'http://127.0.0.1:{server.server_port}','export':url}
    finally:
        app.terminate()
        app.wait(timeout=15)
        server.shutdown()
        server.server_close()


@pytest.mark.parametrize('engine',['chromium','firefox','webkit'])
def test_visibility(sites,engine):
    files=INPUT_FILES if INPUT_FILES is not None else json.loads((PROOF/'fixture.json').read_text(encoding='utf8'))
    with sync_playwright() as pw:
        browser=getattr(pw,engine).launch(headless=True)
        try:
            for surface,url in sites.items():
                print(engine,surface,flush=True)
                page=browser.new_page(reduced_motion='reduce',viewport={'width':1600,'height':1000})
                errors=[]
                page.on('pageerror',lambda err: errors.append(str(err)))
                page.on('pageerror',lambda err: print(str(err)[:220]))
                if surface=='preview':
                    page.add_init_script("""window.addEventListener('message',e=>{
                      if(e.data?.type==='preview:ready')window.postMessage({type:'preview:project-files',files:Object.entries("""+json.dumps(files)+""")},location.origin)
                    })""")
                page.goto(url+('/prova' if 'app/prova/page.tsx' in files else '/'),wait_until='networkidle')
                first,second=page.locator('section').first,page.locator('section').nth(1)
                expect(second).to_be_visible(timeout=15000)
                panel=first.get_by_text('PanelPrompt')
                expect(panel).to_have_count(0)
                for _ in range(2):
                    first.get_by_text('Mostrar').click()
                    expect(panel).to_be_visible()
                    expect(panel).to_have_css('display','flex')
                    expect(second.get_by_text('PanelPrompt')).to_have_count(0)
                    first.get_by_text('Ocultar').press('Enter')
                    expect(panel).to_be_hidden()
                assert not errors,errors
                if 'app/agents/page.tsx' in files and 'TabItem-mxm1p9nj-1' in files.get('components/FlowAgent.tsx',''):
                    page.goto(url+'/agents',wait_until='networkidle')
                    trigger=page.locator('[data-id="TabItem-mxm1p9nj-1"]').first
                    target=page.locator('[data-id="div-mxlboxj9-d"]').first
                    expect(trigger).to_be_visible(timeout=15000)
                    expect(target).to_be_hidden()
                    trigger.click(timeout=5000)
                    expect(target).to_be_visible()
                    expect(target).to_have_css('display','flex')
                    assert not errors,errors
                page.close()
        finally:
            browser.close()


def test_delivery_service(tmp_path):
    from okestre_desktop.builder import BuilderManager
    work=APP_DIR or PROOF/'app-export'
    files={}
    for folder,dirs,names in os.walk(work):
        dirs[:]=[d for d in dirs if d not in ('node_modules','.next','public')]
        for name in names:
            if name.endswith(('.tsx','.ts','.js','.mjs','.css','.json')) and name not in ('next-env.d.ts','package-lock.json'):
                path=Path(folder)/name
                files[path.relative_to(work).as_posix()]=path.read_text(encoding='utf8')
    assert 'components/Panel.tsx' in files
    manager=BuilderManager(tmp_path,'http://127.0.0.1:45678')
    manager.bundle=BUNDLE
    try:
        ready=manager.start(1,'Stage 5 isolated acceptance')
        with sync_playwright() as pw:
            browser=pw.chromium.launch(headless=True)
            try:
                page=browser.new_page()
                page.goto(ready['url'])
                def validate(payload):
                    return page.evaluate("""async files=>{
                        const res=await fetch('/api/local/validate-export',{method:'POST',
                            headers:{'Content-Type':'application/json'},body:JSON.stringify(files)});
                        if(!res.ok)throw Error(await res.text());
                        return (await res.json()).issues;
                    }""",payload)
                assert validate(files)==[]
                issues=validate({**files,'components/Invalid.tsx':'export const value:number="bad"'})
                assert any(i['path']=='components/Invalid.tsx' and 'TS2322' in i['message'] for i in issues)
                assert validate(files)==[]
                worker=next((BUNDLE/'editor/assets').glob('okestre-source-export-worker-*.js'))
                raw=INPUT_FILES if INPUT_FILES is not None else json.loads((PROOF/'fixture.json').read_text(encoding='utf8'))
                def export(payload):
                    return page.evaluate("""([url,files])=>new Promise((resolve,reject)=>{
                        const worker=new Worker(url,{type:'module'});
                        const timer=setTimeout(()=>{worker.terminate();reject(Error('export timeout'))},60000);
                        worker.onmessage=e=>{clearTimeout(timer);worker.terminate();resolve(e.data)};
                        worker.onerror=e=>{clearTimeout(timer);worker.terminate();reject(Error(e.message))};
                        worker.postMessage({files,id:1,name:'Site',runtimeRange:'^0.0.32'});
                    })""",['/assets/'+worker.name,payload])
                result=export(raw)
                assert not result.get('error'),result.get('error')
                assert result['built']['files']['components/Panel.tsx']==files['components/Panel.tsx']
                invalid=export({**raw,'app/invalid/page.tsx':'const x:number="bad"; export default function Invalid(){return <p>{x}</p>}'})
                assert 'TS2322' in invalid.get('error',''),invalid.get('error')
            finally:
                browser.close()
    finally:
        manager.close()
