import json
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright, expect
from starlette.applications import Starlette
from starlette.testclient import TestClient
from gitide_server.database_connections import DatabaseConnections
from gitide_server.database_connection_routes import routes
from gitide_server.mcp_oauth import OAuthStore


class DatabaseBrowserTests(unittest.TestCase):
    def test_connect_query_toggle_remove_project_switch_and_responsive(self):
        root=Path(__file__).resolve().parents[1]
        with tempfile.TemporaryDirectory() as temp:
            service=DatabaseConnections(OAuthStore(Path(temp)/'vault.db','test'))
            oauth=SimpleNamespace(current_user=lambda r:SimpleNamespace(id=1,role='root'),
                                  management_csrf=lambda r,u:'csrf',list_projects=lambda:[{'id':7},{'id':8}])
            with TestClient(Starlette(routes=routes(oauth,service)),base_url='http://localhost') as client, sync_playwright() as pw:
                browser=pw.chromium.launch(channel='msedge',headless=True)
                page=browser.new_page(viewport={'width':1280,'height':960})
                errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
                def handle(route):
                    req=route.request;path=urlsplit(req.url).path
                    if path=='/test':
                        route.fulfill(content_type='text/html',body='''<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/static/style.css"><link rel="stylesheet" href="/static/database-connections.css"><script defer src="/static/database-connections.js"></script></head><body style="display:block;overflow:auto;padding:24px"><div id="db-connections-hub"></div></body></html>''')
                    elif path.startswith('/static/'):
                        file=root/'gitide_server/static'/Path(path).name
                        if file.exists(): route.fulfill(content_type='text/css' if file.suffix=='.css' else 'text/javascript',body=file.read_text(encoding='utf-8'))
                        else: route.fulfill(status=404)
                    else:
                        res=client.request(req.method,path,headers=req.headers,content=req.post_data)
                        route.fulfill(status=res.status_code,headers=dict(res.headers),body=res.content)
                page.route('http://localhost/**',handle)
                page.goto('http://localhost/test')
                page.evaluate("window.dispatchEvent(new CustomEvent('gitide:active-project-changed',{detail:{projectId:7,project:{name:'Projeto de teste'}}}))")
                expect(page.locator('[data-items]')).to_contain_text('Nenhum banco conectado')
                with patch.object(service,'_query',return_value={'columns':['connected'],'rows':[[1]],'truncated':False}):
                    page.locator('[data-provider=postgresql]').click()
                    page.locator('[name=name]').fill('Banco de desenvolvimento')
                    page.locator('[name=url]').fill('postgresql://reader:secret-value@localhost/example')
                    page.get_by_role('button',name='Testar e conectar').click()
                    expect(page.locator('[data-items]')).to_contain_text('Banco de desenvolvimento')
                    expect(page.locator('[data-items]')).to_contain_text('IA habilitada')
                    page.get_by_role('button',name='Executar consulta').click()
                    expect(page.locator('[data-results] td')).to_have_text('1')
                    page.get_by_role('button',name='Desabilitar IA').click()
                    expect(page.locator('[data-items]')).to_contain_text('IA desabilitada')
                    page.screenshot(path=str(root/'outputs/database-connections-desktop.png'),full_page=True)
                    page.set_viewport_size({'width':390,'height':844})
                    self.assertTrue(page.evaluate('document.documentElement.scrollWidth <= innerWidth'))
                    page.screenshot(path=str(root/'outputs/database-connections-mobile.png'),full_page=True)
                    page.evaluate("window.dispatchEvent(new CustomEvent('gitide:active-project-changed',{detail:{projectId:8,project:{name:'Outro projeto'}}}))")
                    expect(page.locator('[data-items]')).to_contain_text('Nenhum banco conectado')
                    expect(page.locator('[data-results]')).to_be_empty()
                    page.evaluate("window.dispatchEvent(new CustomEvent('gitide:active-project-changed',{detail:{projectId:7,project:{name:'Projeto de teste'}}}))")
                    expect(page.locator('[data-items]')).to_contain_text('Banco de desenvolvimento')
                    page.get_by_role('button',name='Desconectar',exact=True).click()
                    expect(page.locator('[data-items]')).to_contain_text('Nenhum banco conectado')
                self.assertEqual(errors,[])
                self.assertNotIn('secret-value',page.content())
                browser.close()
