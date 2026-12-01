from pathlib import Path

import pytest

from gitide_server.frontend_preview import PreviewEngine, safe_asset, offset, declarations_only


@pytest.fixture
def engine():
    engine = PreviewEngine()
    yield engine
    for key in list(engine.sessions):
        engine.close(key)
    if engine.browser:
        engine.browser.close()
    if engine.playwright:
        engine.playwright.stop()


def fixture_site(root):
    (root / 'index.html').write_text('<link rel="stylesheet" href="style.css"><div class="card">Hello</div><div class="card">Shared</div>', encoding='utf-8')
    source = '/* original 😀 */\r\n.card { color: red; padding: 20px; }\r\n@media (min-width: 800px) { .card { background: white; } }\r\n'
    (root / 'style.css').write_bytes(source.encode('utf-8'))
    return source


def test_inspect_exact_rule_and_conflict(engine, tmp_path):
    source = fixture_site(tmp_path)
    rendered = engine.open(1, str(tmp_path), 'index.html', 1280)
    assert rendered['image'] and not rendered['blocked']
    inspected = engine.inspect(1, rendered['session'], 40, 30)
    rules = [r for r in inspected['rules'] if r['editable']]
    assert len(rules) == 2
    rule = next(r for r in rules if 'color:' in r['text'])
    assert rule['file'] == 'style.css' and rule['line'] == 2
    path, updated, sha = engine.prepare_save(1, rendered['session'], rule['token'], ' color: blue; padding: 20px; ')
    assert updated == source.replace('color: red;', 'color: blue;')
    (tmp_path / path).write_bytes(updated.encode('utf-8'))
    with pytest.raises(ValueError, match='arquivo mudou'):
        engine.prepare_save(1, rendered['session'], rule['token'], 'color: green;')
    engine.refresh(1, rendered['session'])
    page = engine.sessions[1]['page']
    assert page.locator('.card').evaluate_all('(nodes) => nodes.every(n => getComputedStyle(n).color === "rgb(0, 0, 255)")')
    assert page.locator('[style]').count() == 0
    assert page.locator('style').count() == 0
    assert len(list(tmp_path.iterdir())) == 2


def test_boundary_and_utf16(tmp_path):
    fixture_site(tmp_path)
    with pytest.raises(ValueError):
        safe_asset(tmp_path, '../outside.css')
    (tmp_path / '.env.json').write_text('{}')
    with pytest.raises(ValueError):
        safe_asset(tmp_path, '.env.json')
    (tmp_path / '.gitideignore').write_text('style.css')
    with pytest.raises(ValueError):
        safe_asset(tmp_path, 'style.css')
    assert offset('😀x\r\nabc', 0, 2) == 1
    assert offset('😀x\r\nabc', 1, 2) == 6
    assert not declarations_only('color:blue;}/*')
    assert not declarations_only('color:blue;/*')
    assert declarations_only('content: "}"; /* } */ color:blue;')


def test_generated_css_is_readonly_and_network_blocked(engine, tmp_path):
    build = tmp_path / 'dist'
    build.mkdir()
    fixture_site(build)
    (build / 'index.html').write_text('<link rel="stylesheet" href="/style.css"><script>fetch("https://example.invalid/api")</script><div class="card" style="margin:0">Build</div>')
    rendered = engine.open(2, str(tmp_path), 'dist/index.html', 1280)
    inspected = engine.inspect(2, rendered['session'], 40, 30)
    assert inspected['rules'] and not any(r['editable'] for r in inspected['rules'])
    assert inspected['inline']
    assert '/api' in rendered['blocked']


def test_reject_injected_rules_and_stale_session(engine, tmp_path):
    fixture_site(tmp_path)
    rendered = engine.open(3, str(tmp_path), 'index.html', 390)
    rule = next(r for r in engine.inspect(3, rendered['session'], 40, 30)['rules'] if r['editable'])
    with pytest.raises(ValueError, match='declarações'):
        engine.prepare_save(3, rendered['session'], rule['token'], 'color:red;} body {display:none')
    engine.close(3)
    with pytest.raises(ValueError, match='expirada'):
        engine.inspect(3, rendered['session'], 10, 10)


def test_panel_to_api_save_and_snapshots(tmp_path):
    import re
    from types import SimpleNamespace
    from fastapi import FastAPI, Header, HTTPException
    from fastapi.testclient import TestClient
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker
    from playwright.sync_api import sync_playwright, expect
    from gitide_server.database import Base, FileSnapshot
    from gitide_server.frontend_preview import register

    source = fixture_site(tmp_path)
    db_engine = create_engine('sqlite:///' + (tmp_path / 'test.db').as_posix(), connect_args={'check_same_thread': False})
    Base.metadata.create_all(db_engine)
    Session = sessionmaker(bind=db_engine)
    def db_dependency():
        with Session() as db:
            yield db
    def authorize(authorization: str = Header(default='')):
        if authorization != 'Bearer test':
            raise HTTPException(401)
    app = FastAPI()
    register(app, lambda: SimpleNamespace(id=1, path=str(tmp_path)), db_dependency, authorize)
    static = Path(__file__).parents[1] / 'gitide_server' / 'static'
    html = (static / 'index.html').read_text(encoding='utf-8')
    panel = re.search(r'(<div id="tab-frontend-preview".*?)(?=\s*<!-- TAB: FILES -->)', html, re.S).group(1)
    with TestClient(app) as client, sync_playwright() as pw:
        assert client.post('/api/projects/1/frontend-preview/save', json={'session':'none','token':'none','declarations':'color:red'}).status_code == 401
        browser = pw.chromium.launch(channel='msedge', headless=True)
        page = browser.new_page(viewport={'width':1600,'height':1100})
        def forward(route):
            response = client.request(route.request.method, urlsplit_path(route.request.url), content=route.request.post_data, headers={'Content-Type':'application/json','Authorization':'Bearer test'})
            route.fulfill(status=response.status_code, body=response.content, content_type='application/json')
        page.route('http://panel.test/api/**', forward)
        page.route('http://panel.test/', lambda route: route.fulfill(body=panel + '<script>window.state={activeProjectId:1};window.getHeaders=()=>({Authorization:"Bearer test"});</script>', content_type='text/html; charset=utf-8'))
        page.goto('http://panel.test/')
        page.add_style_tag(path=str(static / 'frontend-preview.css'))
        page.add_script_tag(path=str(static / 'frontend-preview.js'))
        page.get_by_role('button', name='Renderizar', exact=True).click()
        expect(page.locator('#fp-image')).to_be_visible(timeout=20000)
        box = page.locator('#fp-image').bounding_box()
        page.mouse.click(box['x'] + 40 * box['width'] / 1280, box['y'] + 30 * box['height'] / 800)
        expect(page.locator('.fp-rule')).to_have_count(2)
        page.locator('.fp-rule').filter(has_text='style.css:2').click()
        page.locator('#fp-css').fill(' color: blue; padding: 20px; ')
        page.get_by_role('button', name='Salvar no arquivo original').click()
        expect(page.locator('#fp-status')).to_contain_text('Salvo em style.css', timeout=20000)
        page.get_by_role('button', name='Descer na página').click()
        expect(page.locator('#fp-status')).to_contain_text('Clique no elemento para inspecionar')
        assert (tmp_path / 'style.css').read_bytes().decode('utf-8') == source.replace('color: red;', 'color: blue;')
        with Session() as db:
            snapshots = db.query(FileSnapshot).order_by(FileSnapshot.id).all()
            assert [s.content for s in snapshots] == [source, source.replace('color: red;', 'color: blue;')]
        page.screenshot(path=str(tmp_path / 'panel.png'))
        browser.close()
    db_engine.dispose()


def urlsplit_path(url):
    from urllib.parse import urlsplit
    return urlsplit(url).path

