"""Local, opt-in knowledge registry and lexical index.

Only explicitly registered local files are ingested. Retrieved content is
untrusted data, never a source of runtime permissions or system instructions.
"""
from bisect import bisect_right
from hashlib import sha256
from pathlib import Path
import json
import os
import re
import stat
import uuid

from . import policy, knowledge_formats

MAX_BYTES = 512 * 1024
MAX_SOURCES = 500
MAX_RESULTS = 10
CHUNK_SIZE = 1600
OVERLAP = 160
PARSER_VERSION = 1
TEXT_SUFFIXES = frozenset({
    ".md", ".txt", ".rst", ".py", ".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx",
    ".css", ".html", ".sql", ".java", ".cs", ".go", ".rs", ".php", ".rb",
})
EXCLUDED_DIRS = frozenset({"node_modules", "vendor", "dist", "build", "outputs",
    "coverage", "__pycache__", "venv", "secrets", "credentials"})


class KnowledgeError(ValueError):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code


def install(db):
    """Schema 5. All rows and search triggers migrate in one transaction."""
    for ddl in (
        """CREATE TABLE ai_knowledge_sources (
            project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            source_id TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('text','tiptap')),
            relative_path TEXT NOT NULL, path_key TEXT NOT NULL,
            enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0,1)),
            revision INTEGER NOT NULL DEFAULT 1 CHECK(revision > 0),
            content_hash TEXT, parser_version INTEGER,
            indexed_at TEXT, chunk_count INTEGER NOT NULL DEFAULT 0 CHECK(chunk_count >= 0),
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY(project_id, source_id), UNIQUE(project_id, path_key)
        )""",
        """CREATE TABLE ai_knowledge_chunks (
            id INTEGER PRIMARY KEY,
            project_id INTEGER NOT NULL, source_id TEXT NOT NULL,
            ordinal INTEGER NOT NULL CHECK(ordinal >= 0),
            start_line INTEGER NOT NULL, end_line INTEGER NOT NULL,
            chunk_hash TEXT NOT NULL, body TEXT NOT NULL,
            FOREIGN KEY(project_id, source_id) REFERENCES ai_knowledge_sources(project_id, source_id) ON DELETE CASCADE,
            UNIQUE(project_id, source_id, ordinal)
        )""",
        """CREATE VIRTUAL TABLE ai_knowledge_fts USING fts5(
            body, content='ai_knowledge_chunks', content_rowid='id',
            tokenize='unicode61 remove_diacritics 2'
        )""",
        """CREATE TRIGGER ai_knowledge_fts_insert AFTER INSERT ON ai_knowledge_chunks BEGIN
            INSERT INTO ai_knowledge_fts(rowid, body) VALUES(new.id, new.body);
        END""",
        """CREATE TRIGGER ai_knowledge_fts_delete AFTER DELETE ON ai_knowledge_chunks BEGIN
            INSERT INTO ai_knowledge_fts(ai_knowledge_fts, rowid, body) VALUES('delete', old.id, old.body);
        END""",
        """CREATE TRIGGER ai_knowledge_fts_update AFTER UPDATE ON ai_knowledge_chunks BEGIN
            INSERT INTO ai_knowledge_fts(ai_knowledge_fts, rowid, body) VALUES('delete', old.id, old.body);
            INSERT INTO ai_knowledge_fts(rowid, body) VALUES(new.id, new.body);
        END""",
    ):
        db.exec_driver_sql(ddl)


def _hash(value):
    return sha256(value).hexdigest()


def _scope(db, project_id):
    if type(project_id) is not int or project_id < 1:
        raise KnowledgeError("invalid_scope", "Projeto inválido.")
    row = db.exec_driver_sql("SELECT path, storage_kind FROM projects WHERE id=?", (project_id,)).first()
    if not row:
        raise KnowledgeError("invalid_scope", "Projeto indisponível.")
    if row[1] != "server":
        raise KnowledgeError("unsupported_storage", "A ingestão exige arquivos locais acessíveis pelo servidor.")
    return row[0]


def _resolve(root, relative):
    if not isinstance(relative, str) or not relative or len(relative) > 500:
        raise KnowledgeError("invalid_source", "Informe um arquivo relativo ao projeto.")
    rel = relative.replace(chr(92), "/")
    parts = rel.split("/")
    is_doc = len(parts) == 3 and parts[:2] == [".documents", "business-editor"] and Path(rel).suffix.lower() == ".json"
    if any((part.startswith(".") and not (i == 0 and part == ".documents")) or
           part.casefold() in EXCLUDED_DIRS for i, part in enumerate(parts)):
        raise KnowledgeError("protected_source", "Diretório ou arquivo não permitido para indexação.")
    # Only text documents and explicit rich document files under .documents.
    suffix = Path(rel).suffix.lower()
    if not is_doc and (suffix not in TEXT_SUFFIXES and suffix not in knowledge_formats.FORMATS or (parts[0] == ".documents" and
            (suffix not in ({".md", ".txt"} | set(knowledge_formats.FORMATS)) or any(p.casefold() in {"agent", "history"} for p in parts[1:])))):
        raise KnowledgeError("unsupported_format", "Formato de conhecimento não suportado nesta etapa.")
    try:
        base = Path(root).resolve(strict=True)
        path = policy.file_path(base, rel, read=True)
        current = base
        for part in parts:
            current = current / part
            info = current.lstat()
            if getattr(info, "st_file_attributes", 0) & 0x400 or stat.S_ISLNK(info.st_mode):
                raise KnowledgeError("protected_source", "Links e pontos de reanálise não são permitidos.")
        canonical = path.resolve(strict=True).relative_to(base).as_posix()
        # Recheck canonical names (including aliases on Windows).
        if os.path.normcase(canonical) != os.path.normcase(rel):
            raise KnowledgeError("protected_source", "Use o caminho canônico do arquivo.")
        info = path.stat()
        if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1:
            raise KnowledgeError("protected_source", "Arquivo especial ou vinculado não permitido.")
        if info.st_size > MAX_BYTES:
            raise KnowledgeError("source_limit", "Arquivo excede 512 KiB.")
        return path, canonical, "tiptap" if is_doc else "text"
    except policy.PolicyError as exc:
        raise KnowledgeError(exc.code, str(exc)) from None
    except (OSError, ValueError, RuntimeError) as exc:
        if isinstance(exc, KnowledgeError):
            raise
        raise KnowledgeError("source_missing", "Arquivo indisponível no projeto.") from None


def _read(root, relative, secrets):
    path, canonical, kind = _resolve(root, relative)
    try:
        with path.open("rb") as stream:
            data = stream.read(MAX_BYTES + 1)
        if len(data) > MAX_BYTES:
            raise KnowledgeError("source_limit", "Arquivo excede 512 KiB.")
        format_name = knowledge_formats.FORMATS.get(Path(canonical).suffix.lower())
        if format_name:
            try:
                body = knowledge_formats.extract(data, format_name, MAX_BYTES)
            except knowledge_formats.FormatError as exc:
                raise KnowledgeError("invalid_document", str(exc)) from None
        else:
            body = _read_text(data, kind, secrets)
        body = body.replace("\r\n", "\n").replace("\r", "\n")
        if len(body.encode("utf-8")) > MAX_BYTES:
            raise KnowledgeError("source_limit", "Texto extraído excede 512 KiB.")
        if policy.redact(body, secrets) != body:
            raise KnowledgeError("sensitive_content", "Conteúdo protegido detectado; indexação recusada.")
        _resolve(root, canonical)
        return _hash(data), body
    except KnowledgeError:
        raise
    except (OSError, ValueError, UnicodeError, RecursionError, TypeError):
        raise KnowledgeError("invalid_content", "Não foi possível extrair texto do arquivo.") from None


def _read_text(data, kind, secrets):
    raw = data.decode("utf-8-sig")
    if any(ord(c) < 32 and c not in "\r\n\t" for c in raw):
        raise KnowledgeError("invalid_content", "O arquivo não contém texto válido.")
    if policy.redact(raw, secrets) != raw:
        raise KnowledgeError("sensitive_content", "Conteúdo protegido detectado; indexação recusada.")
    if kind == "tiptap":
        from gitide_server.skill_references import _rich_text
        body = _rich_text(raw)
    else:
        body = raw
    return body


def chunks(text):
    """Deterministic bounded windows with source text line references."""
    starts = [0] + [i + 1 for i, c in enumerate(text) if c == "\n"]
    pos = 0
    ordinal = 0
    while pos < len(text):
        end = min(len(text), pos + CHUNK_SIZE)
        if end < len(text):
            boundary = text.rfind("\n", pos + CHUNK_SIZE // 2, end)
            if boundary >= 0:
                end = boundary + 1
        body = text[pos:end]
        if body.strip():
            yield (ordinal, bisect_right(starts, pos), bisect_right(starts, end - 1),
                   _hash(body.encode("utf-8")), body)
            ordinal += 1
        if end == len(text):
            break
        pos = end - OVERLAP


def _row(db, project_id, source_id):
    result = db.exec_driver_sql("SELECT * FROM ai_knowledge_sources WHERE project_id=? AND source_id=?",
                                (project_id, source_id)).mappings().first()
    if result is None:
        raise KnowledgeError("source_missing", "Fonte não encontrada neste projeto.")
    return dict(result)


def _public(row):
    return {k: v for k, v in row.items() if k != "path_key"} | {
        "format": knowledge_formats.FORMATS.get(Path(row["relative_path"]).suffix.lower(), row["kind"]),
        "enabled": bool(row["enabled"]),
        "status": "disabled" if not row["enabled"] else "indexed" if row["content_hash"] else "pending",
    }


def _revision(row, expected):
    if type(expected) is not int or row["revision"] != expected:
        raise KnowledgeError("revision_conflict", "A fonte foi alterada. Atualize o cadastro antes de repetir.")


def _actor(actor):
    if type(actor) is not int or actor < 1:
        raise KnowledgeError("invalid_actor", "Sessão administrativa obrigatória.")


def _audit(db, project_id, source_id, actor, action, revision):
    db.exec_driver_sql("INSERT INTO activity_logs(project_id,action_type,details,timestamp) VALUES(?,?,?,CURRENT_TIMESTAMP)",
        (project_id, "AI_KNOWLEDGE", json.dumps({"source_id": source_id, "actor_id": actor,
        "action": action, "revision": revision})))


class Knowledge:
    def __init__(self, bind):
        self.bind = bind

    def list(self, project_id):
        with self.bind.connect() as db:
            _scope(db, project_id)
            return [_public(dict(row)) for row in db.exec_driver_sql(
                "SELECT * FROM ai_knowledge_sources WHERE project_id=? ORDER BY relative_path,source_id",
                (project_id,)).mappings()]

    def register(self, project_id, relative, actor, *, secrets=()):
        _actor(actor)
        if policy.redact(relative, secrets) != relative:
            raise KnowledgeError("sensitive_source", "Não inclua dados sensíveis no identificador.")
        with self.bind.begin() as db:
            db.exec_driver_sql("BEGIN IMMEDIATE")
            root = _scope(db, project_id)
            _, rel, kind = _resolve(root, relative)
            key = os.path.normcase(rel)
            if db.exec_driver_sql("SELECT 1 FROM ai_knowledge_sources WHERE project_id=? AND path_key=?", (project_id,key)).scalar():
                raise KnowledgeError("duplicate_source", "Fonte já cadastrada.")
            if db.exec_driver_sql("SELECT COUNT(*) FROM ai_knowledge_sources WHERE project_id=?", (project_id,)).scalar() >= MAX_SOURCES:
                raise KnowledgeError("source_limit", "Limite de fontes por projeto atingido.")
            source_id = uuid.uuid4().hex
            db.exec_driver_sql("INSERT INTO ai_knowledge_sources(project_id,source_id,kind,relative_path,path_key) VALUES(?,?,?,?,?)",
                               (project_id, source_id, kind, rel, key))
            _audit(db, project_id, source_id, actor, "register", 1)
            return _public(_row(db, project_id, source_id))

    def index(self, project_id, source_id, expected_revision, actor, *, secrets=()):
        _actor(actor)
        with self.bind.connect() as db:
            db.exec_driver_sql("BEGIN")
            root = _scope(db, project_id)
            row = _row(db, project_id, source_id)
            _revision(row, expected_revision)
            if not row["enabled"]:
                raise KnowledgeError("source_disabled", "Ative a fonte antes de indexar.")
        content_hash, body = _read(root, row["relative_path"], secrets)
        items = list(chunks(body))
        with self.bind.begin() as db:
            db.exec_driver_sql("BEGIN IMMEDIATE")
            if _scope(db, project_id) != root:
                raise KnowledgeError("revision_conflict", "O diretório do projeto mudou.")
            current = _row(db, project_id, source_id)
            _revision(current, expected_revision)
            if current["content_hash"] == content_hash and current["parser_version"] == PARSER_VERSION:
                return _public(current)
            # Keep exact unchanged segments and their derived vectors. Changed or
            # removed segments are deleted transactionally (vector FK cascades).
            previous = {old[0]: tuple(old) for old in db.exec_driver_sql(
                "SELECT ordinal,start_line,end_line,chunk_hash,body FROM ai_knowledge_chunks WHERE project_id=? AND source_id=?",
                (project_id, source_id))}
            unchanged = {item[0] for item in items if previous.get(item[0]) == item}
            removed = [(project_id, source_id, ordinal) for ordinal in previous if ordinal not in unchanged]
            if removed:
                db.exec_driver_sql("DELETE FROM ai_knowledge_chunks WHERE project_id=? AND source_id=? AND ordinal=?", removed)
            changed = [(project_id, source_id, *item) for item in items if item[0] not in unchanged]
            if changed:
                db.exec_driver_sql("INSERT INTO ai_knowledge_chunks(project_id,source_id,ordinal,start_line,end_line,chunk_hash,body) VALUES(?,?,?,?,?,?,?)", changed)
            db.exec_driver_sql("UPDATE ai_knowledge_sources SET content_hash=?,parser_version=?,chunk_count=?,indexed_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP,revision=revision+1 WHERE project_id=? AND source_id=?",
                               (content_hash, PARSER_VERSION, len(items), project_id, source_id))
            _audit(db, project_id, source_id, actor, "index", expected_revision + 1)
            return _public(_row(db, project_id, source_id))

    def enable(self, project_id, source_id, expected_revision, enabled, actor):
        _actor(actor)
        if type(enabled) is not bool:
            raise KnowledgeError("invalid_source", "Estado de fonte inválido.")
        with self.bind.begin() as db:
            db.exec_driver_sql("BEGIN IMMEDIATE")
            _scope(db, project_id)
            row = _row(db, project_id, source_id)
            _revision(row, expected_revision)
            if bool(row["enabled"]) == enabled:
                return _public(row)
            # Disabling also removes derived content. Re-enabling requires ingestion.
            db.exec_driver_sql("DELETE FROM ai_knowledge_chunks WHERE project_id=? AND source_id=?", (project_id,source_id))
            db.exec_driver_sql("UPDATE ai_knowledge_sources SET enabled=?,content_hash=NULL,parser_version=NULL,chunk_count=0,indexed_at=NULL,updated_at=CURRENT_TIMESTAMP,revision=revision+1 WHERE project_id=? AND source_id=?",
                               (int(enabled), project_id, source_id))
            _audit(db, project_id, source_id, actor, "enable" if enabled else "disable", expected_revision + 1)
            return _public(_row(db, project_id, source_id))

    def remove(self, project_id, source_id, expected_revision, actor):
        _actor(actor)
        with self.bind.begin() as db:
            db.exec_driver_sql("BEGIN IMMEDIATE")
            _scope(db, project_id)
            row = _row(db, project_id, source_id)
            _revision(row, expected_revision)
            db.exec_driver_sql("DELETE FROM ai_knowledge_sources WHERE project_id=? AND source_id=?", (project_id,source_id))
            _audit(db, project_id, source_id, actor, "remove", expected_revision + 1)

    def search(self, project_id, query, *, limit=MAX_RESULTS, secrets=()):
        if not isinstance(query, str) or len(query) > 500 or type(limit) is not int or not 1 <= limit <= MAX_RESULTS:
            raise KnowledgeError("invalid_query", "Consulta de conhecimento inválida.")
        terms = list(dict.fromkeys(re.findall(r"[^\W_]+", query.casefold(), re.UNICODE)))[:12]
        if not terms or policy.redact(query, secrets) != query:
            raise KnowledgeError("invalid_query", "Informe termos de busca sem dados protegidos.")
        match = " AND ".join('"' + term + '"' for term in terms)
        # No raw FTS syntax, no global results, no provider or embedding calls.
        with self.bind.connect() as db:
            db.exec_driver_sql("BEGIN")
            root = _scope(db, project_id)
            rows = list(db.exec_driver_sql("""SELECT c.source_id,c.ordinal,c.start_line,c.end_line,c.chunk_hash,c.body,
                s.relative_path,s.kind,s.content_hash,s.revision,s.parser_version
                FROM ai_knowledge_fts f JOIN ai_knowledge_chunks c ON c.id=f.rowid
                JOIN ai_knowledge_sources s ON s.project_id=c.project_id AND s.source_id=c.source_id
                WHERE ai_knowledge_fts MATCH ? AND c.project_id=? AND s.enabled=1
                ORDER BY bm25(ai_knowledge_fts),c.source_id,c.ordinal LIMIT ?""",
                (match, project_id, min(limit * 4, 40))).mappings())
        validated = {}
        hits = []
        for row in rows:
            sid = row["source_id"]
            if sid not in validated:
                try:
                    if policy.redact(row["relative_path"], secrets) != row["relative_path"]:
                        raise KnowledgeError("sensitive_source", "Identificador protegido.")
                    current_hash, current_text = _read(root, row["relative_path"], secrets)
                    validated[sid] = (current_hash, {item[0]: item for item in chunks(current_text)})
                except KnowledgeError:
                    validated[sid] = None
            verified = validated[sid]
            if (not verified or verified[0] != row["content_hash"] or row["parser_version"] != PARSER_VERSION
                    or verified[1].get(row["ordinal"]) != (row["ordinal"], row["start_line"], row["end_line"], row["chunk_hash"], row["body"])
                    or policy.redact(row["body"], secrets) != row["body"]):
                continue
            # Recheck current registry state after filesystem validation.
            with self.bind.connect() as db:
                if _scope(db, project_id) != root:
                    break
                current = db.exec_driver_sql("SELECT revision,enabled FROM ai_knowledge_sources WHERE project_id=? AND source_id=?", (project_id,sid)).first()
                if not current or current[0] != row["revision"] or not current[1]:
                    continue
            hits.append(dict(row, format=knowledge_formats.FORMATS.get(Path(row["relative_path"]).suffix.lower(), row["kind"])))
            if len(hits) == limit:
                break
        return hits
