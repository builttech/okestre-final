"""Browser-mediated device enrollment; polling proof never enters the renderer."""
import re
import socket
import time

import requests
from okestre_local.config import server_url


class DesktopEnrollment:
    def __init__(self, config, transport=requests.post):
        self.config, self.transport = config, transport
        self.pending = None

    def _request(self, server, verb, body):
        try:
            response = self.transport(server + "/api/local/enrollment/" + verb, json=body,
                                      timeout=(5, 10), allow_redirects=False)
        except requests.RequestException:
            raise ValueError("Não foi possível comunicar com o Connect. Confira a conexão.") from None
        if response.status_code == 404:
            raise ValueError("Atualize o Connect para habilitar o login integrado.") from None
        if response.status_code != 200:
            raise ValueError("Solicitação de conexão indisponível ou expirada. Inicie novamente.")
        try:
            data = response.json()
        except ValueError:
            raise ValueError("Resposta inválida do Connect.") from None
        if not isinstance(data, dict):
            raise ValueError("Resposta inválida do Connect.")
        return data

    def public(self):
        item = self.pending
        if not item or time.monotonic() >= item["deadline"]:
            self.pending = None
            return None
        return {"url": item["server"] + "/device-enrollment?ticket=" + item["ticket"],
                "verification": item["ticket"][-8:].upper(), "expires_at": item["expires_at"],
                "interval": 3}

    def begin(self, server, *, reconnect=False):
        current = self.config.load()
        previous_token = current.get("token")
        if previous_token and not reconnect:
            raise ValueError("O computador já está conectado. A credencial existente foi preservada.")
        server = server_url(server)
        if reconnect:
            if not previous_token or server != current.get("server"):
                raise ValueError("Reconecte ao mesmo servidor configurado.")
            try:
                response = requests.get(server + "/api/local/status",
                    headers={"Authorization": "Bearer " + previous_token},
                    timeout=(5, 10), allow_redirects=False)
            except requests.RequestException:
                raise ValueError("Não foi possível verificar a autorização. A conexão existente foi preservada.") from None
            if response.status_code != 401:
                raise ValueError("A credencial não foi recusada pelo servidor. A conexão existente foi preservada.")
        if self.public():
            if self.pending["server"] != server:
                raise ValueError("Cancele a conexão pendente antes de trocar o servidor.")
            return self.public()
        name = socket.gethostname()[:100].strip() or "Okestre Desktop"
        data = self._request(server, "begin", {"name": name})
        ticket, proof = data.get("ticket"), data.get("proof")
        if (not isinstance(ticket, str) or not re.fullmatch(r"[A-Za-z0-9_-]{43}", ticket)
                or not isinstance(proof, str) or not re.fullmatch(r"[A-Za-z0-9_-]{64}", proof)
                or data.get("expires_in") != 600):
            raise ValueError("Contrato de conexão inválido.")
        self.pending = {"server": server, "ticket": ticket, "proof": proof,
                        "deadline": time.monotonic() + 600, "expires_at": time.time() + 600, "next": 0,
                        "previous_token": previous_token}
        return self.public()

    def poll(self):
        if not self.public():
            return {"state": "expired"}
        item = self.pending
        if self.config.load().get("token") != self.pending.get("previous_token"):
            self.pending = None
            return {"state": "connected"}
        now = time.monotonic()
        if now < item["next"]:
            return {"state": "pending"}
        item["next"] = now + 3
        data = self._request(item["server"], "poll", {k:item[k] for k in ("ticket","proof")})
        state = data.get("state")
        if state == "pending":
            return {"state": state}
        self.pending = None
        if state == "denied":
            return {"state": state}
        identifier, token = data.get("device_id"), data.get("token")
        if (state != "connected" or not isinstance(identifier, str) or not re.fullmatch(r"[a-f0-9]{32}",identifier)
                or not isinstance(token,str) or not re.fullmatch(r"[A-Za-z0-9_-]{64}",token)):
            raise ValueError("Resposta de autorização inválida.")
        # Never overwrite an existing identity, or inherit a different account's shares.
        if self.config.load().get("token") != item.get("previous_token"):
            raise ValueError("A identidade do dispositivo mudou durante a conexão.")
        self.config.save({"server":item["server"],"token":token,"device_id":identifier,
                          "roots":{},"paused":False,"desktop_auto_share":"off"})
        return {"state":"connected"}

    def cancel(self):
        item = self.pending
        self.pending = None
        if item and time.monotonic() < item["deadline"]:
            self._request(item["server"],"cancel",{k:item[k] for k in ("ticket","proof")})
        return {"state":"cancelled"}
