"""Official cloud MCP clients. OAuth tokens never cross the local API boundary."""
import asyncio
import json
import secrets
import time
from urllib.parse import parse_qs, urlsplit

import httpx
from mcp import ClientSession
from mcp.client.auth import OAuthClientProvider, TokenStorage
from mcp.client.streamable_http import streamable_http_client
from mcp.shared.auth import OAuthClientInformationFull, OAuthClientMetadata, OAuthToken

ENDPOINTS = {
    "supabase": "https://mcp.supabase.com/mcp?read_only=true",
    "neon": "https://mcp.neon.tech/mcp?readonly=true",
}


class CloudError(ValueError):
    pass


class VaultStorage(TokenStorage):
    def __init__(self, vault, key):
        self.vault, self.key = vault, key

    async def get_tokens(self):
        value = self.vault.read("accounts", self.key).get("tokens")
        return OAuthToken.model_validate(value) if value else None

    async def set_tokens(self, tokens):
        value = self.vault.read("accounts", self.key)
        value["tokens"] = tokens.model_dump(mode="json")
        self.vault.write("accounts", self.key, value)

    async def get_client_info(self):
        value = self.vault.read("accounts", self.key).get("client")
        return OAuthClientInformationFull.model_validate(value) if value else None

    async def set_client_info(self, client_info):
        value = self.vault.read("accounts", self.key)
        value["client"] = client_info.model_dump(mode="json")
        self.vault.write("accounts", self.key, value)


def result_data(result):
    if result.isError:
        raise CloudError("O provedor recusou a operação. Confira a autorização e a disponibilidade do projeto.")
    structured = result.structuredContent
    if structured is not None and not isinstance(structured.get("result"), str):
        return structured
    blocks = ([structured["result"]] if structured is not None else []) + [b.text for b in result.content if b.type == "text"]
    for text in blocks:
        try:
            decoded = json.loads(text)
            if isinstance(decoded, dict) and isinstance(decoded.get("result"), str):
                blocks.append(decoded["result"])
                continue
            if isinstance(decoded, str):
                blocks.append(decoded)
                continue
            return decoded
        except ValueError:
            # Supabase wraps SQL rows in an untrusted-data boundary.
            start, end = text.find("["), text.rfind("]")
            if start >= 0 and end > start:
                try:
                    return json.loads(text[start:end + 1])
                except ValueError:
                    pass
    raise CloudError("Formato de resposta do provedor não reconhecido.")


class CloudDatabases:
    def __init__(self, vault):
        self.vault = vault
        self.pending = {}

    async def call(self, account_id, tool, args, redirect=None, callback=None):
        account = self.vault.read("accounts", account_id)
        async def reconnect(*_):
            raise CloudError("Autorização expirada. Reconecte a conta na tela Banco de Dados.")
        auth = OAuthClientProvider(
            server_url=ENDPOINTS[account["provider"]],
            client_metadata=OAuthClientMetadata(
                redirect_uris=[account["redirect_uri"]], client_name="Okestre Desktop",
                token_endpoint_auth_method="none", grant_types=["authorization_code", "refresh_token"],
                response_types=["code"],
            ), storage=VaultStorage(self.vault, account_id),
            redirect_handler=redirect or reconnect, callback_handler=callback or reconnect,
        )
        async with httpx.AsyncClient(auth=auth, timeout=40, follow_redirects=True) as client:
            async with streamable_http_client(ENDPOINTS[account["provider"]], http_client=client) as streams:
                async with ClientSession(streams[0], streams[1]) as session:
                    await session.initialize()
                    # Both published Neon schema generations are supported explicitly.
                    definitions = {t.name: t for t in (await session.list_tools()).tools}
                    if tool not in definitions:
                        raise CloudError("A ferramenta necessária não está autorizada pelo provedor.")
                    props = definitions[tool].inputSchema.get("properties", {})
                    if account["provider"] == "neon":
                        args = dict(args)
                        for old, new in (("project_id", "projectId"), ("database_name", "databaseName"), ("branch_id", "branchId")):
                            if old in args and old not in props and new in props:
                                args[new] = args.pop(old)
                    return result_data(await session.call_tool(tool, args))

    async def start(self, provider, owner, project_id):
        if provider not in ENDPOINTS:
            raise CloudError("Provedor inválido.")
        for key, item in list(self.pending.items()):
            if item["expires"] < time.time():
                item["task"].cancel()
                self.vault.delete("accounts", key)
                del self.pending[key]
        if sum(p["owner"] == owner for p in self.pending.values()) >= 3:
            raise CloudError("Cancele a autorização pendente antes de iniciar outra.")
        key = secrets.token_urlsafe(24)
        nonce = secrets.token_urlsafe(24)
        loop = asyncio.get_running_loop()
        returned = loop.create_future()
        pending = dict(owner=owner, project_id=project_id, provider=provider, status="starting",
                       expires=time.time() + 600, account_id=key)

        async def receive(reader, writer):
            ok = False
            try:
                raw = await asyncio.wait_for(reader.readuntil(b"\r\n\r\n"), 5)
                method, target, _ = raw.split(b"\r\n", 1)[0].decode("ascii").split(" ", 2)
                url = urlsplit(target)
                query = parse_qs(url.query)
                expected = pending.get("expected_state", "")
                if (method == "GET" and url.path == "/callback/" + nonce and expected
                        and secrets.compare_digest(query.get("state", [""])[0], expected)
                        and not returned.done()):
                    if query.get("error"):
                        returned.set_exception(CloudError("Autorização cancelada no provedor."))
                    elif query.get("code"):
                        returned.set_result((query["code"][0], query["state"][0]))
                        ok = True
                body = ("Autorização recebida. Volte ao Okestre para selecionar seu banco." if ok else
                        "Autorização não concluída. Volte ao Okestre.").encode()
                writer.write(b"HTTP/1.1 200 OK\r\nContent-Type: text/plain; charset=utf-8\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n" + body)
                await writer.drain()
            except (ValueError, asyncio.TimeoutError, asyncio.IncompleteReadError, asyncio.LimitOverrunError):
                pass
            finally:
                writer.close()
                await writer.wait_closed()

        server = await asyncio.start_server(receive, "127.0.0.1", 0, limit=8192)
        port = server.sockets[0].getsockname()[1]
        self.vault.write("accounts", key, dict(owner=owner, provider=provider,
                         redirect_uri=f"http://127.0.0.1:{port}/callback/{nonce}"))
        async def redirect(url):
            if urlsplit(url).scheme != "https":
                raise CloudError("O provedor retornou uma autorização sem HTTPS.")
            pending.update(status="authorize", authorization_url=url,
                           expected_state=parse_qs(urlsplit(url).query)["state"][0])
        async def callback():
            return await returned
        async def authorize():
            try:
                async with asyncio.timeout(600):
                    result = await self.call(key, "list_projects", {}, redirect, callback)
                    projects = result if isinstance(result, list) else result.get("projects", [])
                    if not isinstance(projects, list):
                        raise CloudError("Não foi possível listar os projetos autorizados.")
                    pending.update(status="ready", projects=[{"id": str(p["id"]), "name": str(p.get("name", p["id"]))}
                                                              for p in projects if isinstance(p, dict) and p.get("id")])
            except asyncio.CancelledError:
                raise
            except Exception:
                pending.update(status="error", detail="A conexão não foi concluída. Tente novamente e confira o consentimento no provedor.")
            finally:
                server.close()
                await server.wait_closed()
                if pending["status"] != "ready":
                    self.vault.delete("accounts", key)
        pending["task"] = asyncio.create_task(authorize())
        self.pending[key] = pending
        return {"id": key, "status": "starting"}

    def status(self, key, owner, project_id):
        item = self.pending.get(key)
        if not item or item["owner"] != owner or item["project_id"] != project_id or item["expires"] < time.time():
            raise CloudError("Autorização expirada ou não encontrada.")
        return {k: item[k] for k in ("status", "authorization_url", "projects", "detail") if k in item}

    def cancel(self, key, owner, project_id):
        self.status(key, owner, project_id)
        self.pending.pop(key)["task"].cancel()
        self.vault.delete("accounts", key)
