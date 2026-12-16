"""Exercise the compiled Builder preview and Next app with a loopback-only API."""
import hashlib
import json
import os
import threading
import time
from email.parser import BytesParser
from email.policy import default
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

INPUT_FILES = None

import pytest
from playwright.sync_api import sync_playwright, expect
import test_builder_stage3_browser as harness

ROOT=Path(__file__).resolve().parents[1]
BUNDLE=Path(os.environ.get('STAGE4_BUNDLE',ROOT/'outputs/builder-stage4-validated'))
PROOF=Path(os.environ.get('STAGE4_WORK',ROOT/'outputs/stage4-standalone'))/'.stage4-proof'
API='http://127.0.0.1:46841'
row=dict(id=1,name='Ana',picture='/avatar.png',date='2026-01-01',active=False)


class APIHandler(BaseHTTPRequestHandler):
    def send_json(self, status, value):
        self.send_response(status)
        self.send_header('Access-Control-Allow-Origin',self.headers.get('Origin','*'))
        self.send_header('Access-Control-Allow-Credentials','true')
        self.send_header('Access-Control-Allow-Headers','content-type')
        self.send_header('Access-Control-Allow-Methods','GET, POST, PATCH, OPTIONS')
        self.send_header('Content-Type','application/json')
        self.end_headers()
        try:
            self.wfile.write(json.dumps(value).encode())
        except ConnectionError:
            # React cancels obsolete GETs during remounts.
            if self.command!='GET':
                raise

    def do_OPTIONS(self):
        self.send_json(200,{})

    def do_GET(self):
        time.sleep(.2)
        if self.path=='/customers':
            return self.send_json(200, self.server.items)
        self.send_json(200,self.server.detail)

    def do_PATCH(self):
        body=json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        self.server.changes.append(body)
        self.send_json(200,{'id':1} if self.server.invalid else dict(row,**body))

    def do_POST(self):
        data=self.rfile.read(int(self.headers['Content-Length']))
        if 'multipart' in self.headers['Content-Type']:
            message=BytesParser(policy=default).parsebytes(b'Content-Type: '+self.headers['Content-Type'].encode()+b'\r\n\r\n'+data)
            parts=[(p.get_param('name',header='content-disposition'),p.get_filename(),p.get_payload(decode=True)) for p in message.iter_parts()]
        else:
            parts=json.loads(data)
        self.server.calls.append((self.path,parts))
        time.sleep(.2)
        if self.path=='/orders':
            return self.send_json(200,{} if self.server.invalid else row)
        self.send_json(503 if self.server.invalid else 200,{'ok':True})

    def log_message(self,*args):
        pass


@pytest.fixture(scope='module')
def live_sites(tmp_path_factory):
    server=ThreadingHTTPServer(('127.0.0.1',46841),APIHandler)
    threading.Thread(target=server.serve_forever,daemon=True).start()
    with pytest.MonkeyPatch.context() as mp:
        mp.setattr(harness,'BUNDLE',BUNDLE)
        mp.setattr(harness,'PROOF',PROOF)
        mp.setenv('REVYME_FORMS_URL',API+'/api/form')
        try:
            if (BUNDLE/'release-manifest.json').exists():
                manifest=json.loads((BUNDLE/'release-manifest.json').read_text(encoding='utf8'))
                assert manifest['stage'] in ('R01-R12','R01-R15')
                for path in [*list((ROOT/'builder/stage4').glob('*')),ROOT/'scripts/prepare-builder-stage4.py']:
                    assert hashlib.sha256(path.read_bytes()).hexdigest()==manifest['adaptations'][path.relative_to(ROOT).as_posix()]
            if not (PROOF/'.next/BUILD_ID').is_file():
                mp.setenv('NEXT_PUBLIC_API_BASE_URL',API)
                harness.prepare_export(tmp_path_factory.mktemp('stage4')/'source','stage4')
            for sites in harness.sites.__wrapped__(tmp_path_factory):
                yield sites,server
        finally:
            server.shutdown()
            server.server_close()


def exercise(page,url,preview,server):
    server.items=[{'id':1}]
    server.detail=row
    server.calls=[]
    server.changes=[]
    server.invalid=True
    errors=[]
    page.on('pageerror',lambda error:errors.append(str(error)))
    if preview:
        files=INPUT_FILES if INPUT_FILES is not None else json.loads((PROOF/'fixture.json').read_text(encoding='utf8'))
        path='integrations/visual-actions.json'
        files[path]=json.dumps(dict(json.loads(files[path]),previewBase=API))
        page.add_init_script("""window.addEventListener('message', e=>{
          if(e.data?.type==='preview:ready')window.postMessage({type:'preview:project-files',files:Object.entries("""+json.dumps(files)+""")},location.origin)
        })""")
    page.goto(url)
    page.set_default_timeout(5000)
    def element(key):
        return page.locator('[data-id='+key+']')
    name=element('name')
    listing=element('list')
    expect(listing).to_contain_text('Carregando',timeout=12000)
    expect(name).to_have_text('Ana')
    expect(element('image')).to_have_attribute('src','/avatar.png')
    expect(element('editable')).to_have_value('Ana')
    expect(listing).to_contain_text('Não foi possível')
    server.items=[row]
    listing.get_by_role('button').click()
    expect(listing).to_have_text('Ana')
    listing.locator('li').click()
    dialog=page.get_by_role('dialog')
    dialog.get_by_label('name',exact=True).fill('Bia')
    save=dialog.get_by_role('button',name='Salvar alterações')
    save.click()
    expect(dialog.get_by_role('alert')).to_be_visible()
    expect(listing).to_have_text('Ana')
    server.invalid=False
    save.click()
    expect(listing).to_have_text('Bia')
    assert server.changes==[{'name':'Bia'}]*2
    dialog.get_by_role('button',name='Fechar detalhes').click()
    for key in ['contact','order']:
        server.invalid=True
        form=element(key)
        submit=form.get_by_role('button',name='Enviar')
        start=len(server.calls)
        submit.click()
        assert len(server.calls)==start
        form.locator('input').first.fill('A')
        upload=form.locator('input[type=file]')
        upload.set_input_files([dict(name=x+'.txt',mimeType='text/plain',buffer=x.encode()) for x in ['one','two']])
        submit.click()
        expect(form).to_have_attribute('aria-busy','true')
        form.evaluate('f=>f.requestSubmit()')
        attr='data-form-state' if key=='contact' else 'data-action-state'
        expect(form).to_have_attribute(attr,'error')
        expect(form.locator('input').first).to_have_value('A')
        assert len(server.calls)==start+1
        server.invalid=False
        submit.click()
        expect(form).to_have_attribute(attr,'success')
        endpoint,parts=server.calls[-1]
        assert [(k,n,v) for k,n,v in parts if n]==[('attachment','one.txt',b'one'),('attachment','two.txt',b'two')]
        if key=='contact':
            assert endpoint=='/api/form'
            meta=json.loads(next(v for k,n,v in parts if k=='__revyme_meta'))
            assert meta['fields']=={'tag':['A','B'],'send':'yes'}
            form.locator('input').first.fill('X')
            submit.click()
            expect(form).to_have_attribute('aria-busy','true')
            expect(form).to_have_attribute(attr,'success')
            assert server.calls[-1][1]['fields']['tag']==['X','B']
        else:
            assert endpoint=='/orders'
            assert [v for k,n,v in parts if k=='tag']==[b'A',b'B']
    server.items=[]
    server.detail={}
    page.reload()
    expect(listing).to_contain_text('Nenhum registro')
    expect(name).to_contain_text('Não foi possível')
    assert not errors,errors


@pytest.mark.parametrize('engine',['chromium','firefox','webkit'])
def test_data(engine,live_sites):
    sites,server=live_sites
    with sync_playwright() as pw:
        browser=getattr(pw,engine).launch(headless=True)
        try:
            for key,url in sites.items():
                print(engine,key,flush=True)
                page=browser.new_page()
                exercise(page,url,key=='preview',server)
                page.close()
        finally:
            browser.close()

