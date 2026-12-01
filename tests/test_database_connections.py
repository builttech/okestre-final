import asyncio
import json
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch
from urllib.parse import parse_qs, urlsplit

import httpx
from starlette.applications import Starlette
from starlette.testclient import TestClient

from gitide_server.database_cloud import CloudError, VaultStorage, result_data
from gitide_server.database_connections import DatabaseConnections, ConnectionError, SCHEMA_SQL
from gitide_server.database_connection_routes import routes
from gitide_server.mcp_oauth import OAuthStore


class DatabaseConnectionTests(unittest.TestCase):
    def test_official_cloud_output_shapes(self):
        wrapped = 'Untrusted rows: <untrusted-data-id>\n[{"connected":1}]\n</untrusted-data-id>'
        for structured, text in (({'result':wrapped},None), (None,json.dumps({'result':wrapped})), (None,json.dumps(wrapped))):
            result=SimpleNamespace(isError=False,structuredContent=structured,
                                   content=[SimpleNamespace(type='text',text=text)] if text else [])
            self.assertEqual(result_data(result),[{'connected':1}])
        bounded=DatabaseConnections.bounded({'rows':list(range(250))})
        self.assertEqual(len(bounded['rows']),200)
        self.assertTrue(bounded['truncated'])

    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.path = Path(temp.name) / 'vault.db'
        self.service = DatabaseConnections(OAuthStore(self.path, 'testing-secret'))
        self.values = dict(provider='postgresql', name='Development', host='localhost', port=5432,
                           database='example', username='reader', password='secret-value', local_no_tls=True)

    def save(self):
        with patch.object(self.service, '_query', return_value={'rows': [[1]]}):
            return self.service.save_direct(self.values, 1, 7)

    def test_encryption_ownership_project_scope_and_revocation(self):
        saved = self.save()
        self.assertNotIn('secret-value', self.path.read_bytes().decode(errors='ignore'))
        self.assertNotIn('password', saved)
        self.assertNotIn('username', saved)
        self.assertEqual([], self.service.list(2, 7))
        self.assertEqual([], self.service.list(1, 8))
        with self.assertRaises(ConnectionError):
            self.service.get(saved['id'], 2, 7)
        self.service.toggle(saved['id'], 1, 7, False)
        with self.assertRaises(ConnectionError):
            self.service.query(saved['id'], 1, 7, 'SELECT 1', ai=True)
        self.service.remove(saved['id'], 1, 7)
        self.assertEqual([], self.service.list(1, 7))

    def test_invalid_url_tls_and_failed_connection_never_saved(self):
        for extra in ({'url':'sqlite:///file.db'}, {'host':'remote.example', 'local_no_tls':True},
                      {'url':'postgresql://u:p@host/db?options=bad'}, {'port':0}):
            with self.subTest(extra=extra), self.assertRaises(ConnectionError):
                self.service.save_direct(dict(self.values, **extra), 1, 7)
        with patch('gitide_server.database_connections.psycopg2.connect', side_effect=RuntimeError('secret-value')):
            with self.assertRaises(ConnectionError) as caught:
                self.service.save_direct(self.values, 1, 7)
        self.assertNotIn('secret-value', str(caught.exception))
        self.assertEqual([], self.service.list(1,7))

    def test_read_only_sql_guard_before_driver(self):
        for provider in ('postgresql','mysql'):
            for sql in ('DELETE FROM users', 'SELECT 1; SELECT 2', 'SELECT dangerous()',
                        'SELECT * FROM users FOR UPDATE', "SELECT * INTO backup FROM users",
                        "SELECT load_file('/etc/passwd')", "SELECT 1 INTO OUTFILE '/tmp/a'"):
                with self.subTest(provider=provider, sql=sql), patch('gitide_server.database_connections.psycopg2.connect') as pg, patch('gitide_server.database_connections.pymysql.connect') as mysql:
                    with self.assertRaises(ConnectionError):
                        self.service._query(dict(self.values, provider=provider, mode='direct'), sql)
                    pg.assert_not_called(); mysql.assert_not_called()

    def test_postgres_read_only_transaction_timeout_and_result_limit(self):
        connection = MagicMock()
        cursor = connection.cursor.return_value.__enter__.return_value
        cursor.description = [('id',)]
        cursor.fetchmany.return_value = [(i,) for i in range(201)]
        with patch('gitide_server.database_connections.psycopg2.connect', return_value=connection) as connect:
            result = self.service._query(dict(self.values, mode='direct', local_no_tls=False), SCHEMA_SQL)
        self.assertEqual(connect.call_args.kwargs['sslmode'], 'verify-full')
        connection.set_session.assert_called_once_with(readonly=True, autocommit=False)
        self.assertIn("SET LOCAL statement_timeout = '15s'", [c.args[0] for c in cursor.execute.call_args_list])
        self.assertEqual(len(result['rows']),200); self.assertTrue(result['truncated'])
        connection.rollback.assert_called_once(); connection.close.assert_called_once()

    def test_mysql_transaction_and_backtick_query(self):
        connection = MagicMock()
        cursor = connection.cursor.return_value.__enter__.return_value
        cursor.description = [('id',)]; cursor.fetchmany.return_value = [(1,)]
        with patch('gitide_server.database_connections.pymysql.connect', return_value=connection):
            result = self.service._query(dict(self.values, provider='mysql', mode='direct'), 'SELECT `id` FROM `users` LIMIT 1')
        self.assertEqual(result['rows'], [[1]])
        self.assertIn('START TRANSACTION READ ONLY', [c.args[0] for c in cursor.execute.call_args_list])
        connection.rollback.assert_called_once()

    def test_native_tools_bind_owner_project_and_recheck_ai_permission(self):
        saved = self.save()
        tools = self.service.agent_tools(1)
        project = SimpleNamespace(id=7)
        self.assertEqual(tools['list_database_connections'](None, project, {})['connections'][0]['id'], saved['id'])
        with patch.object(self.service, '_query', return_value={'rows': [[1]]}):
            self.assertEqual(tools['query_database'](None, project, {'connection_id':saved['id'],'query':'SELECT 1'})['rows'], [[1]])
        self.service.toggle(saved['id'],1,7,False)
        with self.assertRaises(ConnectionError):
            tools['database_schema'](None,project,{'connection_id':saved['id']})

    def test_cloud_query_uses_saved_project_and_limits_remote_rows(self):
        config=dict(mode='oauth',provider='supabase',remote_project='authorized-project',account_id='account')
        with patch.object(self.service.cloud,'call',new_callable=AsyncMock,return_value=[{'id':1}]) as call:
            result=self.service._query(config,'SELECT id FROM customers; -- end')
        self.assertEqual(result['rows'],[{'id':1}])
        args=call.call_args.args
        self.assertEqual(args[:2],('account','execute_sql'))
        self.assertEqual(args[2]['project_id'],'authorized-project')
        self.assertTrue(args[2]['query'].endswith('AS okestre_read LIMIT 201'))
        self.assertNotIn(';',args[2]['query'])

    def test_routes_require_session_csrf_project_and_never_return_secrets(self):
        oauth = SimpleNamespace(current_user=lambda r: SimpleNamespace(id=1,role='root') if r.headers.get('x-login') else None,
                                management_csrf=lambda r,u:'csrf',list_projects=lambda:[{'id':7}])
        with TestClient(Starlette(routes=routes(oauth,self.service)),base_url='http://localhost') as client:
            base='/api/projects/7/database-connections'
            self.assertEqual(client.get(base).status_code,401)
            self.assertEqual(client.post(base,headers={'x-login':'yes'},json=self.values).status_code,403)
            with patch.object(self.service,'_query',return_value={'rows':[[1]]}):
                response=client.post(base,headers={'x-login':'yes','x-csrf-token':'csrf'},json=self.values)
            self.assertEqual(response.status_code,200,response.text)
            self.assertNotIn('secret-value',response.text)
            self.assertEqual(client.get('/api/projects/8/database-connections',headers={'x-login':'yes'}).status_code,404)

    def test_cloud_callback_state_and_remote_project_binding(self):
        async def scenario():
            async def fake_call(key, tool, args, redirect=None, callback=None):
                await redirect('https://provider.example/authorize?state=expected-state')
                code,state=await callback()
                self.assertEqual((code,state),('code123','expected-state'))
                return [{'id':'remote-a','name':'Authorized project'}]
            with patch.object(self.service.cloud,'call',side_effect=fake_call):
                started=await self.service.cloud.start('supabase',1,7)
                key=started['id']
                await asyncio.sleep(.01)
                uri=self.service.read('accounts',key)['redirect_uri']
                async with httpx.AsyncClient() as client:
                    await client.get(uri,params={'state':'wrong','code':'wrong'})
                    self.assertEqual(self.service.cloud.status(key,1,7)['status'],'authorize')
                    await client.get(uri,params={'state':'expected-state','code':'code123'})
                await self.service.cloud.pending[key]['task']
                self.assertEqual(self.service.cloud.status(key,1,7)['status'],'ready')
                with self.assertRaises(CloudError):
                    self.service.cloud.status(key,2,7)
                with self.assertRaises(ConnectionError):
                    self.service.save_cloud({'authorization_id':key,'remote_project':'other-project'},1,7)
                with patch.object(self.service,'_query',return_value={'rows':[[1]]}):
                    saved=self.service.save_cloud({'authorization_id':key,'remote_project':'remote-a'},1,7)
                self.assertEqual(saved['remote_project'],'remote-a')
                self.assertNotIn('account_id',saved)
        asyncio.run(scenario())


if __name__ == '__main__':
    unittest.main()
