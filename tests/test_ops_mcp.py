import asyncio
import json
from contextlib import asynccontextmanager
from types import SimpleNamespace
from cryptography.fernet import Fernet
from fastapi import HTTPException
import pytest
from gitide_server.ops_mcp import ShardConnection, ConnectionRequest, ENDPOINT

@pytest.fixture
def connection(tmp_path):
    cipher=Fernet(Fernet.generate_key())
    return ShardConnection(tmp_path, lambda value:'fernet:'+cipher.encrypt(value.encode()).decode(),
                           lambda value:cipher.decrypt(value[7:].encode()).decode())

@pytest.fixture
def project(tmp_path):
    return SimpleNamespace(id=1,path=str(tmp_path/'project'))

def test_encrypted_preserved_removed_and_project_isolated(connection,project):
    secret='shard-private-test-key'
    result=connection.save(project,ConnectionRequest(api_key=secret))
    assert result['has_key'] and secret not in json.dumps(result)
    assert secret not in connection.path(project).read_text()
    connection.save(project,ConnectionRequest())
    assert connection.decrypt(connection.read(project)['key'])==secret
    assert not connection.public(SimpleNamespace(id=2,path=project.path))['has_key']
    connection.save(project,ConnectionRequest(remove_key=True))
    assert not connection.public(project)['has_key']

def test_encryption_failure_does_not_replace_existing_key(connection,project):
    connection.save(project,ConnectionRequest(api_key='old'))
    before=connection.path(project).read_bytes()
    connection.encrypt=lambda value:'plaintext'
    with pytest.raises(HTTPException):connection.save(project,ConnectionRequest(api_key='new'))
    assert connection.path(project).read_bytes()==before

def test_discovery_initializes_and_paginates_without_calling_tools(connection,project,monkeypatch):
    connection.save(project,ConnectionRequest(api_key='secret'))
    calls=[]
    @asynccontextmanager
    async def transport(url,http_client):
        assert url==ENDPOINT and not http_client.follow_redirects
        assert http_client.headers['Authorization']=='Bearer secret'
        yield (None,None,None)
    class Session:
        def __init__(self,*args):pass
        async def __aenter__(self):return self
        async def __aexit__(self,*args):pass
        async def initialize(self):calls.append('initialize')
        async def list_tools(self,cursor=None):
            calls.append(cursor)
            return SimpleNamespace(tools=[SimpleNamespace(name='list_apps',description='Apps',inputSchema={'type':'object'})],nextCursor='next' if cursor is None else None)
    monkeypatch.setattr('gitide_server.ops_mcp.streamable_http_client',transport)
    monkeypatch.setattr('gitide_server.ops_mcp.ClientSession',Session)
    result=asyncio.run(connection.test(project))
    assert result['count']==2 and calls==['initialize',None,'next']

def test_remote_exception_does_not_expose_secret(connection,project,monkeypatch):
    connection.save(project,ConnectionRequest(api_key='private-secret'))
    @asynccontextmanager
    async def transport(*args,**kwargs):
        raise RuntimeError('private-secret')
        yield
    monkeypatch.setattr('gitide_server.ops_mcp.streamable_http_client',transport)
    with pytest.raises(HTTPException) as error:asyncio.run(connection.test(project))
    assert 'private-secret' not in error.value.detail

def test_missing_key_does_not_connect(connection,project):
    with pytest.raises(HTTPException) as error:asyncio.run(connection.test(project))
    assert error.value.status_code==400

def test_mcp_execution_checks_mode_authorization_schema_and_redacts(connection,project,monkeypatch):
    connection.save(project,ConnectionRequest(api_key='private-key',connection_type='mcp'))
    with pytest.raises(HTTPException) as error:asyncio.run(connection.call(project,'list_apps',{}))
    assert error.value.status_code==403
    connection.save(project,ConnectionRequest(allow_ai=True))
    calls=[]
    @asynccontextmanager
    async def transport(*args,**kwargs):yield (None,None,None)
    class Session:
        def __init__(self,*args):pass
        async def __aenter__(self):return self
        async def __aexit__(self,*args):pass
        async def initialize(self):pass
        async def list_tools(self,cursor=None):
            return SimpleNamespace(tools=[SimpleNamespace(name='list_apps',description='',inputSchema={'type':'object','properties':{'project_id':{'type':'string'}},'required':['project_id'],'additionalProperties':False})],nextCursor=None)
        async def call_tool(self,name,args):
            calls.append((name,args))
            return SimpleNamespace(isError=False,model_dump_json=lambda:'{"content":"private-key"}')
    monkeypatch.setattr('gitide_server.ops_mcp.streamable_http_client',transport)
    monkeypatch.setattr('gitide_server.ops_mcp.ClientSession',Session)
    for name,args in [('unknown',{}),('list_apps',{})]:
        with pytest.raises(HTTPException):asyncio.run(connection.call(project,name,args))
    assert not calls
    result=asyncio.run(connection.call(project,'list_apps',{'project_id':'example'}))
    assert result['content']=='[redacted]' and len(calls)==1
    connection.save(project,ConnectionRequest(connection_type='ssh'))
    with pytest.raises(HTTPException):asyncio.run(connection.call(project,'list_apps',{'project_id':'example'}))
    assert len(calls)==1


def test_native_ai_dispatch_and_codex_contracts(tmp_path):
    import subprocess,sys,os
    script='''
import asyncio,json
from types import SimpleNamespace
from gitide_server import main
from gitide_server.ops_mcp import ConnectionRequest
from gitide_server.ai.tools import build_tools
p=SimpleNamespace(id=1,path=PROFILE,name='Fixture',git_remote='')
m=main.ops_mcp_connection
m.save(p,ConnectionRequest(api_key='test',connection_type='mcp'))
config=main._native_agent_hosting_config(p,{'enabled_tools':['read_file','ops_infra_test_ssh']})
assert 'ops_infra_test_ssh' not in config['enabled_tools']
assert 'ops_infra_test_mcp' in config['enabled_tools']
assert 'ops_infra_mcp_call' not in config['enabled_tools']
assert 'Shard Cloud via MCP' in main._native_agent_ops_context(p)
async def discovery(project):return {'connected':True,'count':1,'tools':[{'name':'list_apps','inputSchema':{'type':'object'}}]}
m.test=discovery
result=json.loads(main._native_agent_ops_tool('ops_infra_test_mcp')(None,p,{}))
assert result['connected'] and result['connection_type']=='mcp'
assert json.loads(main._native_agent_ops_tool('ops_infra_test_ssh')(None,p,{}))['status']=='error'
m.save(p,ConnectionRequest(allow_ai=True))
config=main._native_agent_hosting_config(p,config)
assert 'ops_infra_mcp_call' in config['enabled_tools']
async def dispatch(name,args):return await asyncio.to_thread(main._native_agent_ops_tool(name),None,p,args)
tools=build_tools(config['enabled_tools'],dispatch)
test=next(t for t in tools if t.name=='ops_infra_test_mcp')
assert json.loads(asyncio.run(test.on_invoke_tool(None,'{}')))['connected']
m.save(p,ConnectionRequest(connection_type='ssh'))
assert main._native_agent_hosting_config(p,{'enabled_tools':['ops_infra_test_ssh']})['enabled_tools']==['ops_infra_test_ssh']
m.save(p,ConnectionRequest(connection_type='mcp',allow_ai=True))
main.get_current_user_from_request=lambda request:SimpleNamespace(id=1,role='root')
captured={}
async def fake_loop(db,project,config,prompt,**kwargs):
    captured.update(config=config,kwargs=kwargs)
    yield 'data: {}\\n\\n'
main.agent.run_agent_loop=fake_loop
request=main.page_assistant.PageRequest(page='tab-ops-infra',prompt='teste a hospedagem')
response=main.run_page_assistant(1,request,None,p,None)
async def consume():
    async for chunk in response.body_iterator:pass
asyncio.run(consume())
assert 'ops_infra_mcp_call' in captured['config']['enabled_tools']
assert 'ops_infra_test_ssh' not in captured['config']['enabled_tools']
assert 'Shard Cloud via MCP' in captured['kwargs']['system_context']

'''
    env=dict(os.environ,GITIDE_DATA_DIR=str(tmp_path/'profile'),GITIDE_ROOT_PASSWORD='test-only')
    result=subprocess.run([sys.executable,'-c','PROFILE='+repr(str(tmp_path))+'\n'+script],env=env,capture_output=True,text=True,timeout=45)
    assert result.returncode==0,result.stderr


def test_cache_cooldown_and_key_rotation(connection, project, monkeypatch):
    import httpx
    connection.request_interval = 0
    connection.save(project, ConnectionRequest(api_key='secret', connection_type='mcp', allow_ai=True))
    calls = []
    fail = [False]
    @asynccontextmanager
    async def transport(url, http_client):
        calls.append('connect')
        if fail[0]:
            response = httpx.Response(429, headers={'Retry-After': '120'}, request=httpx.Request('POST', url))
            await http_client.event_hooks['response'][0](response)
            raise ExceptionGroup('wrapped', [httpx.HTTPStatusError('private', request=response.request, response=response)])
        yield None, None, None
    class Session:
        def __init__(self, *args): pass
        async def __aenter__(self): return self
        async def __aexit__(self, *args): pass
        async def initialize(self): pass
        async def list_tools(self, cursor=None):
            calls.append('catalog')
            return SimpleNamespace(tools=[SimpleNamespace(name='list_apps', description='', inputSchema={'type':'object'})], nextCursor=None)
        async def call_tool(self, *args):
            calls.append('call')
            return SimpleNamespace(isError=False, model_dump_json=lambda:'{"content":[],"isError":false}')
    monkeypatch.setattr('gitide_server.ops_mcp.streamable_http_client', transport)
    monkeypatch.setattr('gitide_server.ops_mcp.ClientSession', Session)
    assert not asyncio.run(connection.test(project))['cached']
    assert asyncio.run(connection.test(project))['cached']
    assert asyncio.run(connection.call(project, 'list_apps', {}))['content'] == []
    assert calls.count('catalog') == 1 and calls.count('connect') == 2
    fail[0] = True
    with pytest.raises(HTTPException) as error:
        asyncio.run(connection.call(project, 'list_apps', {}))
    assert error.value.status_code == 429 and int(error.value.headers['Retry-After']) >= 119
    count = len(calls)
    with pytest.raises(HTTPException) as error:
        asyncio.run(connection.call(project, 'list_apps', {}))
    assert error.value.detail == 'ops_infra_rate_limited' and len(calls) == count
    fail[0] = False
    connection.save(project, ConnectionRequest(api_key='new-secret'))
    assert not asyncio.run(connection.test(project))['cached']
    assert calls.count('catalog') == 2


def test_http_spacing_and_serial_requests(connection, project, monkeypatch):
    import httpx
    import time
    connection.request_interval = .02
    connection.save(project, ConnectionRequest(api_key='secret', connection_type='mcp', allow_ai=True))
    starts = []
    active = [0]
    @asynccontextmanager
    async def transport(url, http_client):
        active[0] += 1
        assert active[0] == 1
        try:
            for _ in range(2):
                await http_client.event_hooks['request'][0](httpx.Request('POST', url))
                starts.append(time.monotonic())
            yield None, None, None
        finally:
            active[0] -= 1
    class Session:
        def __init__(self, *args): pass
        async def __aenter__(self): return self
        async def __aexit__(self, *args): pass
        async def initialize(self): pass
        async def list_tools(self, cursor=None):
            return SimpleNamespace(tools=[SimpleNamespace(name='list_apps', description='', inputSchema={'type':'object'})], nextCursor=None)
        async def call_tool(self, *args):
            return SimpleNamespace(isError=False, model_dump_json=lambda:'{"content":[]}')
    monkeypatch.setattr('gitide_server.ops_mcp.streamable_http_client', transport)
    monkeypatch.setattr('gitide_server.ops_mcp.ClientSession', Session)
    async def run():
        await asyncio.gather(*(connection.call(project, 'list_apps', {}) for _ in range(3)))
    asyncio.run(run())
    assert len(starts) == 6
    assert all(b-a >= .015 for a,b in zip(starts, starts[1:]))
