"""Compare the compiled preview and a standalone Next production export of the same ProjectFS."""
import re
import hashlib
import json
import os
import shutil
import socket
import zipfile
import subprocess
import threading
import time
import urllib.request
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

INPUT_FILES = None

import pytest
from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
WORK = Path(os.environ.get('STAGE3_WORK', ROOT / 'outputs/stage3-standalone'))
BUNDLE = Path(os.environ.get('STAGE3_BUNDLE', ROOT / 'outputs/builder-stage3-validated'))
PROOF = WORK / '.stage3-proof'
WIDTHS = (1280, 360, 479, 480, 481, 767, 768, 769, 1920, 360)


class Preview(SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path == '/okestre-runtime.js':
            self.send_response(200)
            self.send_header('Content-Type', 'application/javascript')
            self.end_headers()
            return
        if self.path.split('?')[0] in ('/', '/other'):
            self.path = '/index.html'
        super().do_GET()

    def log_message(self, *args):
        pass


def prepare_export(source,stage='stage3'):
    """Generate a fresh proof from the sealed source. Never patch the exported project."""
    npm = 'npm.cmd' if os.name == 'nt' else 'npm'
    env = dict(os.environ, NEXT_TELEMETRY_DISABLED='1')
    env[stage.upper()+'_FIXTURE']='1'
    source.mkdir(parents=True, exist_ok=False)
    with zipfile.ZipFile(BUNDLE / 'builder-source.zip') as bundle:
        for entry in bundle.infolist():
            target = source / entry.filename.replace(chr(92), '/')
            if not target.resolve().is_relative_to(source.resolve()):
                raise ValueError('Unexpected archive path')
            if not entry.is_dir():
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(bundle.read(entry))
    subprocess.run([npm,'ci','--no-audit','--no-fund'],cwd=source,env=env,check=True)
    subprocess.run(['node','node_modules/vitest/vitest.mjs','run','--environment','jsdom',
                    f'src/code/project/{stage}.test.ts'],cwd=source,env=env,check=True)
    shutil.copytree(source / ('.'+stage+'-proof'), PROOF)
    for command in (['install','--no-audit','--no-fund'], ['run','typecheck'], ['run','build','--','--webpack']):
        subprocess.run([npm,*command],cwd=PROOF,env=env,check=True)


@pytest.fixture(scope='module')
def sites(tmp_path_factory):
    if not (PROOF / '.next/BUILD_ID').is_file():
        prepare_export(tmp_path_factory.mktemp('stage3') / 'source')
    if (BUNDLE / 'release-manifest.json').is_file():
        manifest=json.loads((BUNDLE / 'release-manifest.json').read_text(encoding='utf-8'))
        for source in ('builder/interactive-source.ts','builder/stage3.test.ts','scripts/prepare-builder-stage3.mjs'):
            assert hashlib.sha256((ROOT / source).read_bytes()).hexdigest()==manifest['adaptations'][source]
    assert (PROOF / '.next/BUILD_ID').is_file()
    assert (BUNDLE / 'preview/index.html').is_file()
    server = ThreadingHTTPServer(('127.0.0.1', 0), partial(Preview, directory=str(BUNDLE / 'preview')))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    with socket.socket() as sock:
        sock.bind(('127.0.0.1', 0))
        port = sock.getsockname()[1]
    url = f'http://127.0.0.1:{port}'
    next_app = subprocess.Popen(['node', str(PROOF/'node_modules/next/dist/bin/next'), 'start', '-H', '127.0.0.1', '-p', str(port)], cwd=PROOF)
    try:
        for _ in range(100):
            try:
                urllib.request.urlopen(url, timeout=2).close()
                break
            except OSError:
                time.sleep(.1)
        else:
            pytest.fail('Next.js could not start')
        yield {'preview': f'http://127.0.0.1:{server.server_port}', 'export': url}
    finally:
        next_app.terminate()
        next_app.wait(timeout=10)
        server.shutdown()
        server.server_close()


def test_active_responsive_siblings(sites):
    """A responsive wrapper is transparent. A different master stays independent."""
    files = INPUT_FILES if INPUT_FILES is not None else json.loads((PROOF/'fixture.json').read_text(encoding='utf-8'))
    files['components/OtherChoice.tsx'] = files['components/Choice.tsx']
    files['app/page.tsx'] = """import Choice from '@/components/Choice';
    import OtherChoice from '@/components/OtherChoice';
    export default function Page(){return <nav>
      <Choice data-id="a" label="A" initialVariant="selected"
        data-responsive='{"_bp":[480],"480":{"initialVariant":"base"}}'/>
      <Choice data-id="b" label="B"/>
      <OtherChoice data-id="c" label="C"/>
    </nav>}"""
    with sync_playwright() as pw:
        browser=pw.chromium.launch(headless=True)
        try:
            page=browser.new_page()
            page.add_init_script("""window.addEventListener('message', e => {
                if(e.data?.type==='preview:ready')window.postMessage({type:'preview:project-files',files:Object.entries("""+json.dumps(files)+""")},location.origin)
            })""")
            page.goto(sites['preview'])
            a,b,c=[page.locator('[data-id='+key+']') for key in 'abc']
            expect(a).to_have_count(1,timeout=15000)
            expect(a).to_have_attribute('data-rv-hydrated','',timeout=15000)
            expect(a).to_have_text('A selected')
            c.click()
            expect(c).to_have_text('C selected')
            b.click()
            expect(a).to_have_text('A base')
            expect(b).to_have_text('B selected')
            a.click()
            expect(b).to_have_text('B base')
            expect(a).to_have_text('A selected')
            expect(c).to_have_text('C selected')
        finally:
            browser.close()


def exercise(page, url, preview):
    files = INPUT_FILES if INPUT_FILES is not None else json.loads((PROOF/'fixture.json').read_text(encoding='utf-8'))
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    if preview:
        page.add_init_script("""window.addEventListener('message', e => {
            if(e.data?.type==='preview:ready')window.postMessage({type:'preview:project-files',files:Object.entries("""+json.dumps(files)+""")},location.origin)
        })""")
    page.set_default_timeout(6000)
    print('Checking', 'preview' if preview else 'export',flush=True)
    page.on('pageerror',lambda error: print('pageerror',str(error),flush=True))
    page.goto(url)
    first = page.locator('[data-id=first]')
    second = page.locator('[data-id=second]')
    trigger = first.get_by_role('button', name='First', exact=True)
    state = first.locator('[data-id=state]')
    expect(first).to_have_count(1,timeout=15000)
    expect(page.locator('style[data-rv-copies]')).to_have_count(0)
    expect(trigger).to_be_visible(timeout=15000)
    expect(second.get_by_role('button',name='Second')).to_be_visible()
    expect(first).to_have_attribute('data-rv-hydrated','')
    rows = []
    for width in WIDTHS:
        print('width',width,flush=True)
        page.set_viewport_size({'width':width,'height':800})
        expected = 'compact' if width <= 480 else 'tablet' if width <= 768 else 'default'
        expect(state).to_have_text(expected)
        expect(second.locator('[data-id=state]')).to_have_text('default')
        expect(first.locator('[data-id=panel]')).to_be_hidden()
        boxes = [first.bounding_box(),second.bounding_box()]
        assert abs(boxes[0]['width']-150)<=2 and abs(boxes[1]['width']-180)<=2
        rows.append(boxes)
        trigger.click()
        expect(state).to_have_text('open')
        expect(first.locator('[data-id=panel]')).to_be_visible()
        expect(second.locator('[data-id=panel]')).to_be_hidden()
        first.get_by_role('button',name='Close').press('Enter')
        expect(state).to_have_text(expected)
        page.keyboard.press('Shift+Tab')
        expect(trigger).to_be_focused()
        page.keyboard.press('Space')
        expect(state).to_have_text('open')
        page.keyboard.press('Enter')
        expect(state).to_have_text(expected)
    one,two,three=[page.get_by_role('button',name=re.compile('^'+label+' ')) for label in ('One','Two','Three')]
    one.click()
    expect(one).to_have_text('One selected')
    three.click()
    expect(three).to_have_text('Three selected')
    two.click()
    expect(two).to_have_text('Two selected')
    expect(one).to_have_text('One base')
    one.press('Space')
    expect(one).to_have_text('One selected')
    expect(two).to_have_text('Two base')
    two.press('Enter')
    expect(two).to_have_text('Two selected')
    expect(one).to_have_text('One base')
    expect(three).to_have_text('Three selected')
    def option(label):
        return page.get_by_role('button',name=re.compile('^'+label+' '))
    a,b,c=map(option,['TabA','TabB','TabC'])
    x,y=map(option,['ModelA','ModelB'])
    expect(a).to_have_text('TabA selected')
    a.click()
    expect(a).to_have_css('outline-style','none')
    page.keyboard.press('Tab')
    expect(b).to_be_focused()
    expect(b).not_to_have_css('outline-style','none')
    page.keyboard.press('Enter')
    expect(b).to_have_attribute('aria-pressed','true')
    b.click()
    expect(b).to_have_css('outline-style','none')
    expect(b).to_have_attribute('aria-pressed','true')
    b.press('Enter')
    a.click()
    expect(a).to_have_attribute('aria-pressed','true')
    expect(a).to_have_css('outline-style','none')
    for current,previous in [(b,a),(x,y),(c,b),(y,x)]:
        current.click()
        expect(current).to_have_attribute('aria-pressed','true')
        expect(current).to_have_css('outline-style','none')
        expect(previous).to_have_attribute('aria-pressed','false')
        current.click()
        expect(current).to_have_attribute('aria-pressed','true')
        current.press('Enter')
        expect(current).to_have_attribute('aria-pressed','true')
    expect(c).to_have_text('TabC selected')
    expect(y).to_have_text('ModelB selected')
    expect(a).to_have_text('TabA base')
    alpha=page.get_by_role('button',name='Alpha',exact=True)
    beta=page.get_by_role('button',name='Beta',exact=True)
    expect(alpha).to_be_visible()
    alpha.press('Enter')
    expect(page.get_by_text('Alpha note',exact=True)).to_be_hidden()
    expect(page.get_by_text('Beta note',exact=True)).to_be_visible()
    beta.press('Space')
    expect(page.get_by_text('Beta note',exact=True)).to_be_hidden()
    before = page.evaluate('history.length')
    page.get_by_role('link',name='Next').click()
    expect(page.get_by_text('Destination',exact=True)).to_be_visible()
    assert page.evaluate('history.length') == before+1
    with page.expect_navigation(wait_until='domcontentloaded'):
        page.evaluate('location.reload()')
    expect(page.get_by_text('Destination',exact=True)).to_be_visible()
    expect(page).to_have_url(url+'/other')
    assert page.evaluate('history.length') == before+1
    page.evaluate('history.back()')
    expect(page).to_have_url(url+'/')
    expect(first).to_have_count(1,timeout=15000)
    expect(trigger).to_be_visible(timeout=15000)
    assert not errors, errors
    return rows


@pytest.mark.parametrize('engine',['chromium','firefox','webkit'])
def test_interaction_parity(engine,sites):
    with sync_playwright() as pw:
        runtime = getattr(pw,engine)
        browser=runtime.launch(headless=True,timeout=15000)
        try:
            snapshots={}
            for surface,url in sites.items():
                page=browser.new_page(viewport={'width':1280,'height':800}, reduced_motion='reduce')
                snapshots[surface]=exercise(page,url,surface=='preview')
                page.close()
            for width, preview, exported in zip(WIDTHS,snapshots['preview'],snapshots['export']):
                for a,b in zip(preview,exported):
                    for dim in ('x','y','width','height'):
                        assert abs(a[dim]-b[dim])<=2,(engine,width,dim,a,b)
        finally:
            browser.close()
