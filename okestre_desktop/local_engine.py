"""Embedded local relay and persistent workspace sharing policy.

The old agent and the embedded agent use the same protected config and
single-instance lock. No inbound port, additional credential or separate UI.
"""
import asyncio
import os
import threading
import time
import uuid
from pathlib import Path

from okestre_local.client import Agent
from okestre_local.paths import SafeRoot
from .chatgpt_work import request_work, WorkConnectionError
from .enrollment import DesktopEnrollment


def folder_key(path):
    return os.path.normcase(os.path.abspath(path))


class LocalEngine:
    def __init__(self, config, projects, *, desktop_home, relay_factory=Agent, resolve=request_work):
        self.config, self.projects = config, projects
        self.desktop_home = Path(desktop_home).resolve()
        self.relay_factory, self.resolve = relay_factory, resolve
        self.lock = threading.RLock()
        self.stop = threading.Event()
        self.thread = None
        self.sync_status = "Aguardando sincronização"
        self.owned = False
        self.status = "Aguardando inicialização"
        self.bound = {}
        self.errors = {}
        self.enrollment = DesktopEnrollment(config)

    def start(self):
        if self.thread is None:
            self.thread = threading.Thread(target=self._run, name="okestre-local-engine", daemon=True)
            self.thread.start()

    def close(self):
        self.stop.set()
        if self.thread:
            self.thread.join(8)

    def _run(self):
        while not self.stop.is_set():
            try:
                with self.config.single_instance():
                    self.owned = True
                    asyncio.run(self._serve())
            except (OSError, RuntimeError):
                self.status = "Agente anterior em execução ou indisponível"
            except Exception:
                self.status = "Serviço local indisponível"
            finally:
                self.owned = False
            self.stop.wait(2)
        self.status = "Encerrado"

    async def _serve(self):
        relay = self.relay_factory(self.config, self._status)
        if getattr(self, 'ops_handler', None) is not None:
            relay.executor.ops_handler = self.ops_handler
        task = asyncio.create_task(relay.run())
        sync = asyncio.create_task(self._sync_loop())
        try:
            while not self.stop.is_set() and not task.done():
                await asyncio.sleep(.2)
        finally:
            relay.stopping.set()
            sync.cancel()
            await asyncio.gather(sync, return_exceptions=True)
            try:
                await asyncio.wait_for(task, 5)
            except asyncio.TimeoutError:
                task.cancel()
                await asyncio.gather(task, return_exceptions=True)

    def _status(self, status):
        self.status = status

    async def _sync_loop(self):
        while not self.stop.is_set():
            try:
                await asyncio.to_thread(self.reconcile)
                if self.status == "Conectado":
                    await asyncio.to_thread(self.bind_one)
            except Exception:
                # Relay reconnects independently; local workspace remains usable.
                self.sync_status = "Sincronização indisponível; verifique a configuração."
            else:
                self.sync_status = "Sincronização ativa"
            await asyncio.sleep(2)

    def _require_owner(self):
        if not self.owned or self.stop.is_set():
            raise ValueError("Encerre o agente anterior uma única vez para o Desktop assumir a conexão.")

    def _catalog(self):
        return {folder_key(p["path"]): p for p in self.projects() if p.get("path") and Path(p["path"]).is_absolute()}

    def _safe(self, path):
        root = Path(os.path.abspath(path))
        if not root.is_dir() or root == Path(root.anchor) or root == Path.home() or self.desktop_home.is_relative_to(root) or root.is_relative_to(self.desktop_home) or self.config.home.is_relative_to(root) or root.is_relative_to(self.config.home):
            raise ValueError("Pasta ampla ou privada não pode ser compartilhada.")
        with SafeRoot(root).parent("probe"):
            pass
        return root

    def _ledger(self, data):
        ledger = data.setdefault("desktop_shares", {})
        for ident, root in data.get("roots", {}).items():
            ledger.setdefault(folder_key(root["path"]), ident)
        return ledger

    def _add(self, data, path, name, mode):
        root = self._safe(path)
        key = folder_key(root)
        if not name.strip() or len(name.strip()) > 100:
            raise ValueError("Nome de projeto inválido.")
        # A second overlapping share could bypass a project-level denial.
        for item in data.get("roots", {}).values():
            other = Path(os.path.abspath(item["path"]))
            if root.is_relative_to(other) or other.is_relative_to(root):
                raise ValueError("Pasta sobreposta a outro compartilhamento.")
        identifier = uuid.uuid4().hex
        data.setdefault("roots", {})[identifier] = {"path": str(root), "name": name.strip(),
            "writable": mode == "write", "desktop_managed": True}
        data["desktop_shares"][key] = identifier

    def reconcile(self):
        with self.lock:
            if not self.owned or self.stop.is_set():
                return
            data = self.config.load()
            if not data.get("token") or data.get("paused"):
                return
            import copy
            before = copy.deepcopy(data)
            catalog = self._catalog()
            ledger = self._ledger(data)
            # Removed workspace projects lose managed access, without deleting files.
            for root in data.get("roots", {}).values():
                if root.get("desktop_managed") and folder_key(root["path"]) not in catalog:
                    root["paused"] = True
            mode = data.get("desktop_auto_share", "off")
            if mode in ("read", "write"):
                for key, project in catalog.items():
                    if key in ledger:
                        continue  # Never recreate a removed or paused share.
                    try:
                        self._add(data, project["path"], project["name"], mode)
                        self.errors.pop(key, None)
                    except (ValueError, OSError, RuntimeError):
                        self.errors[key] = "Pasta não elegível para compartilhamento automático."
            if data != before:
                self.config.save(data)

    def bind_one(self):
        # No requests are submitted here. Only existing device-scoped resolution.
        with self.lock:
            if not self.owned or self.stop.is_set():
                return
            data = self.config.load()
            if not data.get("token") or data.get("paused"):
                return
            now = time.monotonic()
            catalog = self._catalog()
            identity = data.get("device_id")
            candidates = [(folder_key(root["path"]), root) for root in data.get("roots", {}).values()
                          if not root.get("paused") and folder_key(root["path"]) in catalog]
            target = next(((key, root) for key, root in candidates
                           if self.bound.get((identity, key), {}).get("next", 0) <= now), None)
            if target is None:
                return
            key, root = target
        try:
            status = self.resolve(data, root["path"], {"action": "status"})
            result = {"remote_id": status["project_id"], "subscribed": status["subscribed"],
                      "subscription_scope": status.get("subscription_scope", "project" if status["subscribed"] else "none"),
                      "device_events_version": status.get("device_events_version", 0),
                      "subscription_expires_at": status.get("subscription_expires_at"),
                      "message": "Vinculado", "next": now + 30}
        except WorkConnectionError as exc:
            result = {"message": str(exc), "next": now + 30}
        except (ValueError, OSError, KeyError, TypeError):
            result = {"message": "Vínculo pendente; verifique a autorização no Connect.", "next": now + 30}
        with self.lock:
            current = self.config.load()
            if current.get('device_id') == identity and not current.get('paused') and any(item == root for item in current.get('roots', {}).values()):
                self.bound[(identity, key)] = result

    def policy(self, mode):
        if mode not in ("off", "read", "write"):
            raise ValueError("Política inválida.")
        with self.lock:
            self._require_owner()
            data = self.config.load()
            if not data.get("token"):
                raise ValueError("Conecte a conta antes de configurar a política.")
            self._ledger(data)
            data["desktop_auto_share"] = mode
            self.config.save(data)
        self.reconcile()

    def permission(self, project_id, mode):
        if mode not in ("off", "read", "write"):
            raise ValueError("Permissão inválida.")
        with self.lock:
            self._require_owner()
            data = self.config.load()

            if not data.get("token"):
                raise ValueError("Conecte a conta antes de autorizar projetos.")
            project = next((p for p in self.projects() if p["id"] == project_id), None)
            if project is None:
                raise ValueError("Projeto indisponível.")
            key = folder_key(project["path"])
            ledger = self._ledger(data)
            matching = [(identifier, item) for identifier, item in data.get("roots", {}).items() if folder_key(item["path"]) == key]
            if len(matching) > 1:
                raise ValueError("Compartilhamentos duplicados; reconcilie as autorizações existentes.")
            root = matching[0][1] if matching else None
            if root is not None:
                if mode == "off":
                    root["paused"] = True
                else:
                    self._safe(project["path"])
                    root["paused"] = False
                    root["writable"] = mode == "write"
                root["desktop_managed"] = True
            elif mode == "off":
                ledger.setdefault(key, None)
            elif key in ledger and ledger[key] is not None:
                raise ValueError("Compartilhamento removido. Reconcilie a autorização original; não será recriada automaticamente.")
            else:
                self._add(data, project["path"], project["name"], mode)
            self.config.save(data)
            self.errors.pop(key, None)
            self.bound.pop((data.get("device_id"), key), None)

    def pause(self, paused):
        if type(paused) is not bool:
            raise ValueError("Estado inválido.")
        with self.lock:
            self._require_owner()
            data = self.config.load()
            data["paused"] = paused
            self.config.save(data)

    def enrollment_action(self, verb, server=None):
        with self.lock:
            self._require_owner()
            if verb == "begin":
                return self.enrollment.begin(server)
            if verb == "reconnect":
                return self.enrollment.begin(self.config.load().get("server"), reconnect=True)
            if verb == "poll":
                return self.enrollment.poll()
            if verb == "cancel":
                return self.enrollment.cancel()
            raise ValueError("Ação de conexão inválida.")

    def pair(self, server, code):
        with self.lock:
            self._require_owner()
            if self.config.load().get("token"):
                raise ValueError("O dispositivo já está pareado. A conexão existente foi preservada.")
            self.enrollment.cancel()
            self.config.pair(server, code)

    def snapshot(self):
        with self.lock:
            data = self.config.load()
            roots = {folder_key(root["path"]): root for root in data.get("roots", {}).values()}
            projects = []
            for key, project in self._catalog().items():
                root = roots.get(key)
                info = self.bound.get((data.get("device_id"), key), {})
                projects.append({**project, "permission": "off" if not root or root.get("paused") else "write" if root.get("writable") else "read",
                                 "remote_id": info.get("remote_id") if root and not root.get("paused") else None,
                                 "subscribed": info.get("subscribed") if root and not root.get("paused") else False,
                                 "subscription_scope": info.get("subscription_scope") if root and not root.get("paused") else "none",
                                 "device_events_version": info.get("device_events_version", 0),
                                 "subscription_expires_at": info.get("subscription_expires_at"),
                                 "sync": self.errors.get(key) or info.get("message", "Aguardando sincronização") if root and not root.get("paused") else "Não compartilhado"})
            return {"integrated": True, "owned": self.owned, "status": self.status,
                    "paired": bool(data.get("token")), "paused": bool(data.get("paused")),
                    "server": data.get("server", ""), "policy": data.get("desktop_auto_share", "off"),
                    "sync_status": self.sync_status, "device_id": data.get("device_id"),
                    "enrollment": self.enrollment.public(),
                    "projects": projects}
