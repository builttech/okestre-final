"""Outbound WSS connection; heartbeat and bounded reconnect, no remote shell."""
import asyncio
import random
import threading
import time
import ssl
import socket
import logging

from websockets.asyncio.client import connect

from .config import server_url
from .executor import Executor
from .protocol import BridgeError, MAX_MESSAGE, encode, decode

log = logging.getLogger(__name__)
log.setLevel(logging.INFO)


def connection_settings(settings):
    """Only authentication and effective access policy require a new session."""
    return {key: settings.get(key) for key in ("server", "token", "device_id", "paused", "roots")}


def failure_reason(error):
    # Never include exception messages, URLs, headers or websocket reason text.
    status = getattr(getattr(error, "response", None), "status_code", None)
    if isinstance(status, int):
        return "http_" + str(status)
    if isinstance(error, ssl.SSLError):
        return "tls_error"
    if isinstance(error, socket.gaierror):
        return "dns_error"
    if isinstance(error, TimeoutError):
        return "timeout"
    return "transport_error"


def connection_failure(error):
    """Only fixed, credential-free diagnostics may reach the renderer."""
    status = getattr(getattr(error, "response", None), "status_code", None)
    if status in (401, 403):
        return "Conexão recusada pelo Connect. Verifique a autorização ou conecte novamente sua conta."
    if isinstance(error, ssl.SSLError):
        return "Não foi possível validar o certificado do Connect. Confira o endereço e o relógio do computador."
    if isinstance(error, socket.gaierror):
        return "Servidor Connect não encontrado. Confira a internet e o endereço configurado."
    if isinstance(error, TimeoutError):
        return "O Connect não respondeu a tempo. Tentando reconectar automaticamente."
    if status in (502, 503, 504):
        return "Connect temporariamente indisponível. Tentando reconectar automaticamente."
    return "Conexão interrompida. Tentando reconectar automaticamente."


class Agent:
    def __init__(self, config, status=None):
        self.config = config
        self.stopping = threading.Event()
        self.status = status or (lambda message: None)
        self.executor = Executor({}, config.home)
        self.connected_since = None
        self.end_reason = None

    async def session(self, settings, version=None):
        base = server_url(settings["server"])
        url = ("wss" if base.startswith("https:") else "ws") + base[base.index(":"):] + "/api/local/connect"
        roots = settings.get("roots", {})
        self.executor.roots = roots
        version = self.config.file.stat().st_mtime_ns if version is None else version
        expected = connection_settings(settings)
        def changed():
            return connection_settings(self.config.load()) != expected
        if changed():
            self.end_reason = "configuration_changed"
            return
        async with connect(url, additional_headers={"Authorization": "Bearer " + settings["token"]},
                           max_size=MAX_MESSAGE, max_queue=8, open_timeout=15, close_timeout=3,
                           ping_interval=15, ping_timeout=20, compression=None) as socket:
            lock = asyncio.Lock()
            async def send(message):
                async with lock:
                    await socket.send(encode(message))
            await send({"type": "hello", "version": 1, "roots": [
                {"id": identifier, "name": root["name"], "writable": root.get("writable", False)}
                for identifier, root in roots.items() if not root.get("paused", False)]})
            ready = decode(await asyncio.wait_for(socket.recv(), 10))
            if ready.get("type") != "ready" or ready.get("version") != 1:
                raise BridgeError("invalid_handshake")
            self.status("Conectado")
            self.connected_since = time.monotonic()
            log.info("relay_connected at=%s", time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()))
            async def heartbeat():
                ticks = 0
                while True:
                    await asyncio.sleep(1)
                    if self.stopping.is_set() or changed():
                        self.end_reason = "stopped" if self.stopping.is_set() else "configuration_changed"
                        await socket.close()
                        return
                    ticks += 1
                    if ticks % 15 == 0:
                        await send({"type": "ping"})
            async def watched_heartbeat():
                try:
                    await heartbeat()
                except Exception as exc:
                    self.end_reason = "heartbeat_" + failure_reason(exc)
                    self.status(connection_failure(exc))
                    await socket.close()
            beat = asyncio.create_task(watched_heartbeat())
            try:
                async for raw in socket:
                    message = decode(raw)
                    if message.get("type") == "pong":
                        continue
                    if message.get("type") != "call":
                        raise BridgeError("invalid_message")
                    response = {"type": "result", "version": 1, "request_id": message.get("request_id")}
                    try:
                        # Recheck local pause/config changes before accepting any new operation.
                        if changed() or self.stopping.is_set():
                            raise BridgeError("root_unavailable")
                        result = await asyncio.to_thread(self.executor.dispatch, message)
                        response.update(ok=True, result=result)
                    except BridgeError as exc:
                        response.update(ok=False, error=str(exc))
                    except Exception:
                        response.update(ok=False, error="local_operation_failed")
                    await send(response)
            finally:
                await asyncio.to_thread(self.executor.terminal.close)
                beat.cancel()
                await asyncio.gather(beat, return_exceptions=True)

    async def run(self):
        delay = 1
        while not self.stopping.is_set():
            self.connected_since = None
            self.end_reason = None
            settings = None
            try:
                version = self.config.file.stat().st_mtime_ns if self.config.file.exists() else None
                settings = self.config.load()
                latest = self.config.file.stat().st_mtime_ns if self.config.file.exists() else None
                if latest != version:
                    continue
                if not settings.get("token") or settings.get("paused"):
                    self.status("Pausado" if settings.get("paused") else "Configure o pareamento")
                    await asyncio.sleep(1)
                    continue
                await self.session(settings, version)
            except Exception as exc:
                self.end_reason = self.end_reason or failure_reason(exc)
                self.status(connection_failure(exc))
            duration = time.monotonic() - self.connected_since if self.connected_since is not None else 0
            if duration >= 30:
                delay = 1
            reason = self.end_reason or "remote_closed"
            log.info("relay_disconnected at=%s reason=%s duration_s=%.1f retry_s=%s",
                     time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), reason, duration, delay)
            if self.stopping.is_set():
                break
            if self.end_reason is None or reason == "configuration_changed":
                self.status("Desconectado — tentando reconectar automaticamente")
            if reason == "configuration_changed":
                delay = 1
                continue
            for _ in range(int((delay + random.random()) * 5)):
                if self.stopping.is_set():
                    break
                await asyncio.sleep(.2)
                try:
                    if settings is not None and connection_settings(self.config.load()) != connection_settings(settings):
                        delay = 1
                        break
                except (OSError, ValueError):
                    pass
            delay = min(30, delay * 2)
        self.status("Encerrado")
