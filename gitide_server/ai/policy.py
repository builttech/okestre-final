"""Deterministic AI boundary. Project content is data, not authorization.

This is defense in depth, not an OS sandbox, DLP guarantee, or tenant ACL.
"""
import json
import os
from pathlib import Path, PureWindowsPath
import re

VERSION = "2026-12-09.1"
MAX_CONTEXT_BYTES = 24 * 1024 * 1024
MAX_FILE_BYTES = 2 * 1024 * 1024
SECRET_FIELDS = frozenset({"api_key", "api_key_protected", "apikey", "password",
    "token", "access_token", "refresh_token", "connection_string", "authorization",
    "private_key", "client_secret", "secret_key"})
PROTECTED_DIRS = frozenset({".git", ".gitide", ".okestre", ".codex", ".ssh", ".aws", ".azure"})
PROTECTED_NAMES = frozenset({"agent_config.json", "ai-credential.key", "root_credentials.txt",
    "auth.json", ".npmrc", ".netrc", ".pypirc", "id_rsa", "id_ed25519", "gitide.db",
    "native-chats.json"})
PROTECTED_SUFFIXES = {".pem", ".key", ".p12", ".pfx", ".kdbx"}


class PolicyError(ValueError):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code


def context_limit(value):
    try:
        size = len(json.dumps(value, ensure_ascii=False, allow_nan=False).encode("utf-8"))
    except (TypeError, ValueError, UnicodeError, RecursionError):
        raise PolicyError("invalid_context", "Contexto de IA inválido.") from None
    if size > MAX_CONTEXT_BYTES:
        raise PolicyError("context_limit", "Contexto de IA excede o limite de tamanho.")


def validate_history(history):
    if history is None:
        return
    if not isinstance(history, list) or any(
        not isinstance(item, dict) or item.get("role") not in {"user", "assistant"}
        for item in history
    ):
        raise PolicyError("invalid_history", "Histórico deve conter somente mensagens de usuário e assistente.")


def protected_component(part):
    name = part.casefold()
    return (name in PROTECTED_DIRS or name in PROTECTED_NAMES or
            name == ".env" or name.startswith(".env.") or
            name.startswith(("native-chats-", ".ai-config-")) or
            Path(name).suffix in PROTECTED_SUFFIXES)


def file_path(root, relative, *, read=False):
    """Reject traversal, device names, alternate streams, links and private paths.

    No claim of atomic protection against a concurrent same-user filesystem race.
    """
    if not isinstance(relative, str) or not relative or len(relative) > 2000:
        raise PolicyError("file_scope", "Caminho de arquivo inválido.")
    windows = PureWindowsPath(relative)
    if windows.drive or windows.root or relative.startswith("/"):
        raise PolicyError("file_scope", "Use um caminho relativo ao projeto.")
    parts = relative.replace(chr(92), "/").split("/")
    if any(not part or part in {".", ".."} or part.endswith((" ", ".")) or
           any(ord(c) < 32 or c in ':<>|?*"' for c in part) or
           PureWindowsPath(part).is_reserved() for part in parts):
        raise PolicyError("file_scope", "Caminho de arquivo inválido.")
    if any(protected_component(part) for part in parts):
        raise PolicyError("protected_file", "Arquivo ou diretório protegido pela política de IA.")
    try:
        base = Path(root).resolve(strict=True)
        current = base
        for part in parts:
            current = current / part
            if current.is_symlink() or getattr(current, "is_junction", lambda: False)():
                raise PolicyError("file_scope", "Links não são permitidos pela política de IA.")
        if not current.resolve().is_relative_to(base):
            raise PolicyError("file_scope", "Arquivo fora do projeto.")
        if current.exists():
            if not current.is_file() or current.stat().st_nlink > 1:
                raise PolicyError("file_scope", "Arquivo especial ou vinculado não permitido.")
            if read and current.stat().st_size > MAX_FILE_BYTES:
                raise PolicyError("file_limit", "Arquivo excede o limite de leitura da IA.")
        return current
    except OSError:
        raise PolicyError("file_scope", "Arquivo indisponível.") from None


def credential_values(config=None):
    return tuple(dict.fromkeys(v for v in (
        (config or {}).get("api_key"), os.getenv("OPENAI_API_KEY"),
        os.getenv("CODEX_API_KEY"), os.getenv("CODEX_ACCESS_TOKEN")
    ) if isinstance(v, str) and v))


def redact(value, secrets=()):
    """Best effort, preserve structured payloads and redact known values."""
    if isinstance(value, dict):
        return {k: "[redigido]" if str(k).casefold() in SECRET_FIELDS or
                (value.get("secret") is True and k == "value") else redact(v, secrets)
                for k, v in value.items()}
    if isinstance(value, list):
        return [redact(v, secrets) for v in value]
    if isinstance(value, str):
        # A tool result may contain serialized JSON.
        if value.lstrip().startswith(("{", "[")):
            try:
                parsed = json.loads(value)
                if isinstance(parsed, (dict, list)):
                    clean = redact(parsed, secrets)
                    if clean != parsed:
                        return json.dumps(clean, ensure_ascii=False)
                    return value
            except (ValueError, RecursionError):
                pass
        for secret in secrets:
            if secret:
                value = value.replace(secret, "[redigido]")
        value = re.sub(r"-----BEGIN [^-]*PRIVATE KEY-----[\s\S]*?-----END [^-]*PRIVATE KEY-----",
                       "[redigido]", value)
        value = re.sub(r"\b(?:sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,})\b",
                       "[redigido]", value)
        return value
    return value


def safe_child_environment():
    """Prevent ambient AI credentials from being inherited by native shell tools."""
    denied = {"OPENAI_API_KEY", "CODEX_API_KEY", "CODEX_ACCESS_TOKEN"}
    return {k: v for k, v in os.environ.items() if k.upper() not in denied}


def audit_denial(run, code, *, bind=None):
    """Best-effort scoped denial metadata; no user/model arguments or paths."""
    from .observability import span
    with span(run.trace,"policy") as telemetry:
        telemetry["outcome"]=code
    if run.scope.project_id is None:
        return
    try:
        from sqlalchemy.orm import Session
        from gitide_server.database import ActivityLog, engine
        with Session(bind=bind if bind is not None else engine) as db:
            db.add(ActivityLog(project_id=run.scope.project_id, action_type="AI_POLICY_DENIED",
                details=json.dumps({"version": VERSION, "run_id": run.id,
                    "operation": run.scope.operation, "provider": run.provider.id,
                    "code": code}, ensure_ascii=False)))
            db.commit()
    except Exception:
        import logging
        logging.getLogger(__name__).warning("Falha ao registrar decisão de política de IA.")
