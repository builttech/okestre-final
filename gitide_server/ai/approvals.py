"""One-use human authorization for critical native agent tools.

Process-local, expiring decisions. Only the authenticated root UI may decide.
No permission is derived from prompts, tool arguments or model output.
"""
import hashlib
import json
import secrets
from threading import RLock
from time import monotonic

from .policy import PolicyError, redact

CRITICAL_TOOLS = frozenset({
    "execute_command", "execute_db_query", "git_deploy",
    "ops_infra_git_action", "ops_infra_mcp_call", "ops_infra_generate_public_key",
    "ops_infra_create_directory", "ops_infra_bootstrap_vm", "ops_infra_sync_project",
    "ops_infra_generate_artifacts", "ops_infra_domain_apply", "ops_infra_env_save",
    "ops_infra_remote_command",
})


class Approvals:
    def __init__(self, clock=monotonic, ttl=300, maximum=100):
        self.clock, self.ttl, self.maximum = clock, ttl, maximum
        self.lock = RLock()
        self.rows = {}

    def _prune(self):
        now = self.clock()
        for ticket in list(self.rows):
            if self.rows[ticket]["expires"] <= now:
                del self.rows[ticket]

    @staticmethod
    def _scope(project_id, actor):
        if type(actor) is not int or actor < 1 or type(project_id) is not int or project_id < 1:
            raise PolicyError("approval_session", "Operação crítica exige sessão administrativa no agente nativo.")
        return project_id, actor

    def request(self, project_id, actor, tool, args, secret_values=(), *, force=False):
        if not force and tool not in CRITICAL_TOOLS:
            return None
        scope = self._scope(project_id, actor)
        serialized = json.dumps(args, sort_keys=True, ensure_ascii=False, allow_nan=False,
                                separators=(",", ":"))
        if len(serialized.encode("utf-8")) > 16000:
            raise PolicyError("approval_size", "Operação crítica extensa demais para revisão. Divida o pedido.")
        fingerprint = hashlib.sha256(serialized.encode("utf-8")).hexdigest()
        identity = (*scope, tool, fingerprint)
        with self.lock:
            self._prune()
            for ticket, row in list(self.rows.items()):
                if row["identity"] == identity:
                    if row["status"] == "approved":
                        del self.rows[ticket]
                        return None
                    if row["status"] == "rejected":
                        raise PolicyError("approval_rejected", "Operação rejeitada. Nenhuma ação foi executada.")
                    return ticket
            if len(self.rows) >= self.maximum:
                raise PolicyError("approval_limit", "Limite de revisões pendentes atingido.")
            ticket = secrets.token_hex(16)
            self.rows[ticket] = {
                "identity": identity, "status": "pending",
                "preview": redact(args, secret_values), "expires": self.clock() + self.ttl,
            }
            return ticket

    def _get(self, project_id, actor, ticket):
        scope = self._scope(project_id, actor)
        self._prune()
        row = self.rows.get(ticket)
        if row is None or row["identity"][:2] != scope:
            raise PolicyError("approval_missing", "Solicitação indisponível ou expirada.")
        return row

    def inspect(self, project_id, actor, ticket):
        with self.lock:
            row = self._get(project_id, actor, ticket)
            return {"id": ticket, "tool": row["identity"][2], "status": row["status"],
                    "arguments": row["preview"], "expires_in": max(0, int(row["expires"] - self.clock()))}

    def decide(self, project_id, actor, ticket, approved):
        with self.lock:
            row = self._get(project_id, actor, ticket)
            if row["status"] != "pending" or type(approved) is not bool:
                raise PolicyError("approval_state", "Solicitação já decidida ou inválida.")
            row["status"] = "approved" if approved else "rejected"
            return {"status": row["status"]}


APPROVALS = Approvals()
