"""Offline browser integration for the Workspace's own Monaco editor."""
import functools
import json
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
STATIC = ROOT / 'gitide_server/static'


def test_workspace_monaco_offline_and_file_io():
    assert (STATIC / 'vendor/monaco/vs/loader.js').is_file(), 'Run scripts/prepare-workspace-monaco.ps1'
    source = (STATIC / 'app.js').read_text(encoding='utf-8')
    code = source[source.index('let workspaceOpenSequence = 0;'):source.index('function openWorkspaceNewFileModal(')]
    html = """<!doctype html><html data-ui="okestre" data-theme="dark"><head>
    <link rel="stylesheet" href="/static/rebrand.css"><link rel="stylesheet" href="/static/workspace-shell.css">
    <link rel="stylesheet" href="/static/workspace-code-editor.css"></head><body>
    <div id="tab-files"><div class="files-layout" style="height:720px"><aside class="file-tree-panel"><div id="file-tree"></div></aside>
    <div class="editor-panel"><header id="editor-header" class="panel-header"><span id="active-file-name"></span>
    <button id="workspace-editor-toggle" disabled>Habilitar edição</button><button id="btn-save-file" disabled>Salvar</button></header>
    <div class="editor-body-wrapper"><div id="editor-meta"><span id="meta-size"></span><span id="meta-mtime"></span></div>
    <div class="workspace-code-container"><div id="workspace-monaco"></div><div id="workspace-editor-status"></div></div>
    </div><div id="file-snapshots-drawer"></div></div></div></div>
    <script src="/static/workspace-code-editor.js"></script><script>
    const state={activeProjectId:1,activeFilepath:null};
    const getHeaders=()=>({'Content-Type':'application/json'}); const loadFiles=()=>{};const loadHistoryTimeline=()=>{};const gitideNotify=()=>{};
    </script><script>""" + code + """document.getElementById('btn-save-file').onclick=saveFile;</script></body></html>"""
    writes = []
    class Handler(SimpleHTTPRequestHandler):
        def log_message(self, *_): pass
        def reply(self, data, kind='application/json'):
            raw = data.encode('utf-8')
            self.send_response(200)
            self.send_header('Content-Type', kind)
            self.send_header('Content-Length', str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)
        def do_GET(self):
            if self.path == '/':
                return self.reply(html, 'text/html; charset=utf-8')
            if '/files/read?' in self.path:
                return self.reply(json.dumps({'content':'const answer: number = 42;\n' if 'sample.ts' in self.path else '{"value": 1}'}))
            if self.path.startswith('/static/'):
                self.path = self.path.removeprefix('/static')
            return super().do_GET()
        def do_POST(self):
            writes.append((self.path,json.loads(self.rfile.read(int(self.headers['Content-Length'])))))
            self.reply('{"status":"success"}')

    with ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(STATIC))) as server:
        thread=threading.Thread(target=server.serve_forever,daemon=True)
        thread.start()
        try:
            with sync_playwright() as pw:
                browser=pw.chromium.launch(channel='msedge',headless=True)
                page=browser.new_page(viewport={'width':1280,'height':900})
                origin=f'http://127.0.0.1:{server.server_port}'
                page.route('**/*',lambda route: route.continue_() if route.request.url.startswith(origin) else route.abort())
                page.on('pageerror',lambda error: print('PAGE ERROR:',error))
                page.on('console',lambda msg: print('BROWSER:',msg.text) if msg.type=='error' else None)
                page.goto(origin)
                page.evaluate("openFile('sample.ts',26,'2026-11-28')")
                editor=page.locator('#workspace-monaco .monaco-editor')
                expect(editor).to_be_visible(timeout=20000)
                expect(page.locator('#workspace-editor-status')).to_have_text('Somente leitura')
                assert page.evaluate("okestreCodeEditor.editor.getModel().getLanguageId()") == 'typescript'
                # Verify the local TS language worker, not just the highlighting shell.
                assert page.evaluate("""async () => {
                    const uri=okestreCodeEditor.editor.getModel().uri;
                    const factory=await monaco.languages.typescript.getTypeScriptWorker();
                    const worker=await factory(uri);
                    return Array.isArray(await worker.getSyntacticDiagnostics(uri.toString()));
                }""")
                assert page.evaluate("okestreCodeEditor.editor.getOption(monaco.editor.EditorOption.readOnly)")
                expect(page.locator('#btn-save-file')).to_be_disabled()
                page.locator('#workspace-editor-toggle').click()
                page.evaluate("okestreCodeEditor.editor.setPosition({lineNumber:1,column:1});okestreCodeEditor.editor.focus()")
                page.keyboard.type('// test ')
                expect(page.locator('#btn-save-file')).to_be_enabled()
                page.keyboard.press('Control+s')
                expect(page.locator('#btn-save-file')).to_be_disabled()
                expect(page.locator('#workspace-editor-status')).to_have_text('Edição habilitada')
                assert writes == [('/api/projects/1/files/write',{'filepath':'sample.ts','content':'// test const answer: number = 42;\n'})]
                page.evaluate("document.documentElement.dataset.theme='light'")
                expect(editor).to_have_class(__import__('re').compile(r'(?:^|\s)vs(?:\s|$)'))
                page.evaluate("openFile('config.json',12,'2026-11-28')")
                expect(page.locator('#workspace-editor-status')).to_have_text('Somente leitura')
                assert page.evaluate("okestreCodeEditor.editor.getModel().getLanguageId()") == 'json'
                assert page.evaluate("okestreCodeEditor.value()") == '{"value": 1}'
                assert len(writes)==1
                page.locator('#workspace-editor-toggle').click()
                page.evaluate("okestreCodeEditor.editor.setPosition({lineNumber:1,column:1});okestreCodeEditor.editor.focus()")
                page.keyboard.type(' ')
                expect(page.locator('#workspace-editor-status')).to_have_text('Alterações não salvas')
                page.once('dialog',lambda dialog: dialog.dismiss())
                page.evaluate("openFile('sample.ts',26,'2026-11-28')")
                assert page.evaluate("okestreCodeEditor.editor.getModel().getLanguageId()") == 'json'
                page.once('dialog',lambda dialog: dialog.accept())
                page.evaluate("openFile('sample.ts',26,'2026-11-28')")
                expect(page.locator('#workspace-editor-status')).to_have_text('Somente leitura')
                assert page.evaluate("okestreCodeEditor.editor.getModel().getLanguageId()") == 'typescript'
                assert len(writes)==1
                browser.close()
        finally:
            server.shutdown()
            thread.join(timeout=5)
