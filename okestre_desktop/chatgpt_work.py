"""Bridge AgentChat to the paired Connect using its device-scoped API."""
import os
import uuid
from pathlib import Path

import requests

from okestre_local.config import server_url


def request_work(config, project_path, body, transport=requests.post):
    if not config.get("token") or not config.get("server") or config.get("paused"):
        raise ValueError("Pareie e conecte o Okestre Local ao Connect.")
    if not isinstance(body, dict):
        raise ValueError("Solicitação inválida.")
    root = Path(project_path).resolve(strict=True)
    matches = [identifier for identifier, item in config.get("roots", {}).items()
               if os.path.normcase(str(Path(item["path"]).resolve())) == os.path.normcase(str(root))]
    if len(matches) != 1:
        raise ValueError("Compartilhe exatamente a pasta do projeto ativo no Okestre Local e vincule-a no Connect.")
    action = body.get("action")
    if action not in {"status", "submit", "get"}:
        raise ValueError("Operação inválida.")
    payload = {"root_id": matches[0], "action": action}
    if action != "status":
        identifier = body.get("id")
        if not isinstance(identifier, str) or uuid.UUID(identifier).hex != identifier:
            raise ValueError("Identificador inválido.")
        payload["id"] = identifier
    if action == "submit":
        prompt = body.get("prompt")
        if not isinstance(prompt, str) or not prompt.strip() or len(prompt) > 12000:
            raise ValueError("Informe uma solicitação de até 12.000 caracteres.")
        payload["prompt"] = prompt
    try:
        response = transport(server_url(config["server"]) + "/api/chatgpt/device-request",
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
        return {key: data[key] for key in ("project_id", "project_name", "subscribed", "online")}
    if data.get("id") != payload["id"]:
        raise ValueError("Identificador de resposta inesperado.")
    return {key: data.get(key) for key in ("id", "project_id", "status", "result", "delivery_error")}
