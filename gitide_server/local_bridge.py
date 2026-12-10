"""Single-worker authenticated relay. Payloads and pending calls are memory-only."""
import asyncio
import hashlib
import html
import re
from urllib.parse import urlencode
import hmac
import json
import secrets
import sqlite3
import time
import uuid
import calendar
import logging
from datetime import datetime, timezone
from dataclasses import dataclass, field
from contextlib import contextmanager
from pathlib import Path

from pydantic import ValidationError
from starlette.responses import JSONResponse, FileResponse, HTMLResponse, RedirectResponse
from starlette.routing import Route, WebSocketRoute
from starlette.websockets import WebSocketDisconnect
from sqlalchemy.exc import IntegrityError

from gitide_server.database import Project
from okestre_local.protocol import BridgeError, Call, RootInfo, MAX_MESSAGE, OPERATIONS, WRITES, encode, decode

log = logging.getLogger(__name__)
log.setLevel(logging.INFO)


class DeviceStore:
    """Stores device metadata, never plain-text long-lived credentials or local paths."""

    def __init__(self, path):
        self.path = str(path)
        with self.connect() as db:
            db.executescript("""
                CREATE TABLE IF NOT EXISTS devices (
                    id TEXT PRIMARY KEY, owner TEXT NOT NULL, name TEXT NOT NULL,
                    token_hash TEXT NOT NULL UNIQUE, roots TEXT NOT NULL DEFAULT '[]',
                    created REAL NOT NULL, revoked REAL);
                CREATE TABLE IF NOT EXISTS pairing (
                    code_hash TEXT PRIMARY KEY, owner TEXT NOT NULL, name TEXT NOT NULL, expires REAL NOT NULL);
                CREATE TABLE IF NOT EXISTS desktop_enrollment (
                    ticket TEXT PRIMARY KEY, proof_hash TEXT NOT NULL, name TEXT NOT NULL,
                    expires REAL NOT NULL, owner TEXT, state TEXT NOT NULL DEFAULT 'pending');
            """)
            # Additive SQLite migration: older tokens remain valid with no automatic expiry.
            self._add_columns(db, "devices", {
                "expires_at": "REAL",
                "blocked_roots": "TEXT NOT NULL DEFAULT '[]'",
            })
            self._add_columns(db, "pairing", {
                "expires_in_months": "INTEGER",
                "pending_id": "TEXT",
                "created": "REAL",
            })
            # expires=0 denotes a single-use pairing code without time expiry.
            # Promote still-valid legacy codes; never revive already-expired codes.
            db.execute("UPDATE pairing SET expires=0 WHERE expires>?", (time.time(),))
            db.execute("CREATE INDEX IF NOT EXISTS idx_local_devices_owner ON devices(owner)")
            db.execute("CREATE INDEX IF NOT EXISTS idx_local_pairing_owner ON pairing(owner)")

    @staticmethod
    def _add_columns(db, table, definitions):
        existing = {row["name"] for row in db.execute("PRAGMA table_info(" + table + ")")}
        for column, definition in definitions.items():
            if column not in existing:
                db.execute("ALTER TABLE " + table + " ADD COLUMN " + column + " " + definition)

    @staticmethod
    def months_after(created, months):
        """Calendar-month expiry in UTC, clamping end-of-month safely."""
        if months is None:
            return None
        original = datetime.fromtimestamp(created, timezone.utc)
        index = original.year * 12 + original.month - 1 + months
        year, month = divmod(index, 12)
        year_month = year
        month += 1
        day = min(original.day, calendar.monthrange(year_month, month)[1])
        return original.replace(year=year_month, month=month, day=day).timestamp()

    @contextmanager
    def connect(self):
        db = sqlite3.connect(self.path, timeout=10)
        db.row_factory = sqlite3.Row
        try:
            with db:
                yield db
        finally:
            db.close()

    @staticmethod
    def digest(token):
        return hashlib.sha256(token.encode()).hexdigest()

    def pair(self, owner, name, expires_in_months=None):
        if expires_in_months not in (1, 3, 9, None) or type(expires_in_months) is bool:
            raise BridgeError("invalid_expiry")
        code = secrets.token_urlsafe(24)
        now = time.time()
        with self.connect() as db:
            db.execute("DELETE FROM pairing WHERE expires > 0 AND expires < ?", (now,))
            # Same computer can regenerate its single-use code without invalidating other computers.
            db.execute("DELETE FROM pairing WHERE owner=? AND name=?", (str(owner), name))
            db.execute("""INSERT INTO pairing
                (code_hash,owner,name,expires,expires_in_months,pending_id,created)
                VALUES (?,?,?,?,?,?,?)""",
                (self.digest(code), str(owner), name, 0,
                 expires_in_months, uuid.uuid4().hex, now))
        return code

    def claim(self, code):
        token, identifier = secrets.token_urlsafe(48), uuid.uuid4().hex
        with self.connect() as db:
            db.execute("BEGIN IMMEDIATE")
            row = db.execute("SELECT * FROM pairing WHERE code_hash=? AND (expires=0 OR expires>?)",
                             (self.digest(code), time.time())).fetchone()
            if not row:
                raise BridgeError("pairing_invalid_or_expired")
            created = time.time()
            expires_at = self.months_after(created, row["expires_in_months"])
            db.execute("DELETE FROM pairing WHERE code_hash=?", (self.digest(code),))
            db.execute("""INSERT INTO devices
                (id,owner,name,token_hash,created,expires_at)
                VALUES (?,?,?,?,?,?)""",
                (identifier, row["owner"], row["name"], self.digest(token),
                 created, expires_at))
        return {"device_id": identifier, "token": token}

    def begin_enrollment(self, name):
        if not isinstance(name, str) or not 1 <= len(name.strip()) <= 100:
            raise BridgeError("invalid_name")
        ticket, proof = secrets.token_urlsafe(32), secrets.token_urlsafe(48)
        expires = time.time() + 600
        with self.connect() as db:
            db.execute("BEGIN IMMEDIATE")
            db.execute("DELETE FROM desktop_enrollment WHERE expires<=?", (time.time(),))
            if db.execute("SELECT COUNT(*) FROM desktop_enrollment").fetchone()[0] >= 256:
                raise BridgeError("enrollment_busy")
            db.execute("INSERT INTO desktop_enrollment(ticket,proof_hash,name,expires) VALUES (?,?,?,?)",
                       (ticket, self.digest(proof), name.strip(), expires))
        return {"ticket": ticket, "proof": proof, "expires_in": 600, "interval": 3}

    def enrollment(self, ticket):
        if not isinstance(ticket, str) or not re.fullmatch(r"[A-Za-z0-9_-]{43}", ticket):
            return None
        with self.connect() as db:
            row = db.execute("SELECT * FROM desktop_enrollment WHERE ticket=? AND expires>?",
                             (ticket, time.time())).fetchone()
        return dict(row) if row else None

    def approve_enrollment(self, ticket, owner, decision):
        if decision not in ("allow", "deny"):
            raise BridgeError("invalid_decision")
        with self.connect() as db:
            changed = db.execute("UPDATE desktop_enrollment SET owner=?,state=? WHERE ticket=? AND state='pending' AND expires>?",
                                 (str(owner), "approved" if decision == "allow" else "denied", ticket, time.time()))
            return changed.rowcount == 1

    def poll_enrollment(self, ticket, proof, active_subject, *, cancel=False):
        if not isinstance(ticket, str) or not isinstance(proof, str) or len(proof) != 64 or len(ticket) != 43:
            raise BridgeError("enrollment_invalid")
        with self.connect() as db:
            db.execute("BEGIN IMMEDIATE")
            row = db.execute("SELECT * FROM desktop_enrollment WHERE ticket=? AND expires>?", (ticket,time.time())).fetchone()
            if not row or not hmac.compare_digest(row["proof_hash"], self.digest(proof)):
                raise BridgeError("enrollment_invalid")
            if cancel:
                db.execute("DELETE FROM desktop_enrollment WHERE ticket=?", (ticket,))
                return {"state": "cancelled"}
            if row["state"] == "pending":
                return {"state": "pending"}
            db.execute("DELETE FROM desktop_enrollment WHERE ticket=?", (ticket,))
            if row["state"] != "approved" or not active_subject(row["owner"]):
                return {"state": "denied"}
            token, identifier = secrets.token_urlsafe(48), uuid.uuid4().hex
            db.execute("INSERT INTO devices(id,owner,name,token_hash,created,expires_at) VALUES (?,?,?,?,?,NULL)",
                       (identifier,row["owner"],row["name"],self.digest(token),time.time()))
            return {"state": "connected", "device_id": identifier, "token": token}

    def authenticate(self, token):
        with self.connect() as db:
            row = db.execute("""SELECT * FROM devices WHERE token_hash=?
                AND revoked IS NULL AND (expires_at IS NULL OR expires_at>?)""",
                (self.digest(token), time.time())).fetchone()
            return dict(row) if row else None

    def get(self, identifier):
        with self.connect() as db:
            row = db.execute("""SELECT * FROM devices WHERE id=?
                AND revoked IS NULL AND (expires_at IS NULL OR expires_at>?)""",
                (identifier, time.time())).fetchone()
            return dict(row) if row else None

    @staticmethod
    def visible_roots(device, roots=None):
        roots = json.loads(device["roots"]) if roots is None else roots
        blocked = set(json.loads(device.get("blocked_roots") or "[]"))
        return [root for root in roots if root["id"] not in blocked]

    def roots(self, identifier, roots):
        with self.connect() as db:
            db.execute("UPDATE devices SET roots=? WHERE id=? AND revoked IS NULL",
                       (json.dumps(roots), identifier))

    def remove_root(self, identifier, root_id, owner):
        """Revoke one root's VM access; never touch the computer filesystem."""
        with self.connect() as db:
            db.execute("BEGIN IMMEDIATE")
            row = db.execute("""SELECT * FROM devices
                WHERE id=? AND owner=? AND revoked IS NULL""",
                (identifier, str(owner))).fetchone()
            if not row or not isinstance(root_id, str):
                return False
            roots = json.loads(row["roots"])
            if not any(root.get("id") == root_id for root in roots):
                return False
            blocked = set(json.loads(row["blocked_roots"] or "[]"))
            blocked.add(root_id)
            db.execute("UPDATE devices SET blocked_roots=? WHERE id=?",
                       (json.dumps(sorted(blocked)), identifier))
            return True

    def revoke(self, identifier, owner):
        with self.connect() as db:
            return db.execute("UPDATE devices SET revoked=? WHERE id=? AND owner=?",
                              (time.time(), identifier, str(owner))).rowcount > 0

    def page(self, owner):
        now = time.time()
        with self.connect() as db:
            rows = db.execute("""SELECT id,name,roots,created,revoked,expires_at,blocked_roots
                FROM devices WHERE owner=? ORDER BY created DESC""", (str(owner),)).fetchall()
            pending = db.execute("""SELECT name,pending_id,created,expires_in_months
                FROM pairing WHERE owner=? AND (expires=0 OR expires>?) ORDER BY created DESC""",
                (str(owner), now)).fetchall()
        items = []
        for row in rows:
            device = dict(row)
            device["roots"] = self.visible_roots(device)
            device.pop("blocked_roots", None)
            device["expired"] = device["expires_at"] is not None and device["expires_at"] <= now
            device["pending"] = False
            items.append(device)
        for row in pending:
            items.append({
                "id": row["pending_id"] or uuid.uuid4().hex,
                "name": row["name"], "created": row["created"] or now,
                "roots": [], "revoked": None, "expires_at": None,
                "expired": False, "pending": True,
                "expires_in_months": row["expires_in_months"]
            })
        return sorted(items, key=lambda item: item["created"], reverse=True)


@dataclass
class Channel:
    socket: object
    roots: dict
    pending: dict = field(default_factory=dict)
    send_lock: asyncio.Lock = field(default_factory=asyncio.Lock)
    seen: float = field(default_factory=time.monotonic)


class LocalBridge:
    def __init__(self, store, sessions, oauth, *, auto_register=False):
        self.store, self.sessions, self.oauth = store, sessions, oauth
        self.channels = {}
        self.auto_register = auto_register

    def register_advertised(self, identifier):
        """Register already authorized roots, never infer or replace a device binding."""
        device = self.store.get(identifier)
        if not self.active(device) or not self.online(identifier):
            return
        channel = self.channels[identifier]
        roots = [r for r in self.store.visible_roots(device) if r["id"] in channel.roots]
        if not roots:
            return
        with self.sessions() as db:
            # Serialize against manual registration and concurrent device-resolve calls.
            from sqlalchemy import text
            db.execute(text("BEGIN IMMEDIATE"))
            existing = {p.root_id for p in db.query(Project).filter_by(storage_kind="device", device_id=identifier)}
            names = {name for (name,) in db.query(Project.name)}
            for root in roots:
                if root["id"] in existing:
                    continue
                base = root["name"].strip()
                if not base:
                    continue
                name = base
                if name in names:
                    suffix = " · " + identifier[:8] + "/" + root["id"][:8]
                    name = base[:100-len(suffix)] + suffix
                    n = 2
                    while name in names:
                        extra = " (" + str(n) + ")"
                        name = base[:100-len(suffix)-len(extra)] + suffix + extra
                        n += 1
                db.add(Project(name=name, path="", storage_kind="device", device_id=identifier, root_id=root["id"]))
                names.add(name)
                existing.add(root["id"])
            db.commit()

    def synchronize_device(self, identifier):
        if not self.auto_register:
            return True
        try:
            self.register_advertised(identifier)
            return True
        except (IntegrityError, OSError, ValueError):
            # Preserve the relay even if registry synchronization is temporarily unavailable.
            return False
        except Exception:
            # Never expose names, paths, tokens or database exception payloads.
            return False

    def online(self, identifier):
        channel = self.channels.get(identifier)
        return bool(channel and time.monotonic() - channel.seen < 45)

    def active(self, device):
        return bool(device and self.oauth.active_subject(device["owner"]))

    async def disconnect(self, identifier, code=1000):
        channel = self.channels.pop(identifier, None)
        if channel:
            for future in channel.pending.values():
                if not future.done():
                    future.set_exception(BridgeError("device_disconnected_result_unknown"))
            try:
                await channel.socket.close(code=code)
            except (RuntimeError, OSError, WebSocketDisconnect):
                pass

    async def websocket(self, socket):
        auth = socket.headers.get("authorization", "")
        token = auth[7:] if auth.startswith("Bearer ") else ""
        device = self.store.authenticate(token) if token else None
        # Browser origins have no reason to connect to this device-only endpoint.
        if socket.headers.get("origin") or not self.active(device):
            log.warning("relay_rejected reason=origin_or_authorization")
            await socket.close(code=1008)
            return
        identifier = device["id"]
        if identifier in self.channels:
            log.warning("relay_rejected reason=duplicate_session")
            await socket.close(code=1008)
            return
        await socket.accept()
        channel = None
        started = time.monotonic()
        reason = "authorization_changed"
        try:
            hello = decode(await asyncio.wait_for(socket.receive_text(), 10))
            if hello.get("type") != "hello" or hello.get("version") != 1 or not isinstance(hello.get("roots"), list):
                raise BridgeError("invalid_message")
            roots = [RootInfo.model_validate(r).model_dump() for r in hello["roots"]]
            if len({r["id"] for r in roots}) != len(roots):
                raise BridgeError("invalid_message")
            latest = self.store.get(identifier)
            if identifier in self.channels or not self.active(latest):
                raise BridgeError("device_not_authorized")
            # Revoked folder shares stay blocked after the Windows client reconnects.
            permitted_roots = self.store.visible_roots(latest, roots)
            channel = Channel(socket, {r["id"]: r for r in permitted_roots})
            self.channels[identifier] = channel
            self.store.roots(identifier, roots)
            synchronized = self.synchronize_device(identifier)
            await socket.send_text(encode({"type": "ready", "version": 1}))
            log.info("relay_connected at=%s", datetime.now(timezone.utc).isoformat())
            while True:
                message = decode(await asyncio.wait_for(socket.receive_text(), 45))
                if not self.active(self.store.get(identifier)):
                    break
                channel.seen = time.monotonic()
                if message.get("type") == "ping":
                    if not synchronized:
                        synchronized = self.synchronize_device(identifier)
                    async with channel.send_lock:
                        await socket.send_text(encode({"type": "pong"}))
                    continue
                if message.get("type") != "result" or message.get("version") != 1:
                    raise BridgeError("invalid_message")
                future = channel.pending.get(message.get("request_id"))
                if future is not None and not future.done():
                    # Only generic errors cross the server; no arbitrary device text in logs.
                    if message.get("ok") is True and isinstance(message.get("result"), dict):
                        future.set_result(message["result"])
                    else:
                        error = message.get("error")
                        allowed = {"device_busy", "local_operation_failed", "conflict", "read_only", "root_unavailable", "path_blocked", "invalid_path", "unsafe_path", "unsupported_file", "local_access_failed", "invalid_arguments", "request_expired", "mutation_indeterminate", "request_id_conflict", "ambiguous_patch", "inventory_limit", "unsupported_operation", "invalid_task", "ignore_policy_unavailable"}
                        allowed.update({"ops_infra_rate_limited", "ops_infra_auth_failed", "ops_infra_timeout",
                                        "ops_infra_busy", "ops_infra_denied", "ops_infra_unknown_tool",
                                        "ops_infra_catalog_invalid", "ops_infra_connection_failed", "ops_infra_call_failed",
                                        "ops_infra_call_failed_result_unknown", "ops_infra_project_not_found",
                                        "ops_infra_approval_unavailable", "ops_infra_approval_payload_too_large",
                                        "ops_infra_requires_updated_desktop"})
                        future.set_exception(BridgeError(error if error in allowed else "local_operation_failed"))
        except asyncio.TimeoutError:
            reason = "heartbeat_or_handshake_timeout"
        except WebSocketDisconnect as exc:
            reason = "websocket_closed_" + str(exc.code)
        except (BridgeError, ValidationError):
            reason = "protocol_rejected"
        except Exception:
            reason = "internal_error"
        finally:
            # Fixed categories only; never exception bodies, tokens or payloads.
            log.info("relay_disconnected at=%s reason=%s duration_s=%.1f",
                     datetime.now(timezone.utc).isoformat(), reason, time.monotonic() - started)
            if self.channels.get(identifier) is channel and channel is not None:
                await self.disconnect(identifier)
            else:
                try:
                    await socket.close()
                except Exception:
                    pass

    async def request(self, project, operation, arguments, subject, can_write=False):
        if operation not in OPERATIONS:
            raise BridgeError("unsupported_operation_for_local_project")
        device = self.store.get(project.device_id)
        if not self.active(device) or str(subject) != device["owner"]:
            raise BridgeError("device_not_authorized")
        channel = self.channels.get(project.device_id)
        if not self.online(project.device_id):
            raise BridgeError("device_offline")
        root = channel.roots.get(project.root_id)
        if root is None:
            raise BridgeError("root_unavailable")
        if operation in WRITES and not (can_write and root["writable"]):
            raise BridgeError("read_only")
        if len(channel.pending) >= 8:
            raise BridgeError("device_busy")
        identifier = uuid.uuid4().hex
        message = Call(request_id=identifier, root_id=project.root_id, operation=operation,
                       arguments=arguments, can_write=can_write)
        future = asyncio.get_running_loop().create_future()
        channel.pending[identifier] = future
        try:
            async with channel.send_lock:
                await asyncio.wait_for(channel.socket.send_text(encode(message.model_dump())), 5)
            result = await future
            if not self.active(self.store.get(project.device_id)):
                raise BridgeError("device_not_authorized")
            return result
        finally:
            channel.pending.pop(identifier, None)
            if not future.done():
                future.cancel()

    async def body(self, request):
        raw = bytearray()
        async for chunk in request.stream():
            raw.extend(chunk)
            if len(raw) > MAX_MESSAGE:
                raise BridgeError("message_too_large")
        return decode(raw.decode("utf-8"))

    async def manage(self, request):
        headers = {"Cache-Control": "no-store"}
        try:
            if request.url.path == "/api/local/claim":
                body = await self.body(request)
                code = body.get("code")
                if not isinstance(code, str) or not 20 <= len(code) <= 100:
                    raise BridgeError("pairing_invalid_or_expired")
                return JSONResponse(self.store.claim(code), headers=headers)
            user = self.oauth.current_user(request)
            if not user or user.role != "root":
                return JSONResponse({"detail": "root_session_required"}, 403, headers=headers)
            csrf = self.oauth.management_csrf(request, user)
            if request.method == "GET":
                items = self.store.page(user.id)
                for item in items:
                    item["online"] = (not item["pending"] and not item["expired"] and
                                      item["revoked"] is None and self.online(item["id"]))
                active = [i for i in items if not i["pending"] and not i["expired"] and i["revoked"] is None]
                allowed = {(i["id"], root["id"]) for i in active for root in i["roots"]}
                ids = [i["id"] for i in active]
                with self.sessions() as db:
                    projects = [{"id": p.id, "name": p.name, "device_id": p.device_id, "root_id": p.root_id}
                                for p in db.query(Project).filter(Project.storage_kind == "device", Project.device_id.in_(ids))
                                if (p.device_id, p.root_id) in allowed]
                return JSONResponse({"devices": items, "projects": projects, "csrf_token": csrf,
                                     "auto_register": self.auto_register}, headers=headers)
            if not hmac.compare_digest(request.headers.get("x-csrf-token", ""), csrf):
                return JSONResponse({"detail": "csrf_invalid"}, 403, headers=headers)
            body = await self.body(request)
            action = request.path_params["action"]
            if action == "pair":
                name = body.get("name", "")
                # Legacy API callers without a selected policy keep the previous non-expiring behavior.
                months = body.get("expires_in_months", None)
                if not isinstance(name, str) or not 1 <= len(name.strip()) <= 100:
                    raise BridgeError("invalid_name")
                if (months is not None and (type(months) is not int or months not in (1, 3, 9))):
                    raise BridgeError("invalid_expiry")
                code = self.store.pair(user.id, name.strip(), months)
                return JSONResponse({"code": code, "expires_in": None, "expires_in_months": months}, headers=headers)
            if action == "revoke":
                if not self.store.revoke(body.get("device_id"), user.id):
                    raise BridgeError("device_not_authorized")
                await self.disconnect(body["device_id"], 1008)
                return JSONResponse({"status": "revoked"}, headers=headers)
            if action == "remove-root":
                device = self.store.get(body.get("device_id"))
                if not device or device["owner"] != str(user.id):
                    raise BridgeError("device_not_authorized")
                root_id = body.get("root_id")
                if not self.store.remove_root(device["id"], root_id, user.id):
                    raise BridgeError("root_unavailable")
                channel = self.channels.get(device["id"])
                if channel:
                    channel.roots.pop(root_id, None)
                return JSONResponse({"status": "removed"}, headers=headers)
            if action == "bind":
                device = self.store.get(body.get("device_id"))
                if not device or device["owner"] != str(user.id):
                    raise BridgeError("device_not_authorized")
                root = next((r for r in self.store.visible_roots(device) if r["id"] == body.get("root_id")), None)
                name = body.get("name", "")
                if root is None or not isinstance(name, str) or not 1 <= len(name.strip()) <= 100:
                    raise BridgeError("invalid_project")
                with self.sessions() as db:
                    existing = db.query(Project).filter_by(device_id=device["id"], root_id=root["id"]).first()
                    if existing:
                        return JSONResponse({"project_id": existing.id}, headers=headers)
                    project = Project(name=name.strip(), path="", storage_kind="device", device_id=device["id"], root_id=root["id"])
                    db.add(project)
                    db.commit()
                    return JSONResponse({"project_id": project.id}, headers=headers)
            if action == "bind-many":
                device = self.store.get(body.get("device_id"))
                if not device or device["owner"] != str(user.id):
                    raise BridgeError("device_not_authorized")
                selections = body.get("projects")
                if not isinstance(selections, list) or not 1 <= len(selections) <= 100:
                    raise BridgeError("invalid_project")
                roots = {r["id"] for r in self.store.visible_roots(device)}
                seen, validated = set(), []
                for selection in selections:
                    if not isinstance(selection, dict):
                        raise BridgeError("invalid_project")
                    root_id, name = selection.get("root_id"), selection.get("name")
                    if not isinstance(root_id, str) or root_id not in roots or root_id in seen or not isinstance(name, str) or not 1 <= len(name.strip()) <= 100:
                        raise BridgeError("invalid_project")
                    seen.add(root_id)
                    validated.append((root_id, name.strip()))
                # Atomic batch: a conflicting name never leaves partial additions.
                with self.sessions() as db:
                    items = []
                    for root_id, name in validated:
                        project = db.query(Project).filter_by(device_id=device["id"], root_id=root_id).first()
                        if project is None:
                            if db.query(Project).filter_by(name=name).first():
                                raise BridgeError("project_name_exists")
                            project = Project(name=name, path="", storage_kind="device", device_id=device["id"], root_id=root_id)
                            db.add(project)
                            db.flush()
                        items.append({"id": project.id, "name": project.name, "root_id": root_id})
                    db.commit()
                return JSONResponse({"projects": items}, headers=headers)
            if action == "call":
                identifier = body.get("project_id")
                if type(identifier) is not int or not isinstance(body.get("arguments", {}), dict):
                    raise BridgeError("invalid_request")
                with self.sessions() as db:
                    project = db.get(Project, identifier)
                    if not project or project.storage_kind != "device":
                        raise BridgeError("invalid_project")
                    result = await self.request(project, body.get("operation"), body.get("arguments", {}), str(user.id), can_write=True)
                return JSONResponse(result, headers=headers)
            raise BridgeError("unsupported_operation")
        except BridgeError as exc:
            return JSONResponse({"detail": str(exc)}, 400, headers=headers)
        except (ValidationError, ValueError, TypeError, IntegrityError):
            return JSONResponse({"detail": "invalid_request_or_duplicate_project"}, 400, headers=headers)

    async def device_status(self, request):
        auth = request.headers.get("authorization", "")
        device = self.store.authenticate(auth[7:]) if auth.startswith("Bearer ") else None
        if not self.active(device):
            return JSONResponse({"detail": "device_not_authorized"}, 401, headers={"Cache-Control": "no-store"})
        return JSONResponse({"online": self.online(device["id"])}, headers={"Cache-Control": "no-store"})

    async def enrollment_api(self, request):
        headers = {"Cache-Control": "no-store", "Referrer-Policy": "no-referrer"}
        try:
            raw = bytearray()
            async for chunk in request.stream():
                raw.extend(chunk)
                if len(raw) > 4096:
                    raise BridgeError("invalid_request")
            body = json.loads(raw)
            if not isinstance(body, dict):
                raise BridgeError("invalid_request")
            if request.url.path.endswith("/begin") and set(body) == {"name"}:
                return JSONResponse(self.store.begin_enrollment(body["name"]), headers=headers)
            if request.url.path.endswith(("/poll", "/cancel")) and set(body) == {"ticket", "proof"}:
                result = self.store.poll_enrollment(body["ticket"], body["proof"], self.oauth.active_subject,
                                                    cancel=request.url.path.endswith("/cancel"))
                return JSONResponse(result, headers=headers)
            raise BridgeError("invalid_request")
        except (ValueError, TypeError, BridgeError):
            return JSONResponse({"detail": "enrollment_unavailable"}, 400, headers=headers)

    async def enrollment_consent(self, request):
        headers = {"Cache-Control": "no-store", "Referrer-Policy": "no-referrer",
                   "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
                   "X-Frame-Options": "DENY"}
        ticket = request.query_params.get("ticket", "")
        pending = self.store.enrollment(ticket)
        if not pending or pending["state"] != "pending":
            return HTMLResponse("Solicitação indisponível. Retorne ao Okestre Desktop.", 400, headers=headers)
        user = self.oauth.current_user(request)
        if not user:
            return RedirectResponse("/login?" + urlencode({"next": "/device-enrollment?" + urlencode({"ticket": ticket})}), 303, headers=headers)
        if user.role != "root" or not self.oauth.active_subject(str(user.id)):
            return HTMLResponse("Conta sem autorização.", 403, headers=headers)
        csrf = self.oauth.management_csrf(request, user)
        # Bind the form to this exact enrollment, not just the browser session.
        signature = hmac.new(csrf.encode(), ticket.encode(), hashlib.sha256).hexdigest()
        if request.method == "POST":
            raw = bytearray()
            async for chunk in request.stream():
                raw.extend(chunk)
                if len(raw) > 4096:
                    return HTMLResponse("Solicitação inválida.", 400, headers=headers)
            from urllib.parse import parse_qs
            try:
                form = parse_qs(raw.decode("utf-8"), max_num_fields=4)
            except (ValueError, UnicodeError):
                return HTMLResponse("Solicitação inválida.", 400, headers=headers)
            if not hmac.compare_digest(form.get("csrf", [""])[0], signature):
                return HTMLResponse("Autorização inválida.", 403, headers=headers)
            decision = form.get("decision", [""])[0]
            if decision not in ("allow", "deny") or not self.store.approve_enrollment(ticket, user.id, decision):
                return HTMLResponse("Solicitação indisponível.", 400, headers=headers)
            return HTMLResponse("<!doctype html><html lang='pt-BR'><meta charset='utf-8'><title>Okestre Connect</title><h1>" +
                                ("Computador autorizado" if decision == "allow" else "Conexão cancelada") +
                                "</h1><p>Retorne ao Okestre Desktop. Você pode fechar esta aba.</p></html>", headers=headers)
        name = html.escape(pending["name"])
        account = html.escape(getattr(user, "email", str(user.id)))
        verification = ticket[-8:].upper()
        return HTMLResponse(f"""<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Autorizar computador · Okestre</title>
<style>body{{font:15px system-ui;background:#111;color:#eee;margin:0;padding:24px}}main{{max-width:480px;margin:8vh auto;border:1px solid #444;padding:28px;border-radius:16px}}p{{line-height:1.6;overflow-wrap:anywhere}}button{{padding:12px 20px;margin:8px 8px 0 0;cursor:pointer}}code{{font-size:20px;letter-spacing:2px}}</style>
<main><small>OKESTRE CONNECT</small><h1>Autorizar este computador</h1><p>Conta: <strong>{account}</strong><br>Computador: <strong>{name}</strong></p>
<p>Confira se o identificador abaixo coincide com o exibido no Okestre Desktop que você acabou de abrir.</p><p><code>{verification}</code></p>
<p>O dispositivo permanece conectado até ser revogado. Nenhum projeto é compartilhado automaticamente por esta autorização; configure as permissões no Desktop. Não autorize uma solicitação que você não iniciou.</p>
<form method="post"><input type="hidden" name="csrf" value="{signature}"><button name="decision" value="deny">Cancelar</button><button name="decision" value="allow">Autorizar computador</button></form></main></html>""", headers=headers)

    def routes(self, page_response=None):
        async def page(request):
            user = self.oauth.current_user(request)
            if not user or user.role != "root":
                return JSONResponse({"detail": "root_session_required"}, 403)
            if page_response is not None:
                return page_response()
            return FileResponse(Path(__file__).parent / "static" / "local-devices.html", headers={"Cache-Control": "no-store"})
        return [Route("/device-enrollment", self.enrollment_consent, methods=["GET", "POST"]),
                Route("/api/local/enrollment/begin", self.enrollment_api, methods=["POST"]),
                Route("/api/local/enrollment/poll", self.enrollment_api, methods=["POST"]),
                Route("/api/local/enrollment/cancel", self.enrollment_api, methods=["POST"]),
                Route("/api/local/status", self.device_status), Route("/connect-device", page), Route("/local-devices", page), Route("/api/local/devices", self.manage),
                Route("/api/local/claim", self.manage, methods=["POST"]),
                Route("/api/local/{action}", self.manage, methods=["POST"]),
                WebSocketRoute("/api/local/connect", self.websocket)]
