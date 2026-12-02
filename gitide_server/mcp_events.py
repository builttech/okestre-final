"""Opt-in ChatGPT Work requests on the existing OAuth MCP connection.

Only a job identifier is delivered by webhook; the authenticated worker claims
the request and reports its result through MCP tools. No shell or file access is
added here. SQLite and the existing OAuth encryption protect durable state.
"""
import asyncio
import base64
import hashlib
import hmac
import http.client
import ipaddress
import json
import secrets
import socket
import ssl
import time
import uuid
from datetime import datetime, timezone
from urllib.parse import urlsplit

from starlette.requests import Request
from starlette.responses import JSONResponse
from starlette.routing import Route
from mcp.server.transport_security import TransportSecurityMiddleware

EVENT = "okestre.request.created"
MAX_BODY = 8 * 1024 * 1024
TERMINAL = {"completed", "failed", "cancelled"}
ACTIVE = {"queued", "delivering", "delivered", "delivery_failed", "running"}
DEFINITION = {
    "name": EVENT, "description": "A user explicitly submitted a development request for an authorized Okestre project.",
    "delivery": ["webhook"],
    "inputSchema": {"type": "object", "properties": {"project_id": {"type": "integer", "minimum": 1}},
                    "required": ["project_id"], "additionalProperties": False},
    "payloadSchema": {"type": "object", "properties": {"project_id": {"type": "integer"},
                      "request_id": {"type": "string"}}, "required": ["project_id", "request_id"], "additionalProperties": False},
}


def iso(value):
    return datetime.fromtimestamp(value, timezone.utc).isoformat().replace("+00:00", "Z")


def key_bytes(secret):
    if not isinstance(secret, str) or not secret.startswith("whsec_") or len(secret) > 120:
        raise ValueError("Invalid signing secret.")
    value = base64.b64decode(secret[6:], validate=True)
    if not 24 <= len(value) <= 64:
        raise ValueError("Invalid signing secret.")
    return value


def signed_headers(secret, identifier, sub_id, body, now=None):
    stamp = str(int(time.time() if now is None else now))
    mac = hmac.new(key_bytes(secret), identifier.encode() + b"." + stamp.encode() + b"." + body, hashlib.sha256)
    return {"Content-Type": "application/json", "webhook-id": identifier, "webhook-timestamp": stamp,
            "webhook-signature": "v1," + base64.b64encode(mac.digest()).decode(),
            "X-MCP-Subscription-Id": sub_id}


def callback_parts(url):
    if not isinstance(url, str) or len(url) > 2048 or any(ord(c) <= 32 or c == "\\" for c in url):
        raise ValueError("Invalid callback URL.")
    p = urlsplit(url)
    if p.scheme != "https" or not p.hostname or p.username or p.password or p.fragment or p.port not in (None, 443):
        raise ValueError("HTTPS callback required.")
    return p


def deliver_https(url, headers, body):
    """Pin a public DNS result at connect time; preserve TLS hostname; no proxy or redirects."""
    p = callback_parts(url)
    addresses = socket.getaddrinfo(p.hostname, 443, type=socket.SOCK_STREAM)
    if not addresses or any(not ipaddress.ip_address(item[4][0]).is_global or ipaddress.ip_address(item[4][0]).is_multicast or ipaddress.ip_address(item[4][0]).is_reserved for item in addresses):
        raise ValueError("Non-public callback destination.")
    address = addresses[0][4]
    class Pinned(http.client.HTTPSConnection):
        def connect(self):
            raw = socket.socket(addresses[0][0], socket.SOCK_STREAM)
            raw.settimeout(8)
            try:
                raw.connect(address)
                self.sock = self._context.wrap_socket(raw, server_hostname=p.hostname)
            except BaseException:
                raw.close()
                raise
    conn = Pinned(p.hostname, 443, timeout=8, context=ssl.create_default_context())
    try:
        conn.request("POST", (p.path or "/") + ("?" + p.query if p.query else ""), body=body, headers=headers)
        response = conn.getresponse()
        return response.status, response.read(16385)
    finally:
        conn.close()


class Events:
    def __init__(self, oauth, sessions, bridge=None, remote_only=False, transport=deliver_https):
        self.oauth, self.store, self.sessions = oauth, oauth.store, sessions
        self.bridge, self.remote_only, self.transport = bridge, remote_only, transport
        with self.store.connect() as db:
            db.executescript("""
            CREATE TABLE IF NOT EXISTS event_subscriptions (
                id TEXT PRIMARY KEY, owner TEXT NOT NULL, connection TEXT NOT NULL,
                project INTEGER NOT NULL, encrypted BLOB NOT NULL, expires REAL NOT NULL);
            CREATE TABLE IF NOT EXISTS event_requests (
                id TEXT PRIMARY KEY, owner TEXT NOT NULL, project INTEGER NOT NULL,
                subscription TEXT NOT NULL, connection TEXT NOT NULL, encrypted BLOB NOT NULL,
                status TEXT NOT NULL, created REAL NOT NULL, updated REAL NOT NULL,
                attempts INTEGER NOT NULL DEFAULT 0);
            CREATE INDEX IF NOT EXISTS event_requests_owner ON event_requests(owner,project,created);
            """)

    def encrypt(self, data):
        return self.store.cipher.encrypt(json.dumps(data, ensure_ascii=False).encode())

    def decrypt(self, data):
        return json.loads(self.store.cipher.decrypt(data))

    def project_allowed(self, owner, project_id):
        from .database import Project
        if type(project_id) is not int or project_id < 1 or not self.oauth.active_subject(owner):
            return False
        with self.sessions() as db:
            project = db.get(Project, project_id)
            if project is None:
                return False
            if project.storage_kind != "device":
                return not self.remote_only
            if self.bridge is None:
                return False
            device = self.bridge.store.get(project.device_id)
            return bool(device and device["owner"] == str(owner) and
                        any(root["id"] == project.root_id for root in self.bridge.store.visible_roots(device)))

    def principal(self, grant, project_id):
        owner, connection = getattr(grant, "subject", None), getattr(grant, "connection_id", None)
        projects = getattr(grant, "project_ids", None)
        if (not owner or not connection or not self.oauth.connections.allowed(connection) or
                (projects is not None and project_id not in projects) or not self.project_allowed(owner, project_id)):
            raise PermissionError("OAuth project authorization required.")
        return str(owner), connection

    def subscription_valid(self, row):
        return (row and row[5] > time.time() and self.oauth.connections.allowed(row[2]) and
                self.project_allowed(row[1], row[3]))

    def subscriptions(self, owner, project):
        with self.store.connect() as db:
            rows = db.execute("SELECT * FROM event_subscriptions WHERE owner=? AND project=?", (owner, project)).fetchall()
        return [r for r in rows if self.subscription_valid(r)]

    def params(self, params, grant):
        if params.get("name") != EVENT or not isinstance(params.get("arguments"), dict) or set(params["arguments"]) != {"project_id"}:
            raise ValueError("Invalid event filter.")
        project = params["arguments"]["project_id"]
        owner, connection = self.principal(grant, project)
        delivery = params.get("delivery")
        if not isinstance(delivery, dict) or delivery.get("mode") != "webhook":
            raise ValueError("Webhook delivery required.")
        url = delivery.get("url")
        callback_parts(url)
        identifier = hashlib.sha256(json.dumps([owner, connection, project, EVENT, url]).encode()).hexdigest()
        return owner, connection, project, delivery, identifier

    async def rpc(self, method, params, grant):
        if method == "events/list":
            if not getattr(grant, "subject", None) or not getattr(grant, "connection_id", None) or not self.oauth.connections.allowed(grant.connection_id):
                return {"events": []}
            projects = getattr(grant, "project_ids", None)
            available = self.oauth.list_projects()
            return {"events": [DEFINITION] if any((projects is None or row["id"] in projects) and
                    self.project_allowed(grant.subject, row["id"]) for row in available) else []}
        owner, connection, project, delivery, identifier = self.params(params, grant)
        if method == "events/unsubscribe":
            with self.store.connect() as db:
                db.execute("DELETE FROM event_subscriptions WHERE id=? AND owner=? AND connection=?", (identifier, owner, connection))
            return {}
        secret = delivery.get("secret")
        key_bytes(secret)
        ttl = params.get("ttlMs")
        if ttl is not None and (type(ttl) is not int or ttl <= 0):
            raise ValueError("Invalid ttlMs.")
        expires = time.time() + min(86400, ttl / 1000 if ttl is not None else 86400)
        if any(r[0] != identifier for r in self.subscriptions(owner, project)):
            raise ValueError("Stop the previous Work subscription for this project first.")
        challenge = secrets.token_urlsafe(32)
        body = json.dumps({"type": "verification", "challenge": challenge}).encode()
        try:
            code, result = await asyncio.to_thread(self.transport, delivery["url"],
                signed_headers(secret, "msg_" + uuid.uuid4().hex, identifier, body), body)
            echo = json.loads(result).get("challenge")
            if not 200 <= code < 300 or not isinstance(echo, str) or not hmac.compare_digest(echo, challenge):
                raise ValueError()
        except Exception:
            raise CallbackError("challenge_failed") from None
        self.principal(grant, project)
        with self.store.connect() as db:
            old_rows = db.execute("SELECT * FROM event_subscriptions WHERE owner=? AND project=?", (owner, project)).fetchall()
        stale = [(row[0], row[5]) for row in old_rows if not self.subscription_valid(row)]
        with self.store.connect() as db:
            db.execute("BEGIN IMMEDIATE")
            for old_id, old_expiry in stale:
                db.execute("DELETE FROM event_subscriptions WHERE id=? AND expires=?", (old_id, old_expiry))
            rows = db.execute("SELECT id FROM event_subscriptions WHERE owner=? AND project=? AND expires>?",
                              (owner, project, time.time())).fetchall()
            if any(r[0] != identifier for r in rows):
                raise ValueError("Another subscription exists; unsubscribe it first.")
            db.execute("INSERT OR REPLACE INTO event_subscriptions VALUES (?,?,?,?,?,?)",
                       (identifier, owner, connection, project, self.encrypt({"url": delivery["url"], "secret": secret}), expires))
        return {"id": identifier, "refreshBefore": iso(expires), "cursor": None, "truncated": False}

    def rows(self, owner, project):
        with self.store.connect() as db:
            return db.execute("SELECT * FROM event_requests WHERE owner=? AND project=? ORDER BY created DESC LIMIT 50",
                              (owner, project)).fetchall()

    def public(self, row):
        value = self.decrypt(row[5])
        return {"id": row[0], "project_id": row[2], "prompt": value["prompt"], "status": row[6],
                "created_at": iso(row[7]), "updated_at": iso(row[8]), "attempts": row[9],
                "result": value.get("result"), "delivery_error": value.get("delivery_error")}

    def submit(self, owner, project, prompt, request_id):
        if not self.project_allowed(owner, project):
            raise PermissionError("Projeto indisponível.")
        if not isinstance(prompt, str) or not prompt.strip() or len(prompt) > 12000:
            raise ValueError("Informe uma solicitação de até 12.000 caracteres.")
        if not isinstance(request_id, str) or uuid.UUID(request_id).hex != request_id:
            raise ValueError("Identificador inválido.")
        with self.store.connect() as db:
            db.execute("BEGIN IMMEDIATE")
            old = db.execute("SELECT * FROM event_requests WHERE id=?", (request_id,)).fetchone()
            if old:
                if old[1] != owner or old[2] != project or self.decrypt(old[5])["prompt"] != prompt:
                    raise ValueError("Identificador já utilizado.")
                return self.public(old)
            if db.execute("SELECT 1 FROM event_requests WHERE owner=? AND project=? AND status NOT IN ('completed','failed','cancelled')", (owner, project)).fetchone():
                raise ValueError("Já existe uma solicitação aberta neste projeto.")
            rows = db.execute("SELECT * FROM event_subscriptions WHERE owner=? AND project=?", (owner, project)).fetchall()
            # Connection and folder permissions are rechecked outside the database transaction by dispatch.
            rows = [r for r in rows if r[5] > time.time()]
            if len(rows) != 1:
                raise ValueError("Configure uma assinatura ChatGPT Work para este projeto.")
            sub = rows[0]
            now = time.time()
            db.execute("INSERT INTO event_requests VALUES (?,?,?,?,?,?,?,?,?,0)",
                       (request_id, owner, project, sub[0], sub[2], self.encrypt({"prompt": prompt}), "queued", now, now))
            return self.public(db.execute("SELECT * FROM event_requests WHERE id=?", (request_id,)).fetchone())

    async def dispatch(self, owner, project, identifier):
        if not self.project_allowed(owner, project):
            raise PermissionError("Projeto indisponível.")
        with self.store.connect() as db:
            db.execute("BEGIN IMMEDIATE")
            row = db.execute("SELECT * FROM event_requests WHERE id=? AND owner=? AND project=?", (identifier, owner, project)).fetchone()
            if not row:
                raise ValueError("Solicitação não encontrada.")
            if row[6] == "delivering" and time.time() - row[8] < 90:
                return self.public(row)
            if row[6] not in {"queued", "delivery_failed", "delivering"}:
                return self.public(row)
            if row[9] >= 5:
                raise ValueError("Limite de tentativas atingido; encerre a solicitação.")
            sub = db.execute("SELECT * FROM event_subscriptions WHERE id=?", (row[3],)).fetchone()
            db.execute("UPDATE event_requests SET status='delivering',updated=?,attempts=attempts+1 WHERE id=?", (time.time(), identifier))
        error = None
        if not self.subscription_valid(sub):
            error = "Assinatura revogada, expirada ou projeto indisponível."
        else:
            value = self.decrypt(sub[4])
            event = {"eventId": "evt_" + identifier, "name": EVENT, "timestamp": iso(row[7]),
                     "data": {"project_id": project, "request_id": identifier}, "cursor": None}
            body = json.dumps(event, separators=(",", ":")).encode()
            try:
                code, _ = await asyncio.to_thread(self.transport, value["url"],
                    signed_headers(value["secret"], event["eventId"], sub[0], body), body)
                if not 200 <= code < 300:
                    error = "Webhook HTTP " + str(code)
            except Exception:
                error = "Não foi possível confirmar a entrega do webhook."
        with self.store.connect() as db:
            db.execute("BEGIN IMMEDIATE")
            current = db.execute("SELECT * FROM event_requests WHERE id=?", (identifier,)).fetchone()
            if current[6] == "delivering":
                data = self.decrypt(current[5])
                data["delivery_error"] = error
                db.execute("UPDATE event_requests SET status=?, encrypted=?, updated=? WHERE id=?",
                           ("delivery_failed" if error else "delivered", self.encrypt(data), time.time(), identifier))
                if error in {"Webhook HTTP 410", "Webhook HTTP 413"}:
                    db.execute("UPDATE event_requests SET attempts=5 WHERE id=?", (identifier,))
            return self.public(db.execute("SELECT * FROM event_requests WHERE id=?", (identifier,)).fetchone())

    def claim(self, grant, project, identifier):
        owner, connection = self.principal(grant, project)
        with self.store.connect() as db:
            db.execute("BEGIN IMMEDIATE")
            row = db.execute("SELECT * FROM event_requests WHERE id=? AND owner=? AND project=? AND connection=?",
                             (identifier, owner, project, connection)).fetchone()
            if not row or row[6] not in {"delivering", "delivered", "delivery_failed"}:
                raise ValueError("Request unavailable or already claimed. Do not execute it again.")
            sub = db.execute("SELECT expires FROM event_subscriptions WHERE id=?", (row[3],)).fetchone()
            if not sub or sub[0] <= time.time():
                raise PermissionError("Subscription inactive.")
            data = self.decrypt(row[5])
            token = secrets.token_urlsafe(24)
            data["claim"] = token
            db.execute("UPDATE event_requests SET status='running',encrypted=?,updated=? WHERE id=?",
                       (self.encrypt(data), time.time(), identifier))
            return {"request_id": identifier, "project_id": project, "prompt": data["prompt"], "claim_token": token}

    def finish(self, grant, project, identifier, token, status, result):
        owner, connection = self.principal(grant, project)
        if status not in {"completed", "failed"} or not isinstance(result, str) or not result.strip() or len(result) > 32000:
            raise ValueError("Invalid result.")
        with self.store.connect() as db:
            db.execute("BEGIN IMMEDIATE")
            row = db.execute("SELECT * FROM event_requests WHERE id=? AND owner=? AND project=? AND connection=?",
                             (identifier, owner, project, connection)).fetchone()
            if not row:
                raise PermissionError("Request unavailable.")
            data = self.decrypt(row[5])
            if not isinstance(token, str) or not data.get("claim") or not hmac.compare_digest(token, data["claim"]):
                raise PermissionError("Invalid claim.")
            if row[6] == status and data.get("result") == result:
                return {"status": status}
            if row[6] != "running":
                raise ValueError("Request already closed.")
            data["result"] = result
            db.execute("UPDATE event_requests SET status=?,encrypted=?,updated=? WHERE id=?",
                       (status, self.encrypt(data), time.time(), identifier))
            return {"status": status}

    def routes(self):
        async def requests(request):
            user = self.oauth.current_user(request)
            headers = {"Cache-Control": "no-store"}
            if not user or user.role != "root":
                return JSONResponse({"detail": "Sessão root obrigatória."}, 403, headers=headers)
            owner = str(user.id)
            try:
                project = int(request.query_params.get("project_id", "0"))
                if not self.project_allowed(owner, project):
                    raise PermissionError("Projeto indisponível.")
                if request.method == "GET":
                    return JSONResponse({"subscribed": bool(self.subscriptions(owner, project)),
                                         "requests": [self.public(r) for r in self.rows(owner, project)],
                                         "csrf_token": self.oauth.management_csrf(request, user)}, headers=headers)
                if not hmac.compare_digest(request.headers.get("x-csrf-token", ""), self.oauth.management_csrf(request, user)):
                    raise PermissionError("Sessão alterada; atualize a página.")
                if len(await request.body()) > 64000:
                    raise ValueError("Solicitação muito grande.")
                body = await request.json()
                action, identifier = body.get("action"), body.get("id")
                if action == "submit":
                    if not self.subscriptions(owner, project):
                        raise ValueError("Nenhuma assinatura ChatGPT Work ativa para o projeto.")
                    self.submit(owner, project, body.get("prompt"), identifier)
                elif action == "cancel":
                    with self.store.connect() as db:
                        cursor = db.execute("UPDATE event_requests SET status='cancelled',updated=? WHERE id=? AND owner=? AND project=? AND status IN ('queued','delivery_failed','delivered')",
                                            (time.time(), identifier, owner, project))
                        if not cursor.rowcount:
                            raise ValueError("Não é possível cancelar uma execução já iniciada.")
                    return JSONResponse({"status": "cancelled"}, headers=headers)
                elif action != "retry":
                    raise ValueError("Ação inválida.")
                result = await self.dispatch(owner, project, identifier)
                return JSONResponse(result, headers=headers)
            except PermissionError as exc:
                return JSONResponse({"detail": str(exc)}, 403, headers=headers)
            except (ValueError, TypeError, AttributeError) as exc:
                return JSONResponse({"detail": str(exc)}, 422, headers=headers)
        routes = [Route("/api/chatgpt/requests", requests, methods=["GET", "POST"])]
        if self.remote_only and self.bridge is not None:
            routes.append(Route("/api/chatgpt/device-request", self.device_request, methods=["POST"]))
        return routes

    async def device_request(self, request):
        """Submit/status via the existing paired device, restricted to its exact shared root."""
        from .database import Project
        headers = {"Cache-Control": "no-store"}
        try:
            auth = request.headers.get("authorization", "")
            device = self.bridge.store.authenticate(auth[7:]) if auth.startswith("Bearer ") else None
            if not self.bridge.active(device):
                return JSONResponse({"detail": "Dispositivo não autorizado."}, 401, headers=headers)
            if len(await request.body()) > 64000:
                raise ValueError("Solicitação muito grande.")
            body = await request.json()
            root = body.get("root_id")
            if not isinstance(root, str) or not any(r["id"] == root for r in self.bridge.store.visible_roots(device)):
                raise PermissionError("Pasta não autorizada.")
            owner = str(device["owner"])
            with self.sessions() as db:
                project = db.query(Project).filter_by(storage_kind="device", device_id=device["id"], root_id=root).one_or_none()
                if project is None:
                    raise PermissionError("Vincule a pasta a um projeto no Connect.")
                project_id, project_name = project.id, project.name
            if not self.project_allowed(owner, project_id):
                raise PermissionError("Projeto indisponível.")
            action = body.get("action")
            if action == "status":
                return JSONResponse({"project_id": project_id, "project_name": project_name,
                    "subscribed": bool(self.subscriptions(owner, project_id)),
                    "online": self.bridge.online(device["id"])}, headers=headers)
            identifier = body.get("id")
            if not isinstance(identifier, str) or uuid.UUID(identifier).hex != identifier:
                raise ValueError("Identificador inválido.")
            if action == "submit":
                if not self.bridge.online(device["id"]):
                    raise ValueError("Okestre Local desconectado.")
                if not self.subscriptions(owner, project_id):
                    raise ValueError("Configure a inscrição ChatGPT Work para este projeto no Connect.")
                self.submit(owner, project_id, body.get("prompt"), identifier)
                result = await self.dispatch(owner, project_id, identifier)
            elif action == "get":
                with self.store.connect() as db:
                    row = db.execute("SELECT * FROM event_requests WHERE id=? AND owner=? AND project=?",
                        (identifier, owner, project_id)).fetchone()
                if not row:
                    raise ValueError("Solicitação não encontrada.")
                result = self.public(row)
            else:
                raise ValueError("Ação inválida.")
            # No claim tokens, credentials or other requests leave this endpoint.
            return JSONResponse({k: result[k] for k in ("id", "project_id", "status", "result", "delivery_error")}, headers=headers)
        except PermissionError as exc:
            return JSONResponse({"detail": str(exc)}, 403, headers=headers)
        except (ValueError, TypeError, AttributeError) as exc:
            return JSONResponse({"detail": str(exc)}, 422, headers=headers)



class CallbackError(Exception):
    pass


class EventTransport:
    """Preserve the SDK transport, adding only the optional draft event methods."""
    def __init__(self, app, events, security, grant):
        self.app, self.events, self.security, self.grant = app, events, TransportSecurityMiddleware(security), grant

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or scope.get("method") != "POST":
            return await self.app(scope, receive, send)
        request = Request(scope, receive)
        parts, size = [], 0
        async for part in request.stream():
            size += len(part)
            if size > MAX_BODY:
                return await JSONResponse({"detail": "Request too large."}, 413)(scope, receive, send)
            parts.append(part)
        body = b"".join(parts)
        try:
            message = json.loads(body)
        except (ValueError, UnicodeError):
            message = None
        method = message.get("method") if isinstance(message, dict) else None
        if method in ("events/list", "events/subscribe", "events/unsubscribe"):
            blocked = await self.security.validate_request(request, is_post=True)
            if blocked:
                return await blocked(scope, receive, send)
            reply = {"jsonrpc": "2.0", "id": message.get("id")}
            try:
                params = message.get("params") or {}
                if message.get("jsonrpc") != "2.0" or not isinstance(params, dict) or "id" not in message:
                    raise ValueError("Invalid JSON-RPC request.")
                reply["result"] = await self.events.rpc(method, params, self.grant.get())
            except CallbackError as exc:
                reply["error"] = {"code": -32015, "message": "CallbackEndpointError", "data": {"reason": str(exc)}}
            except PermissionError:
                reply["error"] = {"code": -32000, "message": "Not authorized."}
            except (ValueError, TypeError, AttributeError):
                reply["error"] = {"code": -32602, "message": "Invalid event parameters or conflicting subscription."}
            return await JSONResponse(reply)(scope, receive, send)
        delivered = False
        async def replay():
            nonlocal delivered
            if not delivered:
                delivered = True
                return {"type": "http.request", "body": body, "more_body": False}
            return await receive()
        if method != "initialize":
            return await self.app(scope, replay, send)
        start = None
        chunks = []
        async def advertise(msg):
            nonlocal start
            if msg["type"] == "http.response.start":
                start = msg
            elif msg["type"] == "http.response.body":
                chunks.append(msg.get("body", b""))
                if msg.get("more_body"):
                    return
                raw = b"".join(chunks)
                try:
                    obj = json.loads(raw)
                    if "capabilities" in obj.get("result", {}):
                        obj["result"]["capabilities"]["events"] = {}
                        raw = json.dumps(obj).encode()
                except (ValueError, TypeError, AttributeError):
                    pass
                start["headers"] = [(k,v) for k,v in start["headers"] if k.lower() != b"content-length"] + [(b"content-length", str(len(raw)).encode())]
                await send(start)
                await send({"type": "http.response.body", "body": raw})
            else:
                await send(msg)
        await self.app(scope, replay, advertise)
