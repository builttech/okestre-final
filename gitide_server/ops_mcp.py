"""Shard Cloud MCP discovery. Credentials stay in the local encrypted profile."""
import asyncio
import hashlib
import json
import os
import tempfile
import threading
import time
import copy
import math
from email.utils import parsedate_to_datetime
from typing import Literal
import jsonschema
from pathlib import Path

import httpx
from mcp import ClientSession
from mcp.client.streamable_http import streamable_http_client
from fastapi import HTTPException, Depends
from pydantic import BaseModel, SecretStr

ENDPOINT = 'https://shardcloud.app/api/mcp'


class ConnectionRequest(BaseModel):
    api_key: SecretStr = SecretStr('')
    remove_key: bool = False
    connection_type: Literal['ssh', 'mcp'] | None = None
    allow_ai: bool | None = None


class ShardConnection:
    def __init__(self, home, encrypt, decrypt):
        self.home = Path(home) / 'ops-mcp'
        self.encrypt, self.decrypt = encrypt, decrypt
        self.lock = threading.RLock()
        self.catalog_ttl = 300
        self.request_interval = 0.5
        self._catalogs = {}
        self._limits = {}


    def path(self, project):
        identity = str(project.id) + ':' + os.path.normcase(os.path.abspath(project.path))
        return self.home / (hashlib.sha256(identity.encode()).hexdigest() + '.json')

    def read(self, project):
        path = self.path(project)
        return json.loads(path.read_text(encoding='utf-8')) if path.exists() else {}

    def public(self, project):
        data = self.read(project)
        return {'provider': 'shardcloud', 'endpoint': ENDPOINT, 'has_key': bool(data.get('key')),
                'connection_type': data.get('connection_type', 'mcp' if data.get('key') else 'ssh'),
                'allow_ai': bool(data.get('allow_ai', False))}

    def save(self, project, request):
        with self.lock:
            return self._save(project, request)

    def _save(self, project, request):
        value = request.api_key.get_secret_value().strip()
        if len(value) > 4096 or any(c in value for c in '\r\n'):
            raise HTTPException(400, 'Chave inválida.')
        data = self.read(project)
        if request.connection_type is not None:
            data['connection_type'] = request.connection_type
        if request.allow_ai is not None:
            data['allow_ai'] = request.allow_ai
        if request.remove_key:
            data['allow_ai'] = False
            data.pop('key', None)
        elif value:
            encrypted = self.encrypt(value)
            if not encrypted.startswith('fernet:'):
                raise HTTPException(500, 'Não foi possível criptografar a chave.')
            data['key'] = encrypted
        self.home.mkdir(parents=True, exist_ok=True)
        descriptor, temporary = tempfile.mkstemp(dir=self.home)
        try:
            with os.fdopen(descriptor, 'w', encoding='utf-8') as stream:
                json.dump(data, stream)
            os.replace(temporary, self.path(project))
        finally:
            if os.path.exists(temporary):
                os.unlink(temporary)
        project_key = str(self.path(project))
        for entry in list(self._catalogs):
            if entry[0] == project_key:
                self._catalogs.pop(entry, None)
        return self.public(project)

    async def test(self, project):
        return await self.request(project)

    async def call(self, project, tool, arguments):
        return await self.request(project, tool, arguments)

    async def request(self, project, tool_name=None, arguments=None):
        # Thread locks also work across the relay's separate asyncio.run event loops.
        encrypted = self.read(project).get('key')
        if not encrypted:
            raise HTTPException(400, 'Cadastre a chave de API da Shard Cloud.')
        key = self.decrypt(encrypted)
        identity = hashlib.sha256((key or '').encode()).hexdigest()
        with self.lock:
            state = self._limits.setdefault(identity, {'gate': threading.Lock(), 'until': 0, 'next': 0})
        started = time.monotonic()
        while not state['gate'].acquire(blocking=False):
            if time.monotonic() - started > 15:
                raise HTTPException(503, 'ops_infra_busy')
            await asyncio.sleep(.05)
        try:
            if state['until'] > time.monotonic():
                raise HTTPException(429, 'ops_infra_rate_limited', headers={'Retry-After': str(math.ceil(state['until'] - time.monotonic()))})
            return await self._request(project, tool_name, arguments, state)
        finally:
            state['gate'].release()

    async def _request(self, project, tool_name=None, arguments=None, state=None):
        settings = self.public(project)
        if tool_name and (settings['connection_type'] != 'mcp' or not settings['allow_ai']):
            raise HTTPException(403, 'Execução MCP pela IA não autorizada neste projeto.')
        encrypted = self.read(project).get('key')
        if not encrypted:
            raise HTTPException(400, 'Cadastre a chave de API da Shard Cloud.')
        key = self.decrypt(encrypted)
        if not key:
            raise HTTPException(400, 'Não foi possível ler a chave salva. Cadastre-a novamente.')
        cache_key = (str(self.path(project)), encrypted)
        cached = self._catalogs.get(cache_key)
        tools = copy.deepcopy(cached[1]) if cached and cached[0] > time.monotonic() else None
        if tools is not None and not tool_name:
            return {'connected': True, 'cached': True, 'tools': tools, 'count': len(tools)}

        async def before_request(request):
            if state['until'] > time.monotonic():
                raise HTTPException(429, 'ops_infra_rate_limited')
            await asyncio.sleep(max(0, state['next'] - time.monotonic()))
            state['next'] = time.monotonic() + self.request_interval

        async def after_response(response):
            if response.status_code == 429:
                value = response.headers.get('Retry-After', '')
                try:
                    delay = float(value)
                except ValueError:
                    try:
                        delay = parsedate_to_datetime(value).timestamp() - time.time()
                    except (ValueError, TypeError, OverflowError):
                        delay = 60
                if not math.isfinite(delay):
                    delay = 60
                state['until'] = max(state['until'], time.monotonic() + max(1, delay))

        def validate():
            definition = next((item for item in tools if item['name'] == tool_name), None)
            if not definition:
                raise HTTPException(400, 'ops_infra_unknown_tool')
            try:
                jsonschema.validate(arguments, definition['inputSchema'])
            except (jsonschema.ValidationError, jsonschema.SchemaError):
                raise HTTPException(400, 'invalid_arguments') from None
            current = self.public(project)
            if current['connection_type'] != 'mcp' or not current['allow_ai'] or self.read(project).get('key') != encrypted:
                raise HTTPException(403, 'ops_infra_denied')

        if tools is not None and tool_name:
            validate()
        try:
            async with asyncio.timeout(30):
                async with httpx.AsyncClient(headers={'Authorization': 'Bearer ' + key}, timeout=20,
                        follow_redirects=False, event_hooks={'request': [before_request], 'response': [after_response]}) as client:
                    async with streamable_http_client(ENDPOINT, http_client=client) as streams:
                        async with ClientSession(streams[0], streams[1]) as session:
                            await session.initialize()
                            if tools is None:
                                tools, cursor, seen = [], None, set()
                                for _ in range(20):
                                    page = await session.list_tools(cursor=cursor)
                                    for tool in page.tools:
                                        tools.append({'name': tool.name.replace(key, '[redacted]')[:200], 'description': (tool.description or '').replace(key, '[redacted]')[:1000], 'inputSchema': tool.inputSchema})
                                    cursor = page.nextCursor
                                    if not cursor:
                                        break
                                    if cursor in seen or len(tools) > 1000:
                                        raise HTTPException(502, 'ops_infra_catalog_invalid')
                                    seen.add(cursor)
                                else:
                                    raise HTTPException(502, 'ops_infra_catalog_invalid')
                                self._catalogs[cache_key] = (time.monotonic() + self.catalog_ttl, copy.deepcopy(tools))
                            if not tool_name:
                                return {'connected': True, 'cached': False, 'tools': tools, 'count': len(tools)}
                            validate()
                            # Never automatically retry calls: a mutation may already have executed.
                            result = await session.call_tool(tool_name, arguments)
                            raw = result.model_dump_json().replace(key, '[redacted]')
                            if len(raw) > 60000:
                                return {'isError': result.isError, 'truncated': True, 'preview': raw[:60000]}
                            return json.loads(raw)
        except HTTPException:
            raise
        except Exception as error:
            def flatten(exc):
                yield exc
                for child in getattr(exc, 'exceptions', ()):
                    yield from flatten(child)
            errors = list(flatten(error))
            statuses = {e.response.status_code for e in errors if isinstance(e, httpx.HTTPStatusError)}
            if 429 in statuses or state['until'] > time.monotonic():
                state['until'] = max(state['until'], time.monotonic() + 1)
                raise HTTPException(429, 'ops_infra_rate_limited', headers={'Retry-After': str(math.ceil(state['until'] - time.monotonic()))}) from None
            for exc in errors:
                if isinstance(exc, HTTPException):
                    raise exc from None
            if statuses & {401, 403}:
                self._catalogs.pop(cache_key, None)
                raise HTTPException(401, 'ops_infra_auth_failed') from None
            if any(isinstance(e, (TimeoutError, httpx.TimeoutException)) for e in errors):
                raise HTTPException(504, 'ops_infra_timeout') from None
            raise HTTPException(502, 'ops_infra_connection_failed') from None



def register_routes(app, manager, project_dependency, auth_dependency):
    prefix = '/api/projects/{project_id}/ops-infra/shard-mcp'

    @app.get(prefix, tags=['Ops Infra'])
    def status(project=Depends(project_dependency), auth=Depends(auth_dependency)):
        return manager.public(project)

    @app.post(prefix, tags=['Ops Infra'])
    def save(request: ConnectionRequest, project=Depends(project_dependency), auth=Depends(auth_dependency)):
        return manager.save(project, request)

    @app.post(prefix + '/test', tags=['Ops Infra'])
    async def test(project=Depends(project_dependency), auth=Depends(auth_dependency)):
        return await manager.test(project)
