"""Exercise the packaged Builder theme bridge against a real browser."""
import json
import queue
import re
import subprocess
import threading
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import pytest
from playwright.sync_api import sync_playwright, expect


ROOT = Path(__file__).resolve().parents[1]
STATIC = ROOT / 'gitide_server/static'
BUNDLE = ROOT / 'outputs/builder-visual'



@pytest.fixture
def host():
    html = """<!doctype html><html data-ui="okestre" data-theme="light">
    <head><link rel="stylesheet" href="/legacy.css"><link rel="stylesheet" href="/shell.css"><link rel="stylesheet" href="/builder.css">
    <link rel="stylesheet" href="/navigation.css"><link rel="stylesheet" href="/components.css"><style>html { --bg-hover: #303030; } .tab-pane:not(.active){display:none} .main-layout{display:flex;height:850px} .ok-workspace-surface{flex:1;display:flex} .tab-pane{flex:1}</style>
    <script>window.OKESTRE_DESKTOP_KEY='test';window.state={activeProjectId:1}; window.switchTab = id => { document.querySelectorAll(".nav-item[data-tab]").forEach(b=>b.classList.toggle("active",b.dataset.tab===id)); document.querySelectorAll(".tab-pane").forEach(p=>p.classList.toggle("active",p.id===id)); if(id==="tab-builder-visual")window.okestreBuilderUI.open(); };</script>
    <script defer src="/builder.js"></script><script defer src="/navigation.js"></script><script defer src="/unlock.js"></script></head>
    <body><div class="app-container"><header class="topbar"><div class="brand"></div></header><div class="main-layout"><div class="ok-workspace-surface"><aside class="sidebar"><nav class="sidebar-nav"><div class="sidebar-category"><span class="sidebar-category-title">1. Workspace</span><button class="nav-item active" data-tab="tab-files"><span class="nav-label">Arquivos</span></button><button class="nav-item" data-tab="tab-builder-visual" title="Builder Visual"><i data-lucide="panels-top-left"></i><span class="nav-label">Builder Visual</span></button></div><div class="sidebar-category"><span class="sidebar-category-title">2. Engenharia</span><button class="nav-item" data-tab="tab-agent"><span class="nav-label">Agente</span></button></div></nav></aside><main class="content-area"><div id="tab-files" class="tab-pane ok-page active">Arquivos</div><div id="tab-agent" class="tab-pane ok-page">Agente</div><div id="tab-builder-visual" class="tab-pane ok-page">
    <div id="builder-notice"><p id="builder-status"></p><button id="builder-retry"></button></div>
    <div id="builder-frame-container" style="height:760px"></div></div></main></div></div></div></body></html>"""
    runtime = {}
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass
        def send(self, body, content_type):
            self.send_response(200)
            self.send_header('Content-Type', content_type)
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        def do_GET(self):
            name = {'/legacy.css': 'rebrand.css', '/shell.css': 'workspace-shell.css', '/builder.css': 'builder-visual.css',
                    '/components.css': 'workspace-components.css', '/builder.js': 'builder-visual.js', '/navigation.js': 'workspace-navigation.js', '/navigation.css': 'workspace-navigation.css', '/unlock.js': 'navigation-unlock.js'}.get(self.path)
            if name:
                self.send((STATIC / name).read_bytes(), 'text/javascript' if name.endswith('.js') else 'text/css')
            else:
                self.send(html.encode('utf-8'), 'text/html; charset=utf-8')
        def do_POST(self):
            self.rfile.read(int(self.headers.get('Content-Length', '0')))
            self.send(json.dumps(runtime).encode('utf-8'), 'application/json')

    with ThreadingHTTPServer(('127.0.0.1', 0), Handler) as server:
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield f'http://127.0.0.1:{server.server_port}', runtime
        finally:
            server.shutdown()
            thread.join(timeout=5)


def test_builder_inherits_host_theme_without_changing_page_preview(tmp_path, host):
    parent, runtime = host
    if not (BUNDLE / 'editor/index.html').exists():
        pytest.skip('Build the Builder bundle first (scripts/build-builder.ps1)')
    with (tmp_path / 'runtime.log').open('w', encoding='utf-8') as log:
        proc = subprocess.Popen(
            ['node', str(BUNDLE / 'server.mjs'), '--home', str(tmp_path / 'workspace'),
             '--parent-origin', parent, '--project-name', 'Theme regression'],
            cwd=BUNDLE, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
            stderr=log, text=True, encoding='utf-8',
        )
        messages = queue.Queue()

        def read_output():
            for line in proc.stdout:
                try:
                    message = json.loads(line)
                except ValueError:
                    continue
                if message.get('type') == 'ready':
                    messages.put(message)
            messages.put(None)

        threading.Thread(target=read_output, daemon=True).start()
        try:
            ready = messages.get(timeout=60)
            assert ready, 'Builder runtime did not start'
            runtime.update(ok=True, url=ready['url'], origin=ready['origin'])
            with sync_playwright() as pw:
                browser = pw.chromium.launch(channel='msedge', headless=True)
                page = browser.new_page(viewport={'width': 1500, 'height': 900})
                page.on('requestfailed', lambda request: print('request failed:', request.resource_type, request.failure))
                page.on('pageerror', lambda error: print('page error:', str(error)))
                page.on('console', lambda message: print('browser:', message.type, message.text[:300]) if message.type == 'error' else None)
                # Observe the entire boot, including the period before React
                # mounts the editor. A snapshot after readiness misses flashes.
                page.add_init_script("""(() => {
                    window.__okestreSawStartupSkeleton = false;
                    const inspect = () => {
                        if ([...document.querySelectorAll('style')].some(s =>
                            s.textContent.includes('rvy-shell-pulse'))) {
                            window.__okestreSawStartupSkeleton = true;
                        }
                    };
                    new MutationObserver(inspect).observe(document, {
                        childList: true, subtree: true, characterData: true
                    });
                })()""")
                page.goto(parent + '/')
                rail = page.locator('.ok-activity-rail')
                builder = rail.get_by_role('button', name='Builder Visual', exact=True)
                expect(builder).to_be_visible()
                icon = builder.locator('svg')
                expect(icon).to_be_visible()
                expect(icon).to_have_css('width', '18px')
                expect(icon).to_have_css('height', '18px')
                assert builder.evaluate("el => ['::before','::after'].every(p => getComputedStyle(el,p).content === 'none')")
                assert builder.evaluate("el => {const a=el.getBoundingClientRect(),b=el.querySelector('svg').getBoundingClientRect();return Math.abs(a.x+a.width/2-b.x-b.width/2)<1 && Math.abs(a.y+a.height/2-b.y-b.height/2)<1}")
                expect(page.locator('.sidebar-nav [data-tab="tab-builder-visual"]')).to_have_count(0)
                page.evaluate("document.querySelector('.app-container').classList.add('sidebar-collapsed')")
                builder.click()
                expect(builder).to_have_attribute('aria-pressed', 'true')
                expect(page.locator('#tab-builder-visual')).to_be_visible()
                page.evaluate("document.querySelector('.app-container').classList.remove('sidebar-collapsed')")
                tools = page.locator('.builder-tool-navigation')
                expect(tools).to_be_visible()
                expect(tools.locator('h2,p,.builder-back')).to_have_count(0)
                expect(tools.get_by_role('button', name='IA do Builder')).to_be_visible()
                expect(page.locator('.sidebar-nav')).not_to_be_visible()
                frame = page.frame_locator('#builder-frame-container iframe')
                root = frame.locator('html')
                expect(root).to_have_attribute('data-okestre-palette', 'true', timeout=15000)
                expect(root).to_have_attribute('data-okestre-theme', 'light')
                expect(frame.locator('[data-canvas-viewport]')).to_be_visible(timeout=60000)
                assert root.evaluate("() => window.__okestreSawStartupSkeleton === false"), 'Startup skeleton was mounted'
                assert root.evaluate("""() => ![...document.querySelectorAll('#root div')].some(
                    el => el.style.position === 'fixed' && el.style.zIndex === '100000' &&
                          el.style.inset === '0px' && el.textContent.includes('rvy-shell-pulse')
                )"""), 'Startup overlay is blocking the editor'
                # Full-bleed iframe inside the real shared .ok-page wrapper.
                expect(page.locator('#tab-builder-visual')).to_have_css('padding', '0px')
                assert page.locator('#builder-frame-container iframe').evaluate("""el => {
                    const a=el.getBoundingClientRect(), b=el.closest('.content-area').getBoundingClientRect();
                    return Math.abs(a.left-b.left)<1 && Math.abs(a.top-b.top)<1 &&
                           Math.abs(a.right-b.right)<1 && Math.abs(a.bottom-b.bottom)<1;
                }""")
                tools.get_by_role('button', name='Componentes', exact=True).click()
                expect(frame.locator('[data-library-panel]')).to_be_visible()
                expect(frame.locator('[data-library-panel]')).to_have_css('background-color', 'rgba(0, 0, 0, 0)')
                assert frame.locator('[data-editor-panel="left-primary"]').evaluate("""el => {
                    const r=el.getBoundingClientRect();
                    return r.left===0 && r.top===0 && r.width===308 && Math.abs(r.bottom-innerHeight)<1;
                }""")
                preview_mode = root.get_attribute('data-okestre-canvas-theme')
                assert preview_mode in ('light', 'dark')

                for mode in ('light', 'dark', 'light'):
                    page.evaluate('(mode) => document.documentElement.dataset.theme=mode', mode)
                    expect(root).to_have_attribute('data-okestre-theme', mode)
                    expect(icon).to_be_visible()
                    assert builder.evaluate("el => getComputedStyle(el.querySelector('svg')).stroke === getComputedStyle(el).color")
                    assert root.evaluate("el => el.classList.contains('dark')") == (mode == 'dark')
                    assert root.get_attribute('data-okestre-canvas-theme') == preview_mode
                    for editor_token, shell_token in (
                        ('--bg-canvas', '--shell-bg'), ('--bg-panel', '--shell-bg'),
                        ('--bg-toolbar', '--shell-panel'), ('--text-primary', '--shell-text'),
                        ('--segmented-bg', '--shell-active'), ('--border-light', '--shell-border'),
                    ):
                        expected = page.evaluate(
                            'name => getComputedStyle(document.documentElement).getPropertyValue(name).trim()',
                            shell_token)
                        actual = root.evaluate('(el, name) => getComputedStyle(el).getPropertyValue(name).trim()',
                                               editor_token)
                        assert actual == expected, (mode, editor_token, actual, expected)
                    def shell_color(token):
                        return page.evaluate("""token => {
                          const probe = document.createElement('div');
                          probe.style.backgroundColor = 'var(' + token + ')';
                          document.body.append(probe);
                          const color = getComputedStyle(probe).backgroundColor;
                          probe.remove(); return color;
                        }""", token)

                    bg = shell_color('--shell-bg')
                    expect(frame.locator('[data-canvas-viewport]')).to_have_css('background-color', bg)
                    expect(frame.locator('[data-editor-panel="left-primary"]')).to_have_css('background-color', bg)
                    expect(frame.locator('[data-properties-panel]')).to_have_css('background-color', bg)
                    search = frame.locator('[data-library-panel] input[placeholder^="Search"]')
                    expect(search).to_have_css('background-color', shell_color('--shell-panel'))
                    expect(search).to_have_css('border-top-color', shell_color('--shell-border'))
                    islands = frame.locator('[data-okestre-chrome-island]')
                    expect(islands).to_have_count(3)
                    for island in islands.all():
                        expect(island).to_have_css('background-color', bg)
                    active = page.locator('.builder-tool-navigation [aria-pressed="true"]')
                    expect(active).to_have_count(1)
                    expect(active).to_have_css('background-color', shell_color('--shell-active'))
                    expect(active).to_have_css('color', shell_color('--shell-text'))

                # Secondary Insert panel remains docked without a gap or shadow.
                tools.get_by_role('button', name='Inserir elementos', exact=True).click()
                categories = frame.locator('[data-okestre-category-icon]')
                expect(categories.first).to_be_visible()
                for name in ('layout-grid', 'plug', 'shapes', 'settings', 'list', 'list-tree',
                             'wand-sparkles', 'image', 'type', 'mouse-pointer-2'):
                    expect(frame.locator(f'[data-okestre-category-icon="{name}"]').first).to_be_visible()
                for mode in ('dark', 'light'):
                    page.evaluate('(mode) => document.documentElement.dataset.theme=mode', mode)
                    expect(root).to_have_attribute('data-okestre-theme', mode)
                    assert categories.evaluate_all("""icons => icons.length >= 10 && icons.every(icon => {
                        const style=getComputedStyle(icon), parent=getComputedStyle(icon.parentElement);
                        const box=icon.getBoundingClientRect();
                        return box.width===18 && box.height===18 && style.fill==='none' &&
                               style.stroke===style.color && parent.backgroundColor==='rgba(0, 0, 0, 0)' &&
                               [...icon.querySelectorAll('[stroke]')].every(el=>getComputedStyle(el).stroke===style.color) &&
                               [...icon.querySelectorAll('[stroke-width]')].every(el=>el.getAttribute('stroke-width')==='1.5');
                    })""")
                frame.get_by_placeholder('Search elements…').fill('Button')
                secondary = frame.locator('[data-editor-panel="left-secondary"]')
                expect(secondary).to_be_visible()
                expect(secondary).to_have_css('box-shadow', 'none')
                assert secondary.evaluate("""el => {
                    const r=el.getBoundingClientRect(), primary=document.querySelector('[data-editor-panel="left-primary"]').getBoundingClientRect();
                    return r.left===primary.right && r.top===0 && Math.abs(r.bottom-innerHeight)<1;
                }""")
                frame.get_by_placeholder('Search elements…').fill('')
                tools.get_by_role('button', name='Estilos', exact=True).click()
                expect(frame.locator('[data-library-panel]')).to_be_visible()
                expect(frame.locator('[data-library-panel]')).to_have_css('background-color', 'rgba(0, 0, 0, 0)')

                # Top toolbar: use the real editor, not a mock layout.
                toolbar = frame.locator('[data-okestre-top-toolbar]')
                bar = toolbar.locator('#bottom-toolbar-container')
                expect(bar).to_be_visible()
                assert bar.evaluate("""el => {
                    const r=el.getBoundingClientRect();
                    return r.top>=0 && r.top<=56 && r.bottom<innerHeight/3 &&
                           r.left>=0 && r.right<=innerWidth;
                }""")
                for name in ('mouse-pointer-2','frame','type','rows-2','triangle','search','message-circle'):
                    expect(bar.locator(f'[data-okestre-toolbar-icon="{name}"]').first).to_be_visible()
                for mode in ('dark','light'):
                    page.evaluate('(mode) => document.documentElement.dataset.theme=mode', mode)
                    expect(root).to_have_attribute('data-okestre-theme', mode)
                    expect(bar.locator('[data-okestre-toolbar-surface]')).to_have_css('background-color', shell_color('--shell-panel'))
                    assert bar.locator('[data-okestre-toolbar-icon]').evaluate_all("""icons => icons.every(icon => {
                        const s=getComputedStyle(icon);
                        return s.fill==='none' && s.stroke===s.color && icon.getAttribute('stroke-width')==='1.5';
                    })""")
                bar.get_by_role('button', name='Shapes — opções').click()
                square = bar.get_by_role('button', name='Square R', exact=True)
                expect(square).to_be_visible()
                assert square.evaluate("""el => el.getBoundingClientRect().top >= document.querySelector('#bottom-toolbar-container').getBoundingClientRect().bottom""")
                square.click()
                expect(bar.locator('[title="Shapes"]')).to_have_attribute('aria-pressed','true')
                bar.locator('[title="Select (V) / Hand (H)"]').click()
                expect(bar.locator('[title="Select (V) / Hand (H)"]')).to_have_attribute('aria-pressed','true')
                bar.get_by_role('button', name=re.compile(r'^\d+%$')).click()
                zoom = bar.get_by_role('button', name='Zoom 100% Shift+3')
                expect(zoom).to_be_visible()
                assert zoom.evaluate("""el => el.getBoundingClientRect().top >= document.querySelector('#bottom-toolbar-container').getBoundingClientRect().bottom""")
                zoom.click()
                bar.locator('[data-palette-toggle]').click()
                palette = frame.locator('[data-okestre-toolbar-palette]')
                expect(palette).to_be_visible()
                assert palette.evaluate("""el => {
                    const r=el.getBoundingClientRect(), b=document.querySelector('#bottom-toolbar-container').getBoundingClientRect();
                    return r.top>=b.bottom && Math.abs(r.x+r.width/2-b.x-b.width/2)<2;
                }""")
                palette.locator('input').press('Escape')
                expect(palette).not_to_be_visible()
                page.set_viewport_size({'width':1000,'height':800})
                assert bar.evaluate("""el => { const r=el.getBoundingClientRect(); return r.top>=52 && r.top<65 && r.left>=0 && r.right<=innerWidth; }""")
                page.set_viewport_size({'width':1500,'height':900})

                # The old theme button remains a separate preview control.
                toggle = frame.locator('[title^="Página: tema"]')
                expect(toggle).to_be_visible()
                toggle.click()
                expect(root).to_have_attribute('data-okestre-canvas-theme',
                                               'light' if preview_mode == 'dark' else 'dark')
                expect(root).to_have_attribute('data-okestre-theme', 'light')
                assert not root.evaluate("el => el.classList.contains('dark')")
                rail.get_by_role('button', name='Workspace', exact=True).click()
                expect(page.locator('#tab-files')).to_be_visible()
                expect(page.locator('#tab-files')).to_have_css('padding', '12px')
                expect(builder).to_have_attribute('aria-pressed', 'false')
                expect(tools).not_to_be_visible()
                builder.click()
                expect(tools).to_be_visible()
                expect(page.locator('#builder-frame-container iframe')).to_have_count(1)
                rail.get_by_role('button', name='Todas as áreas', exact=True).click()
                expect(page.locator('#tab-files')).to_be_visible()
                expect(tools).not_to_be_visible()
                browser.close()
        finally:
            if proc.poll() is None:
                try:
                    proc.stdin.write('shutdown\n')
                    proc.stdin.flush()
                    proc.stdin.close()
                    proc.wait(timeout=10)
                except (subprocess.TimeoutExpired, OSError):
                    proc.kill()
                    proc.wait(timeout=10)
