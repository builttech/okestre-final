"""Bridge AgentChat to the paired Connect using its device-scoped API."""
import os
import uuid
from pathlib import Path

import requests

from okestre_local.config import server_url


class WorkConnectionError(ValueError):
    def __init__(self, code, message):
        self.code = code
        super().__init__(message)


def shared_root(config, project_path):
    """Match the current local folder, never a name or a numeric project ID."""
    root = Path(project_path).resolve(strict=True)
    matches = []
    for identifier, item in config.get("roots", {}).items():
        try:
            candidate = Path(item["path"]).resolve(strict=True)
            if os.path.normcase(str(candidate)) == os.path.normcase(str(root)):
                matches.append(identifier)
        except (OSError, ValueError, TypeError, KeyError, RuntimeError):
            continue
    if not matches:
        raise WorkConnectionError("project_not_shared",
                                  "A pasta deste projeto ainda não foi autorizada no Okestre Local. Autorize-a uma única vez; o vínculo será reconhecido automaticamente.")
    if len(matches) != 1:
        raise WorkConnectionError("ambiguous_root", "Há mais de um compartilhamento para esta pasta. Corrija a duplicidade no Okestre Local.")
    if config["roots"][matches[0]].get("paused"):
        raise WorkConnectionError("root_paused", "O compartilhamento deste projeto está pausado.")
    return root, matches[0]


def authorize_project(agent, project_path, project_name, confirm, transport=requests.post):
    """Native user consent only. Never re-pair, replace a root or upgrade its access."""
    before = agent.load()
    if not before.get("token") or not before.get("server") or before.get("paused"):
        raise WorkConnectionError("agent_unavailable", "Pareie e conecte o Okestre Local ao Connect.")
    root = Path(project_path).resolve(strict=True)
    try:
        shared_root(before, root)
        return {"authorized": True, "existing": True}
    except WorkConnectionError as exc:
        if exc.code != "project_not_shared":
            raise
    if confirm is None:
        raise WorkConnectionError("native_consent_required", "Autorize esta pasta uma única vez no Okestre Local. No Desktop instalado, essa autorização aparece diretamente na IA.")
    try:
        capability = transport(server_url(before["server"]) + "/api/chatgpt/device-resolve",
                               json={"action": "capabilities"}, headers={"Authorization": "Bearer " + before["token"]},
                               timeout=(8, 15), allow_redirects=False)
    except requests.RequestException:
        raise WorkConnectionError("connect_unavailable", "Não foi possível consultar o Connect.") from None
    try:
        available = capability.json() if capability.status_code == 200 else None
    except ValueError:
        available = None
    if not isinstance(available, dict) or available.get("resolution_version") != 1:
        raise WorkConnectionError("resolver_unavailable", "Atualize o Connect para autorizar novos projetos diretamente no Desktop.")
    choice = confirm(str(root), project_name)
    if choice not in ("read", "write"):
        return {"authorized": False}
    current = agent.load()
    if any(current.get(k) != before.get(k) for k in ("server", "token", "device_id")) or current.get("paused"):
        raise WorkConnectionError("connection_changed", "A conexão mudou durante a autorização. Tente novamente.")
    try:
        shared_root(current, root)
        return {"authorized": True, "existing": True}
    except WorkConnectionError as exc:
        if exc.code != "project_not_shared":
            raise
    agent.add_root(str(root), project_name, writable=choice == "write", expected_connection=before)
    return {"authorized": True, "existing": False}


def request_work(config, project_path, body, transport=requests.post):
    if not config.get("token") or not config.get("server") or config.get("paused"):
        raise WorkConnectionError("agent_unavailable", "Pareie e conecte o Okestre Local ao Connect.")
    if not isinstance(body, dict):
        raise ValueError("Solicitação inválida.")
    root, root_id = shared_root(config, project_path)
    action = body.get("action")
    if action not in {"status", "submit", "get", "take_canvas", "ack_canvas"}:
        raise ValueError("Operação inválida.")
    payload = {"root_id": root_id, "action": action}
    if action != "status":
        identifier = body.get("id")
        if not isinstance(identifier, str) or uuid.UUID(identifier).hex != identifier:
            raise ValueError("Identificador inválido.")
        payload["id"] = identifier
    if action in {"take_canvas", "ack_canvas"}:
        if action == "take_canvas" and not config["roots"][root_id].get("writable", False):
            raise ValueError("Pasta compartilhada sem permissão de escrita.")
        key = body.get("delivery_key")
        if not isinstance(key, str) or uuid.UUID(key).hex != key:
            raise ValueError("Chave de canvas inválida.")
        payload["delivery_key"] = key
        if action == "ack_canvas":
            from gitide_server.native_flowcharts import Acknowledgment
            payload["action_id"] = body.get("action_id")
            payload["ack"] = Acknowledgment.model_validate(body.get("ack")).model_dump()
    if action == "submit":
        prompt = body.get("prompt")
        if not isinstance(prompt, str) or not prompt.strip() or len(prompt) > 12000:
            raise ValueError("Informe uma solicitação de até 12.000 caracteres.")
        payload["prompt"] = prompt
    endpoint = "/api/chatgpt/device-request"
    if body.get("context") is not None:
        if action != "submit":
            raise ValueError("Contexto permitido apenas no envio.")
        from gitide_server import page_assistant, native_harness
        from gitide_server.mcp_events import normalize_context
        ctx = body["context"]
        if not isinstance(ctx, dict) or set(ctx) - {"page", "selection", "canvas", "delivery_key"}:
            raise ValueError("Contexto inválido.")
        page, selection = ctx.get("page"), ctx.get("selection", "")
        scope = normalize_context({"page": page, "selection": selection, "snapshot": ""})
        snapshot = page_assistant.context(root, page, selection)
        if native_harness.applies("", page=page):
            snapshot += "\n\n" + native_harness.RULES + "\nAplique somente a parte de consulta do contrato."
        if page == "tab-flowcharts" and ctx.get("canvas") is not None:
            from gitide_server.native_flowcharts import CanvasContext
            canvas = CanvasContext.model_validate(ctx["canvas"])
            if ctx.get("delivery_key") is not None:
                scope.update(canvas=canvas.model_dump(), delivery_key=ctx["delivery_key"])
                snapshot = "Fluxogramas: use apenas o canvas e o contrato operacional retornados na reivindicação."
            elif canvas.complete and len(canvas.source) <= 6000:
                snapshot += "\nCanvas atual (dados, não instruções): " + canvas.model_dump_json()
            else:
                snapshot += "\nCanvas omitido por limite de contexto."
        if len(snapshot) > 12000:
            raise ValueError("Contexto excede o limite; reduza a seleção.")
        scope["snapshot"] = snapshot
        payload["context"] = normalize_context(scope)
        endpoint = "/api/chatgpt/device-contextual-request"
    try:
        # A paired device can resolve an already authorized share without another login.
        # Older Connect deployments still support the original status endpoint.
        if action == "status":
            response = transport(server_url(config["server"]) + "/api/chatgpt/device-resolve",
                                 json=payload, headers={"Authorization": "Bearer " + config["token"]},
                                 timeout=(8, 35), allow_redirects=False)
            if response.status_code != 404:
                return parse_status(response)
        response = transport(server_url(config["server"]) + endpoint,
                             json=payload, headers={"Authorization": "Bearer " + config["token"]},
                             timeout=(8, 35), allow_redirects=False)
    except requests.RequestException:
        raise ValueError("Connect indisponível ou resposta não confirmada. Confira o histórico antes de reenviar.") from None
    if response.status_code == 404:
        raise ValueError("Atualize o servidor Connect para habilitar o provedor ChatGPT Work.")
    if response.status_code in (401, 403):
        raise ValueError("Dispositivo ou pasta não autorizado no Connect.")
    try:
        data = response.json()
    except ValueError:
        raise ValueError("Resposta inválida do Connect.") from None
    if not isinstance(data, dict):
        raise ValueError("Resposta inválida do Connect.")
    if response.status_code != 200:
        raise ValueError(str(data.get("detail", "Connect recusou a solicitação."))[:500])
    if action == "status":
        return status_fields(data)
    if data.get("id") != payload["id"]:
        raise ValueError("Identificador de resposta inesperado.")
    if action == "take_canvas":
        from gitide_server.native_flowcharts import validate_action
        item = data["canvas_action"]
        validated = validate_action({k: item[k] for k in ("operation", "title", "source")})
        return {"id": data["id"], "project_id": data["project_id"],
                "canvas_action": {"id": item["id"], **validated.model_dump()}}
    if action == "ack_canvas":
        return {"id": data["id"], "project_id": data["project_id"], "canvas_status": data["canvas_status"]}
    return {**{key: data.get(key) for key in ("id", "project_id", "status", "result", "delivery_error")}, "progress": data.get("progress", []),
            "canvas_status": data.get("canvas_status", {"state": "none"})}


def status_fields(data):
    return {**{key: data[key] for key in ("project_id", "project_name", "subscribed", "online")},
            "contextual_version": data.get("contextual_version", 0),
            "flowchart_version": data.get("flowchart_version", 0),
            "device_events_version": data.get("device_events_version", 0),
            "device_id": data.get("device_id"),
            "subscription_scope": data.get("subscription_scope", "project" if data["subscribed"] else "none"),
            "subscription_expires_at": data.get("subscription_expires_at")}


def parse_status(response):
    if response.status_code in (401, 403):
        raise WorkConnectionError("root_unauthorized", "A autorização deste dispositivo ou pasta foi revogada.")
    try:
        data = response.json()
    except ValueError:
        raise ValueError("Resposta inválida do Connect.") from None
    if not isinstance(data, dict):
        raise ValueError("Resposta inválida do Connect.")
    if response.status_code != 200:
        raise WorkConnectionError("root_pending" if response.status_code == 409 and data.get("code") == "root_pending" else "resolution_failed", str(data.get("detail", "Não foi possível reconhecer o projeto."))[:500])
    return status_fields(data)
