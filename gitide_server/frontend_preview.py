"""Isolated front-end rendering and exact-source CSS editing (no injected styles)."""
import asyncio
import base64
import hashlib
import mimetypes
import os
import re
import secrets
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import unquote, urlsplit
from typing import Literal

from fastapi import Depends, HTTPException
from pydantic import BaseModel, Field

ASSETS = {'.html', '.htm', '.css', '.js', '.mjs', '.json', '.svg', '.png', '.jpg', '.jpeg', '.webp', '.gif', '.ico', '.woff', '.woff2', '.ttf', '.wasm'}
SOURCE_ASSETS = ASSETS | {'.vue', '.scss'}
ORIGIN = 'http://okestre-preview.invalid'


def safe_asset(root, relative, source=False):
    from gitide_server.vcs import is_ignored
    root = Path(root).resolve()
    path = (root / relative).resolve()
    if not path.is_relative_to(root) or any(p.startswith('.') for p in path.relative_to(root).parts):
        raise ValueError('Arquivo fora da área pública do projeto.')
    if path.suffix.lower() not in (SOURCE_ASSETS if source else ASSETS) or not path.is_file() or path.stat().st_size > 15_000_000:
        raise ValueError('Arquivo ausente, não suportado ou maior que 15 MB.')
    if is_ignored(str(root), str(path)):
        raise ValueError('Arquivo bloqueado pelo .gitideignore.')
    return path


def offset(text, line, column):
    """CDP columns count UTF-16 code units, including on non-BMP text."""
    lines = text.splitlines(keepends=True)
    if line >= len(lines):
        if line == len(lines) and column == 0:
            return len(text)
        raise ValueError('Intervalo CSS inválido.')
    prefix = lines[line].encode('utf-16-le')[:column * 2].decode('utf-16-le')
    return sum(map(len, lines[:line])) + len(prefix)


def declarations_only(text):
    """Reject block escapes and unfinished strings/comments before source replacement."""
    i, quote, comment = 0, None, False
    stack = []
    while i < len(text):
        char = text[i]
        if comment:
            if text[i:i + 2] == '*/':
                comment = False
                i += 2
                continue
        elif quote:
            if char == '\\':
                i += 2
                continue
            if char == quote:
                quote = None
        elif text[i:i + 2] == '/*':
            comment = True
            i += 2
            continue
        elif char in {'"', "'"}:
            quote = char
        elif char in '{}':
            return False
        elif char in '([':
            stack.append(char)
        elif char in ')]':
            if not stack or stack.pop() != {')': '(', ']': '['}[char]:
                return False
        elif char == '\\':
            if i + 1 == len(text):
                return False
            i += 2
            continue
        i += 1
    return not quote and not comment and not stack


def declaration_tokens(text):
    """Ignore compiler formatting, preserve identifiers, strings and token boundaries."""
    tokens = re.findall(r'/\*.*?\*/|"(?:\\.|[^"\\])*"|\'(?:\\.|[^\'\\])*\'|[-\w]+|[^\s]', text, re.S)
    return [token for token in tokens if not token.startswith('/*')]


class PreviewEngine:
    def __init__(self):
        self.sessions = {}
        self.playwright = None
        self.browser = None

    def close(self, project_id):
        session = self.sessions.pop(project_id, None)
        if session:
            try:
                session['page'].context.close()
            finally:
                if session.get('runtime'):
                    session['runtime'].close()

    def open(self, project_id, root, entry, width, mode='html', directory='.'):
        from playwright.sync_api import sync_playwright
        from gitide_server.frontend_runtime import FrontendProcess, detect
        info = detect(root, directory)
        use_vite = mode == 'vite' or (mode == 'auto' and info['vite'])
        if not use_vite:
            entry = (Path(directory) / entry).as_posix()
            safe_asset(root, entry)
        if not use_vite and Path(entry).suffix.lower() not in {'.html', '.htm'}:
            raise ValueError('Selecione o HTML de entrada do front-end.')
        if self.playwright is None:
            bundled = Path(getattr(sys, '_MEIPASS', '')) / 'ms-playwright'
            if bundled.is_dir():
                os.environ['PLAYWRIGHT_BROWSERS_PATH'] = str(bundled)
            self.playwright = sync_playwright().start()
        if self.browser is None:
            try:
                self.browser = self.playwright.chromium.launch(headless=True)
            except Exception:
                self.browser = self.playwright.chromium.launch(channel='msedge', headless=True)
        self.close(project_id)
        while len(self.sessions) >= 3:
            self.close(next(iter(self.sessions)))
        runtime = FrontendProcess(root, directory) if use_vite else None
        origin = runtime.origin if runtime else ORIGIN
        context = self.browser.new_context(viewport={'width': width, 'height': 800}, service_workers='block', accept_downloads=False)
        context.route_web_socket('**/*', lambda ws: ws.connect_to_server() if runtime and urlsplit(ws.url).netloc == urlsplit(origin).netloc else ws.close())
        page = context.new_page()
        webroot = Path(directory) if runtime else Path(entry).parent
        session = {'page': page, 'root': root, 'webroot': webroot, 'headers': {}, 'rules': {}, 'id': secrets.token_hex(16), 'blocked': set(), 'origin': origin, 'runtime': runtime, 'mode': 'vite' if runtime else 'html'}
        def serve(route):
            parsed = urlsplit(route.request.url)
            try:
                if parsed.scheme + '://' + parsed.netloc != origin or route.request.method != 'GET':
                    raise ValueError('Rede externa desativada')
                relative = unquote(parsed.path).lstrip('/')
                if runtime:
                    # Vite only: no API traffic, data mutations, external hosts or arbitrary filesystem reads.
                    if relative.startswith(('api/', '@fs/')) or any(part.startswith('.') and part not in {'.vite'} for part in Path(relative).parts):
                        raise ValueError('Recurso não público')
                    if route.request.resource_type in {'fetch', 'xhr'} and Path(relative).suffix not in {'.json', '.js', '.css', '.wasm'}:
                        raise ValueError('API desativada')
                    route.continue_()
                    return
                if not Path(relative).suffix and route.request.resource_type == 'document':
                    relative = Path(entry).name
                path = safe_asset(root, webroot / relative)
                mime = {'.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css'}.get(path.suffix.lower()) or mimetypes.guess_type(path.name)[0] or 'application/octet-stream'
                if mime.startswith('text/') or mime in {'application/json', 'image/svg+xml'}:
                    mime += '; charset=utf-8'
                route.fulfill(body=path.read_bytes(), content_type=mime)
            except (ValueError, OSError):
                session['blocked'].add(parsed.path)
                route.abort()
        context.route('**/*', serve)
        def popup(child):
            # Keep target=_blank navigation inside this preview's history and origin.
            try:
                target = child.url
                if target.startswith(origin + '/'):
                    page.goto(target, wait_until='domcontentloaded', timeout=10000)
            finally:
                child.close()
        page.on('popup', popup)
        cdp = context.new_cdp_session(page)
        session['cdp'] = cdp
        cdp.on('CSS.styleSheetAdded', lambda event: session['headers'].__setitem__(event['header']['styleSheetId'], event['header']))
        cdp.send('DOM.enable')
        cdp.send('CSS.enable')
        self.sessions[project_id] = session
        try:
            page.goto(origin + ('/' if runtime else '/' + Path(entry).name), wait_until='networkidle', timeout=30000)
            return self.picture(session)
        except Exception:
            self.close(project_id)
            raise

    def session(self, project_id, session_id):
        session = self.sessions.get(project_id)
        if not session or session['id'] != session_id:
            raise ValueError('Prévia expirada. Renderize novamente.')
        return session

    def picture(self, session):
        return {'session': session['id'], 'image': base64.b64encode(session['page'].screenshot()).decode(), 'blocked': sorted(session['blocked']), 'width': session['page'].viewport_size['width'], 'url': session['page'].url, 'mode': session['mode']}

    def source_rule(self, s, header, style):
        cdp = s['cdp']
        relative = None
        if s['runtime'] and header.get('ownerNode'):
            node = cdp.send('DOM.describeNode', {'backendNodeId': header['ownerNode']})['node']
            attributes = node.get('attributes', [])
            attributes = dict(zip(attributes[::2], attributes[1::2]))
            vite_id = attributes.get('data-vite-dev-id')
            if vite_id:
                original = Path(unquote(vite_id.split('?')[0])).resolve()
                relative = original.relative_to(Path(s['root']).resolve()).as_posix()
        if relative is None:
            url = urlsplit(header.get('sourceURL', ''))
            if url.scheme + '://' + url.netloc != s['origin'] or header.get('isInline'):
                raise ValueError('Estilo sem arquivo de origem')
            relative = (s['webroot'] / unquote(url.path).lstrip('/')).as_posix()
        if any(part in {'dist', 'build', '.next', 'node_modules'} for part in Path(relative).parts) or relative.endswith('.min.css'):
            raise ValueError('Artefato gerado')
        if Path(relative).suffix not in {'.css', '.scss', '.vue'}:
            raise ValueError('Formato não mapeável')
        path = safe_asset(s['root'], relative, source=True)
        raw = path.read_bytes()
        source = raw.decode('utf-8')
        rendered = cdp.send('CSS.getStyleSheetText', {'styleSheetId': style['styleSheetId']})['text']
        span = style['range']
        start = offset(rendered, span['startLine'], span['startColumn'])
        end = offset(rendered, span['endLine'], span['endColumn'])
        body = rendered[start:end]
        if not rendered.startswith(source) or end > len(source):
            # CSS Modules / Vue scoped styles change selectors. Only map an exact,
            # unique declaration block in the positively identified source file.
            if not body.strip():
                raise ValueError('Bloco vazio sem vínculo exato')
            tokens = declaration_tokens(body)
            candidates = [(m.start(1), m.end(1)) for m in re.finditer(r'\{([^{}]*)\}', source, re.S)
                          if declarations_only(m.group(1)) and declaration_tokens(m.group(1)) == tokens]
            if Path(relative).suffix == '.vue':
                regions = [(m.start(1), m.end(1)) for m in re.finditer(r'<style\b[^>]*>(.*?)</style\s*>', source, re.S | re.I)]
                candidates = [(start, end) for start, end in candidates if any(a <= start and end <= b for a, b in regions)]
            if len(candidates) != 1:
                raise ValueError('Transformação sem correspondência única no arquivo original')
            start, end = candidates[0]
        return relative, source, raw, start, end

    def inspect(self, project_id, session_id, x, y):
        s = self.session(project_id, session_id)
        cdp = s['cdp']
        cdp.send('DOM.getDocument')
        node = cdp.send('DOM.getNodeForLocation', {'x': x, 'y': y})
        node_id = node['nodeId']
        matched = cdp.send('CSS.getMatchedStylesForNode', {'nodeId': node_id})
        description = cdp.send('DOM.describeNode', {'nodeId': node_id})['node']
        s['rules'] = {}
        result = []
        groups = [(matched.get('matchedCSSRules', []), False)] + [(item.get('matchedCSSRules', []), True) for item in matched.get('inherited', [])]
        for rules, inherited in groups:
            for match in rules:
                rule = match['rule']
                style = rule['style']
                header = s['headers'].get(style.get('styleSheetId'), {})
                item = {'selector': rule['selectorList']['text'], 'inherited': inherited, 'text': style.get('cssText', ''), 'file': header.get('sourceURL', ''), 'editable': False, 'reason': 'Estilo do navegador, inline ou gerado sem vínculo exato com CSS original.'}
                try:
                    relative, source, raw, start, end = self.source_rule(s, header, style)
                    token = secrets.token_hex(12)
                    s['rules'][token] = {'file': relative, 'source': source, 'sha': hashlib.sha256(raw).hexdigest(), 'start': start, 'end': end}
                    item.update(editable=True, reason='', file=relative, line=source[:start].count('\n') + 1, text=source[start:end], token=token)
                except (ValueError, OSError, KeyError, UnicodeError):
                    pass
                if rule.get('origin') != 'user-agent':
                    result.append(item)
        return {'element': description['localName'], 'rules': result, 'inline': bool(matched.get('inlineStyle', {}).get('cssProperties'))}

    def prepare_save(self, project_id, session_id, token, replacement):
        s = self.session(project_id, session_id)
        rule = s['rules'].get(token)
        if rule is None:
            raise ValueError('Selecione novamente a regra CSS.')
        path = safe_asset(s['root'], rule['file'], source=True)
        if hashlib.sha256(path.read_bytes()).hexdigest() != rule['sha']:
            raise ValueError('O arquivo mudou após a inspeção. Renderize e inspecione novamente para não sobrescrever alterações.')
        # Parse in an unattached stylesheet; never inject or apply preview overrides.
        valid = s['page'].evaluate('''text => { const sheet = new CSSStyleSheet();
            try { sheet.replaceSync('.okestre-validation {' + text + '}');
                return sheet.cssRules.length === 1 && sheet.cssRules[0].selectorText === '.okestre-validation'
                    && !(sheet.cssRules[0].cssRules?.length) && (!text.trim() || sheet.cssRules[0].style.length > 0);
            } catch { return false; } }''', replacement)
        if not valid or not declarations_only(replacement):
            raise ValueError('Informe somente declarações CSS válidas, sem seletores ou regras aninhadas.')
        return rule['file'], rule['source'][:rule['start']] + replacement + rule['source'][rule['end']:], rule['sha']

    def refresh(self, project_id, session_id):
        s = self.session(project_id, session_id)
        s['rules'] = {}
        if s['runtime']:
            # Vite updates existing application styles from the saved source via HMR.
            s['page'].wait_for_timeout(400)
        else:
            position = s['page'].evaluate('({x:scrollX,y:scrollY})')
            s['page'].reload(wait_until='networkidle', timeout=15000)
            s['page'].evaluate('(p)=>scrollTo(p.x,p.y)', position)
        return self.picture(s)

    def interact(self, project_id, session_id, events):
        s = self.session(project_id, session_id)
        page = s['page']
        for event in events:
            kind = event.kind
            if kind == 'move':
                page.mouse.move(event.x, event.y)
            elif kind in {'down', 'up'}:
                page.mouse.move(event.x, event.y)
                getattr(page.mouse, kind)(button=event.button, click_count=event.count)
            elif kind == 'wheel':
                page.mouse.move(event.x, event.y)
                page.mouse.wheel(event.dx, event.dy)
            elif kind == 'text':
                page.keyboard.insert_text(event.text)
            elif kind in {'keydown', 'keyup'}:
                getattr(page.keyboard, 'down' if kind == 'keydown' else 'up')(event.key)
            elif kind == 'back':
                page.go_back(wait_until='domcontentloaded', timeout=10000)
            elif kind == 'forward':
                page.go_forward(wait_until='domcontentloaded', timeout=10000)
            elif kind == 'reload':
                page.reload(wait_until='domcontentloaded', timeout=15000)
            elif kind == 'navigate':
                if not event.text.startswith('/') or event.text.startswith('//'):
                    raise ValueError('Informe um caminho interno, como /contato.')
                page.goto(s['origin'] + event.text, wait_until='domcontentloaded', timeout=15000)
        if events:
            s['rules'] = {}
            page.wait_for_timeout(60)
        return self.picture(s)

    def scroll(self, project_id, session_id, delta):
        s = self.session(project_id, session_id)
        s['rules'] = {}
        s['page'].evaluate('(delta) => window.scrollBy(0, delta)', delta)
        s['page'].wait_for_timeout(150)
        return self.picture(s)


class OpenPreview(BaseModel):
    entry: str = Field(default='index.html', max_length=500)
    width: int = Field(default=1280, ge=320, le=1920)
    mode: Literal['auto', 'html', 'vite'] = 'auto'
    directory: str = Field(default='.', max_length=500)


class InspectPreview(BaseModel):
    session: str
    x: int = Field(ge=0, le=1920)
    y: int = Field(ge=0, le=800)


class SavePreview(BaseModel):
    session: str
    token: str
    declarations: str = Field(max_length=50000)


class ScrollPreview(BaseModel):
    session: str
    delta: int = Field(ge=-800, le=800)


class InputEvent(BaseModel):
    kind: Literal['move', 'down', 'up', 'wheel', 'text', 'keydown', 'keyup', 'back', 'forward', 'reload', 'navigate']
    x: int = Field(default=0, ge=0, le=1920)
    y: int = Field(default=0, ge=0, le=800)
    dx: float = Field(default=0, ge=-4000, le=4000)
    dy: float = Field(default=0, ge=-4000, le=4000)
    button: Literal['left', 'middle', 'right'] = 'left'
    count: int = Field(default=1, ge=1, le=3)
    key: str = Field(default='', max_length=80)
    text: str = Field(default='', max_length=10000)


class InteractPreview(BaseModel):
    session: str
    events: list[InputEvent] = Field(default_factory=list, max_length=100)


def register(app, project_dependency, db_dependency, write_auth):
    from gitide_server import vcs
    from gitide_server.database import ActivityLog, FileSnapshot
    engine = PreviewEngine()
    executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix='frontend-preview')
    async def run(method, *args):
        try:
            return await asyncio.get_running_loop().run_in_executor(executor, method, *args)
        except ValueError as exc:
            raise HTTPException(409, str(exc)) from exc
        except Exception as exc:
            raise HTTPException(422, 'Não foi possível concluir a operação na prévia. Confira a entrada do front-end e o runtime Chromium.') from exc

    @app.post('/api/projects/{project_id}/frontend-preview/open')
    async def open_preview(body: OpenPreview, project=Depends(project_dependency)):
        return await run(engine.open, project.id, project.path, body.entry, body.width, body.mode, body.directory)

    @app.post('/api/projects/{project_id}/frontend-preview/prepare')
    async def prepare_preview(body: OpenPreview, project=Depends(project_dependency), auth=Depends(write_auth)):
        from gitide_server.frontend_runtime import prepare_dependencies
        await run(engine.close, project.id)
        return await run(prepare_dependencies, project.path, body.directory)

    @app.post('/api/projects/{project_id}/frontend-preview/inspect')
    async def inspect_preview(body: InspectPreview, project=Depends(project_dependency)):
        return await run(engine.inspect, project.id, body.session, body.x, body.y)

    @app.post('/api/projects/{project_id}/frontend-preview/save')
    async def save_preview(body: SavePreview, project=Depends(project_dependency), db=Depends(db_dependency), auth=Depends(write_auth)):
        filepath, content, sha = await run(engine.prepare_save, project.id, body.session, body.token, body.declarations)
        path = safe_asset(project.path, filepath, source=True)
        if hashlib.sha256(path.read_bytes()).hexdigest() != sha:
            raise HTTPException(409, 'Arquivo alterado durante a edição. Inspecione novamente.')
        log = ActivityLog(project_id=project.id, action_type='FILE_PATCH', details=f'Inspetor CSS: {filepath}')
        db.add(log)
        db.commit()
        original = path.read_bytes().decode('utf-8')
        # Preserve exact UTF-8/newlines; snapshot both sides for rollback.
        for text in (original, content):
            db.add(FileSnapshot(project_id=project.id, filepath=filepath, content=text,
                                hash=vcs.compute_sha256(text), activity_log_id=log.id))
        path.write_bytes(content.encode('utf-8'))
        db.commit()
        try:
            picture = await run(engine.refresh, project.id, body.session)
            return {**picture, 'saved': filepath}
        except HTTPException:
            return {'saved': filepath, 'warning': 'CSS salvo. Renderize novamente para atualizar a prévia.'}

    @app.post('/api/projects/{project_id}/frontend-preview/scroll')
    async def scroll_preview(body: ScrollPreview, project=Depends(project_dependency)):
        return await run(engine.scroll, project.id, body.session, body.delta)

    @app.post('/api/projects/{project_id}/frontend-preview/interact')
    async def interact_preview(body: InteractPreview, project=Depends(project_dependency)):
        return await run(engine.interact, project.id, body.session, body.events)

    @app.delete('/api/projects/{project_id}/frontend-preview')
    async def close_preview(project=Depends(project_dependency)):
        await run(engine.close, project.id)
        return {'closed': True}

    @app.on_event('shutdown')
    async def shutdown_preview():
        def stop():
            for project_id in list(engine.sessions):
                engine.close(project_id)
            if engine.browser:
                engine.browser.close()
            if engine.playwright:
                engine.playwright.stop()
        await run(stop)
        executor.shutdown(wait=False)
