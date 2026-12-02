"""Shard Cloud MCP discovery. Credentials stay in the local encrypted profile."""
import asyncio
import hashlib
import json
import os
import tempfile
import threading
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
        return self.public(project)

    async def test(self, project):
        return await self.request(project)

    async def call(self, project, tool, arguments):
        return await self.request(project, tool, arguments)

    async def request(self, project, tool_name=None, arguments=None):
        settings = self.public(project)
        if tool_name and (settings['connection_type'] != 'mcp' or not settings['allow_ai']):
            raise HTTPException(403, 'Execução MCP pela IA não autorizada neste projeto.')
        encrypted = self.read(project).get('key')
        if not encrypted:
            raise HTTPException(400, 'Cadastre a chave de API da Shard Cloud.')
        key = self.decrypt(encrypted)
        if not key:
            raise HTTPException(400, 'Não foi possível ler a chave salva. Cadastre-a novamente.')
        try:
            async with asyncio.timeout(30):
                async with httpx.AsyncClient(headers={'Authorization': 'Bearer ' + key}, timeout=20,
                                             follow_redirects=False) as client:
                    async with streamable_http_client(ENDPOINT, http_client=client) as streams:
                        async with ClientSession(streams[0], streams[1]) as session:
                            await session.initialize()
                            tools, cursor, seen = [], None, set()
                            for _ in range(20):
                                page = await session.list_tools(cursor=cursor)
                                for tool in page.tools:
                                    tools.append({'name': tool.name.replace(key, '[redacted]')[:200], 'description': (tool.description or '').replace(key, '[redacted]')[:1000], 'inputSchema': tool.inputSchema})
                                cursor = page.nextCursor
                                if not cursor:
                                    if tool_name:
                                        definition = next((item for item in tools if item['name'] == tool_name), None)
                                        if not definition:
                                            raise HTTPException(400, 'Ferramenta não encontrada no catálogo autorizado.')
                                        try:
                                            jsonschema.validate(arguments, definition['inputSchema'])
                                        except (jsonschema.ValidationError, jsonschema.SchemaError):
                                            raise HTTPException(400, 'Argumentos incompatíveis com a ferramenta MCP.') from None
                                        current = self.public(project)
                                        if current['connection_type'] != 'mcp' or not current['allow_ai'] or self.read(project).get('key') != encrypted:
                                            raise HTTPException(403, 'A autorização MCP mudou. Consulte novamente o projeto.')
                                        result = await session.call_tool(tool_name, arguments)
                                        raw = result.model_dump_json().replace(key, '[redacted]')
                                        if len(raw) > 60000:
                                            return {'isError': result.isError, 'truncated': True, 'preview': raw[:60000]}
                                        return json.loads(raw)
                                    return {'connected': True, 'tools': tools, 'count': len(tools)}
                                if cursor in seen or len(tools) > 1000:
                                    break
                                seen.add(cursor)
                            raise ValueError('catalog_limit')
        except HTTPException:
            raise
        except Exception as error:
            # SDK TaskGroups can wrap HTTP failures. Never expose provider bodies or headers.
            def codes(exc):
                if isinstance(exc, httpx.HTTPStatusError):
                    yield exc.response.status_code
                for child in getattr(exc, 'exceptions', ()):
                    yield from codes(child)
            if set(codes(error)) & {401, 403}:
                raise HTTPException(400, 'A Shard Cloud recusou a chave. Confira a validade e as permissões.') from None
            raise HTTPException(502, 'Não foi possível conectar ao MCP da Shard Cloud. Confira a rede e tente novamente.') from None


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
