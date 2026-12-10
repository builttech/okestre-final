"""Project-scoped, versioned presentation prompts.

Only administrator-authored templates belong here. User messages, retrieved
documents, skills, tool outputs and credentials must not become versions.
Security and tool authorization remain in the runtime, outside this registry.
"""
from dataclasses import dataclass
from hashlib import sha256
from types import MappingProxyType

from . import policy

_NATIVE_DEFAULTS = {
    "native.agent": "Você é o agente nativo da Okestre. ",
    "native.contextual": "Você é a IA contextual do Okestre. Responda em português, com foco na funcionalidade ativa. ",
}
_ADDITIONAL_DEFAULTS = {
    "builder.visual": "",
    "completion.guidance": "",
}
DEFAULTS = MappingProxyType({**_NATIVE_DEFAULTS, **_ADDITIONAL_DEFAULTS})
MAX_BYTES = 8192
MAX_VERSIONS = 100


class RegistryError(ValueError):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code


def digest(body):
    return sha256(body.encode("utf-8")).hexdigest()


def install(connection):
    """Called only inside the versioned core database migration transaction."""
    for ddl in (
        """CREATE TABLE ai_prompt_defaults (
            prompt_key TEXT PRIMARY KEY, body TEXT NOT NULL, sha256 TEXT NOT NULL
        )""",
        """CREATE TABLE ai_prompt_versions (
            project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            prompt_key TEXT NOT NULL REFERENCES ai_prompt_defaults(prompt_key),
            version INTEGER NOT NULL CHECK(version > 0),
            body TEXT NOT NULL, sha256 TEXT NOT NULL,
            actor_id INTEGER NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY(project_id, prompt_key, version)
        )""",
        """CREATE TABLE ai_prompt_heads (
            project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            prompt_key TEXT NOT NULL REFERENCES ai_prompt_defaults(prompt_key),
            revision INTEGER NOT NULL CHECK(revision > 0),
            active_version INTEGER,
            PRIMARY KEY(project_id, prompt_key),
            FOREIGN KEY(project_id, prompt_key, active_version)
                REFERENCES ai_prompt_versions(project_id, prompt_key, version)
        )""",
        """CREATE TRIGGER ai_prompt_version_immutable BEFORE UPDATE ON ai_prompt_versions
           BEGIN SELECT RAISE(ABORT, 'Prompt versions are immutable'); END""",
        """CREATE TRIGGER ai_prompt_default_immutable BEFORE UPDATE ON ai_prompt_defaults
           BEGIN SELECT RAISE(ABORT, 'Prompt defaults are immutable'); END""",
    ):
        connection.exec_driver_sql(ddl)
    for key, body in _NATIVE_DEFAULTS.items():
        connection.exec_driver_sql("INSERT INTO ai_prompt_defaults VALUES (?, ?, ?)",
                                   (key, body, digest(body)))


def install_additional(connection):
    for key, body in _ADDITIONAL_DEFAULTS.items():
        connection.exec_driver_sql("INSERT INTO ai_prompt_defaults VALUES (?, ?, ?)",
                                   (key, body, digest(body)))


def resolve_for_run(project_id, key, secrets=(), *, bind=None):
    """Resolve a server-owned template, never from provider or client parameters."""
    from gitide_server.database import engine
    from .gateway import GatewayError
    try:
        snapshot = Registry(bind if bind is not None else engine).resolve(project_id, key)
        if policy.redact(snapshot.body, secrets) != snapshot.body:
            raise RegistryError("sensitive_template", "Template contém dados protegidos.")
        return snapshot
    except Exception:
        raise GatewayError("prompt_registry_unavailable", "Template de prompt indisponível ou inválido.") from None


@dataclass(frozen=True)
class Snapshot:
    key: str
    version: int
    revision: int
    body: str
    sha256: str

    def metadata(self):
        return {"key": self.key, "version": self.version, "revision": self.revision,
                "sha256": self.sha256, "origin": "builtin" if self.version == 0 else "project"}

    def public(self):
        return {**self.metadata(), "body": self.body}


class Registry:
    def __init__(self, bind):
        self.bind = bind

    @staticmethod
    def _scope(db, project_id, key):
        if type(project_id) is not int or project_id < 1:
            raise RegistryError("invalid_scope", "Projeto inválido.")
        if key not in DEFAULTS:
            raise RegistryError("prompt_missing", "Template de prompt desconhecido.")
        if db.exec_driver_sql("SELECT 1 FROM projects WHERE id=?", (project_id,)).scalar() is None:
            raise RegistryError("invalid_scope", "Projeto indisponível.")

    @staticmethod
    def _head(db, project_id, key):
        row = db.exec_driver_sql(
            "SELECT revision, active_version FROM ai_prompt_heads WHERE project_id=? AND prompt_key=?",
            (project_id, key)).first()
        return (row[0], row[1] or 0) if row else (0, 0)

    @staticmethod
    def _version(db, project_id, key, version, revision):
        if type(version) is not int or version < 0:
            raise RegistryError("prompt_missing", "Versão inválida.")
        if version == 0:
            row = db.exec_driver_sql("SELECT body, sha256 FROM ai_prompt_defaults WHERE prompt_key=?", (key,)).first()
        else:
            row = db.exec_driver_sql(
                "SELECT body, sha256 FROM ai_prompt_versions WHERE project_id=? AND prompt_key=? AND version=?",
                (project_id, key, version)).first()
        if row is None:
            raise RegistryError("prompt_missing", "Versão de prompt indisponível neste projeto.")
        if digest(row[0]) != row[1]:
            raise RegistryError("prompt_integrity", "Integridade do template de prompt inválida.")
        return Snapshot(key, version, revision, row[0], row[1])

    def resolve(self, project_id, key, version=None):
        with self.bind.connect() as db:
            db.exec_driver_sql("BEGIN")
            self._scope(db, project_id, key)
            revision, active = self._head(db, project_id, key)
            return self._version(db, project_id, key, active if version is None else version, revision)

    def history(self, project_id, key):
        with self.bind.connect() as db:
            db.exec_driver_sql("BEGIN")
            self._scope(db, project_id, key)
            revision, active = self._head(db, project_id, key)
            current = self._version(db, project_id, key, active, revision)
            builtin = self._version(db, project_id, key, 0, revision)
            rows = db.exec_driver_sql(
                "SELECT version, sha256, actor_id, created_at FROM ai_prompt_versions "
                "WHERE project_id=? AND prompt_key=? ORDER BY version DESC",
                (project_id, key)).mappings()
            return {"active": current.public(), "versions": [
                dict(row) for row in rows
            ] + [{"version": 0, "sha256": builtin.sha256, "actor_id": None, "created_at": None}]}

    @staticmethod
    def _check_revision(actual, expected):
        if type(expected) is not int or expected != actual:
            raise RegistryError("revision_conflict", "O prompt mudou. Recarregue a versão ativa antes de salvar.")

    @staticmethod
    def _activate(db, project_id, key, revision, version):
        db.exec_driver_sql(
            "INSERT INTO ai_prompt_heads(project_id,prompt_key,revision,active_version) VALUES(?,?,?,?) "
            "ON CONFLICT(project_id,prompt_key) DO UPDATE SET revision=excluded.revision,active_version=excluded.active_version",
            (project_id, key, revision, version or None))

    @staticmethod
    def _audit(db, project_id, actor_id, snapshot, action):
        import json
        db.exec_driver_sql(
            "INSERT INTO activity_logs(project_id,action_type,details,timestamp) VALUES(?,?,?,CURRENT_TIMESTAMP)",
            (project_id, "AI_PROMPT_VERSION", json.dumps({
                **snapshot.metadata(), "actor_id": actor_id, "action": action
            }, ensure_ascii=False)))

    @staticmethod
    def _actor(actor_id):
        if type(actor_id) is not int or actor_id < 1:
            raise RegistryError("invalid_actor", "Sessão administrativa obrigatória.")

    def publish(self, project_id, key, body, expected_revision, actor_id, *, secrets=()):
        self._actor(actor_id)
        if (not isinstance(body, str) or not body.strip() or len(body.encode("utf-8")) > MAX_BYTES
                or any(ord(c) < 32 and c not in "\r\n\t" for c in body)):
            raise RegistryError("invalid_template", "Template vazio, inválido ou acima de 8 KB.")
        if policy.redact(body, secrets) != body:
            raise RegistryError("sensitive_template", "Não armazene credenciais ou segredos em templates.")
        with self.bind.begin() as db:
            db.exec_driver_sql("BEGIN IMMEDIATE")
            self._scope(db, project_id, key)
            revision, active = self._head(db, project_id, key)
            self._check_revision(revision, expected_revision)
            current = self._version(db, project_id, key, active, revision)
            if current.body == body:
                return current
            version = db.exec_driver_sql(
                "SELECT COALESCE(MAX(version),0)+1 FROM ai_prompt_versions WHERE project_id=? AND prompt_key=?",
                (project_id, key)).scalar()
            if version > MAX_VERSIONS:
                raise RegistryError("version_limit", "Limite de versões do template atingido; preserve o histórico.")
            new = Snapshot(key, version, revision + 1, body, digest(body))
            db.exec_driver_sql(
                "INSERT INTO ai_prompt_versions(project_id,prompt_key,version,body,sha256,actor_id) VALUES(?,?,?,?,?,?)",
                (project_id, key, version, body, new.sha256, actor_id))
            self._activate(db, project_id, key, new.revision, new.version)
            self._audit(db, project_id, actor_id, new, "publish")
            return new

    def activate(self, project_id, key, version, expected_revision, actor_id):
        self._actor(actor_id)
        with self.bind.begin() as db:
            db.exec_driver_sql("BEGIN IMMEDIATE")
            self._scope(db, project_id, key)
            revision, active = self._head(db, project_id, key)
            self._check_revision(revision, expected_revision)
            new = self._version(db, project_id, key, version, revision + int(active != version))
            if active == version:
                return new
            self._activate(db, project_id, key, new.revision, new.version)
            self._audit(db, project_id, actor_id, new, "activate")
            return new
