"""Phase 6: opt-in, project-scoped vector retrieval over the local knowledge index."""
from collections import defaultdict
from contextlib import contextmanager
from threading import Lock
from math import fsum, isfinite, sqrt
from struct import pack, unpack, error as StructError
from pathlib import Path
import os

from . import knowledge as k, policy

MODEL = "text-embedding-3-small"
DIM = 256
PROFILE = "openai:" + MODEL + ":256"
BATCH = 32
MAX_VECTORS = 20000
MODES = ("lexical", "semantic", "hybrid")
_ACTIVE_LOCK = Lock()
_ACTIVE_PROJECTS = set()
MAX_ACTIVE = 4
_COLUMNS = """c.id,c.source_id,c.ordinal,c.start_line,c.end_line,c.chunk_hash,c.body,
    s.relative_path,s.kind,s.content_hash,s.revision,s.parser_version"""
_JOIN = """ FROM ai_knowledge_chunks c JOIN ai_knowledge_sources s
    ON s.project_id=c.project_id AND s.source_id=c.source_id """


def install(db):
    db.exec_driver_sql("""CREATE TABLE ai_knowledge_vector_policy (
        project_id INTEGER PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
        mode TEXT NOT NULL CHECK(mode IN ('lexical','semantic','hybrid'))
    )""")
    db.exec_driver_sql("""CREATE TABLE ai_knowledge_vectors (
        chunk_id INTEGER PRIMARY KEY REFERENCES ai_knowledge_chunks(id) ON DELETE CASCADE,
        profile TEXT NOT NULL, chunk_hash TEXT NOT NULL,
        vector BLOB NOT NULL CHECK(length(vector)=1024)
    )""")


def _error(code, message):
    return k.KnowledgeError(code, message)


def _mode(db, project_id):
    return db.exec_driver_sql("SELECT mode FROM ai_knowledge_vector_policy WHERE project_id=?",
                              (project_id,)).scalar() or "lexical"


@contextmanager
def _admit(project_id):
    """One embedding operation per project, four per process; no hidden queue."""
    with _ACTIVE_LOCK:
        if project_id in _ACTIVE_PROJECTS or len(_ACTIVE_PROJECTS) >= MAX_ACTIVE:
            raise _error("embedding_busy", "Limite de operações de embeddings simultâneas atingido.")
        _ACTIVE_PROJECTS.add(project_id)
    try:
        yield
    finally:
        with _ACTIVE_LOCK:
            _ACTIVE_PROJECTS.discard(project_id)


def _normalize(vector):
    if not isinstance(vector, (list, tuple)) or len(vector) != DIM or any(
            type(x) not in (float, int) or not isfinite(x) for x in vector):
        raise _error("embedding_invalid", "Vetor retornado pelo provedor inválido.")
    try:
        norm = sqrt(fsum(x*x for x in vector))
        if not isfinite(norm) or norm <= 0:
            raise ValueError()
        return tuple(x / norm for x in vector)
    except (OverflowError, ValueError):
        raise _error("embedding_invalid", "Vetor retornado pelo provedor inválido.") from None


class OpenAIEmbeddings:
    """Dedicated explicit embedding profile, never an inference-provider fallback."""
    def __init__(self, config):
        self.key = config.get("api_key") or os.getenv("OPENAI_API_KEY")

    def embed(self, texts, *, bind=None, project_id=None):
        if not isinstance(self.key, str) or not self.key.strip():
            raise _error("embedding_credentials", "Configure uma chave OpenAI API para embeddings.")
        from .finops import Store, FinOpsError
        from uuid import uuid4
        store = Store(bind) if bind is not None and project_id is not None else None
        entry = None
        usage = {}
        complete = False
        if store:
            try:
                entry = store.reserve(project_id, uuid4().hex, "knowledge", "embedding", MODEL)
            except FinOpsError as exc:
                raise _error(exc.code, str(exc)) from None
            except Exception:
                raise _error("finops_unavailable", "Controle financeiro local indisponível.") from None
        try:
            from openai import OpenAI
            with OpenAI(api_key=self.key, base_url="https://api.openai.com/v1",
                        timeout=20.0, max_retries=0) as client:
                response = client.embeddings.create(model=MODEL, input=texts, dimensions=DIM)
            reported = getattr(response,"usage",None)
            usage = {"input_tokens":getattr(reported,"prompt_tokens",None),"output_tokens":0,
                     "total_tokens":getattr(reported,"total_tokens",None)}
            complete = True
            rows = sorted(response.data, key=lambda row: row.index)
            if [row.index for row in rows] != list(range(len(texts))):
                raise ValueError()
            return [row.embedding for row in rows]
        except Exception:
            raise _error("embedding_unavailable", "Provedor de embeddings indisponível.") from None
        finally:
            if entry:
                try:
                    store.settle(entry,usage,complete)
                except Exception:
                    import logging
                    logging.getLogger(__name__).warning("Não foi possível liquidar a reserva de embeddings.")


_OPENAI_ADAPTER = OpenAIEmbeddings


# Preserve test/local provider protocol and only charge the real API adapter.
def _embed(provider, texts, *, bind=None, project_id=None):
    try:
        if type(provider) is _OPENAI_ADAPTER:
            values = provider.embed(texts,bind=bind,project_id=project_id)
        else:
            values = provider.embed(texts)
        if not isinstance(values, (list, tuple)) or len(values) != len(texts):
            raise _error("embedding_invalid", "Quantidade de vetores inválida.")
        return [_normalize(value) for value in values]
    except k.KnowledgeError:
        raise
    except Exception:
        raise _error("embedding_unavailable", "Provedor de embeddings indisponível.") from None


def _verify(root, rows, secrets):
    """Check the canonical source and exact current chunks before use/transmission."""
    checked = {}
    result = []
    for row in rows:
        sid = row["source_id"]
        if sid not in checked:
            try:
                if policy.redact(row["relative_path"], secrets) != row["relative_path"]:
                    raise _error("sensitive_source", "Identificador protegido.")
                digest, body = k._read(root, row["relative_path"], secrets)
                checked[sid] = digest, {item[0]: item for item in k.chunks(body)}
            except k.KnowledgeError:
                checked[sid] = None
        current = checked[sid]
        expected = tuple(row[key] for key in ("ordinal", "start_line", "end_line", "chunk_hash", "body"))
        if (current and current[0] == row["content_hash"] and row["parser_version"] == k.PARSER_VERSION
                and current[1].get(row["ordinal"]) == expected
                and policy.redact(row["body"], secrets) == row["body"]):
            result.append(row)
    return result


def _public_hit(row):
    result = {key: row[key] for key in ("source_id", "ordinal", "start_line", "end_line", "chunk_hash",
                "body", "relative_path", "kind", "content_hash", "revision", "parser_version")}
    result["format"] = k.knowledge_formats.FORMATS.get(Path(row["relative_path"]).suffix.lower(), row["kind"])
    return result


class VectorKnowledge:
    def __init__(self, bind):
        self.bind = bind

    def status(self, project_id):
        with self.bind.connect() as db:
            k._scope(db, project_id)
            rows = db.exec_driver_sql("""SELECT c.source_id,COUNT(*) FROM ai_knowledge_vectors v
                JOIN ai_knowledge_chunks c ON c.id=v.chunk_id
                JOIN ai_knowledge_sources s ON s.project_id=c.project_id AND s.source_id=c.source_id
                WHERE c.project_id=? AND s.enabled=1 AND v.profile=? AND v.chunk_hash=c.chunk_hash
                GROUP BY c.source_id""", (project_id, PROFILE)).all()
            return {"mode": _mode(db, project_id), "profile": PROFILE,
                    "counts": dict(rows), "batch_size": BATCH, "max_vectors": MAX_VECTORS}

    def configure(self, project_id, mode, actor):
        k._actor(actor)
        if mode not in MODES:
            raise _error("invalid_mode", "Modo de busca inválido.")
        with self.bind.begin() as db:
            db.exec_driver_sql("BEGIN IMMEDIATE")
            k._scope(db, project_id)
            db.exec_driver_sql("""INSERT INTO ai_knowledge_vector_policy(project_id,mode) VALUES(?,?)
                ON CONFLICT(project_id) DO UPDATE SET mode=excluded.mode""", (project_id, mode))
            k._audit(db, project_id, "vector-policy", actor, mode, 0)
        return self.status(project_id)

    from .observability import observe_knowledge

    @observe_knowledge('embedding_index', method=True)
    def index(self, project_id, source_id, revision, actor, provider, *, secrets=()):
        """Embed at most one explicit batch, atomically publish only current chunks."""
        k._actor(actor)
        if type(project_id) is not int or project_id < 1:
            raise _error("invalid_scope", "Projeto inválido.")
        with _admit(project_id):
            return self._index(project_id, source_id, revision, actor, provider, secrets=secrets)

    def _index(self, project_id, source_id, revision, actor, provider, *, secrets):
        with self.bind.connect() as db:
            db.exec_driver_sql("BEGIN")
            root = k._scope(db, project_id)
            source = k._row(db, project_id, source_id)
            k._revision(source, revision)
            if _mode(db, project_id) == "lexical":
                raise _error("embedding_disabled", "Ative explicitamente a busca vetorial.")
            if not source["enabled"] or not source["content_hash"]:
                raise _error("source_disabled", "Indexe primeiro a fonte textual ativa.")
            rows = list(db.exec_driver_sql("SELECT " + _COLUMNS + _JOIN + """
                LEFT JOIN ai_knowledge_vectors v ON v.chunk_id=c.id
                WHERE c.project_id=? AND c.source_id=? AND s.enabled=1
                AND (v.chunk_id IS NULL OR v.profile<>? OR v.chunk_hash<>c.chunk_hash)
                ORDER BY c.ordinal LIMIT ?""", (project_id, source_id, PROFILE, BATCH)).mappings())
            count = db.exec_driver_sql("""SELECT COUNT(*) FROM ai_knowledge_vectors v
                JOIN ai_knowledge_chunks c ON c.id=v.chunk_id WHERE c.project_id=?""", (project_id,)).scalar()
            if count + len(rows) > MAX_VECTORS:
                raise _error("embedding_limit", "Limite vetorial por projeto atingido.")
        if not rows:
            return {"added": 0, **self.status(project_id)}
        if len(_verify(root, rows, secrets)) != len(rows):
            raise _error("revision_conflict", "Reindexe a fonte textual antes de gerar embeddings.")
        # Do not keep a database write lock during a network request.
        vectors = _embed(provider, [row["body"] for row in rows], bind=self.bind, project_id=project_id)
        if len(_verify(root, rows, secrets)) != len(rows):
            raise _error("revision_conflict", "A fonte mudou durante a geração de embeddings.")
        with self.bind.begin() as db:
            db.exec_driver_sql("BEGIN IMMEDIATE")
            if k._scope(db, project_id) != root or _mode(db, project_id) == "lexical":
                raise _error("revision_conflict", "A configuração de conhecimento mudou.")
            current = k._row(db, project_id, source_id)
            k._revision(current, revision)
            if not current["enabled"]:
                raise _error("source_disabled", "Fonte desativada.")
            count = db.exec_driver_sql("""SELECT COUNT(*) FROM ai_knowledge_vectors v
                JOIN ai_knowledge_chunks c ON c.id=v.chunk_id WHERE c.project_id=?""", (project_id,)).scalar()
            if count + len(rows) > MAX_VECTORS:
                raise _error("embedding_limit", "Limite vetorial por projeto atingido.")
            added = 0
            for row, vector in zip(rows, vectors):
                cur = db.exec_driver_sql("""SELECT chunk_hash,body FROM ai_knowledge_chunks
                    WHERE id=? AND project_id=? AND source_id=?""", (row["id"], project_id, source_id)).first()
                if not cur or tuple(cur) != (row["chunk_hash"], row["body"]):
                    raise _error("revision_conflict", "Segmento alterado durante a indexação.")
                cursor = db.exec_driver_sql("""INSERT INTO ai_knowledge_vectors
                    (chunk_id,profile,chunk_hash,vector) VALUES(?,?,?,?)
                    ON CONFLICT(chunk_id) DO UPDATE SET profile=excluded.profile,
                    chunk_hash=excluded.chunk_hash,vector=excluded.vector
                    WHERE ai_knowledge_vectors.profile<>excluded.profile OR ai_knowledge_vectors.chunk_hash<>excluded.chunk_hash""",
                    (row["id"], PROFILE, row["chunk_hash"], pack("<256f", *vector)))
                added += cursor.rowcount
            k._audit(db, project_id, source_id, actor, "vector_index", revision)
        return {"added": added, **self.status(project_id)}

    @observe_knowledge('retrieval', method=True)
    def search(self, project_id, query, provider, *, limit=k.MAX_RESULTS, secrets=(), expected_mode=None):
        if (not isinstance(query, str) or not query.strip() or len(query)>500
                or type(limit) is not int or not 1 <= limit <= k.MAX_RESULTS
                or policy.redact(query, secrets) != query):
            raise _error("invalid_query", "Consulta de conhecimento inválida.")
        lexical = lambda: k.Knowledge(self.bind).search(project_id, query, limit=limit, secrets=secrets)
        with self.bind.connect() as db:
            db.exec_driver_sql("BEGIN")
            root = k._scope(db, project_id)
            mode = _mode(db, project_id)
            if expected_mode is not None and mode != expected_mode:
                raise _error("policy_changed", "Modo de recuperação alterado. Confirme novamente a avaliação.")
            if mode == "lexical":
                return lexical(), {"mode": mode, "provider_called": False}
            rows = list(db.exec_driver_sql("SELECT " + _COLUMNS + ",v.vector" + _JOIN + """
                JOIN ai_knowledge_vectors v ON v.chunk_id=c.id
                WHERE c.project_id=? AND s.enabled=1 AND v.profile=? AND v.chunk_hash=c.chunk_hash
                LIMIT ?""", (project_id, PROFILE, MAX_VECTORS + 1)).mappings())
        if not rows or len(rows) > MAX_VECTORS:
            return lexical(), {"mode": "lexical", "requested_mode": mode,
                               "provider_called": False, "fallback": "vector_index_unavailable"}
        try:
            with _admit(project_id):
                query_vector = _embed(provider, [query], bind=self.bind, project_id=project_id)[0]
        except k.KnowledgeError as exc:
            return lexical(), {"mode": "lexical", "requested_mode": mode,
                               "provider_called": exc.code not in {"embedding_credentials", "embedding_busy", "finops_budget", "finops_rate_missing", "finops_unknown", "finops_unavailable"}, "fallback": exc.code}
        ranked = []
        for row in rows:
            try:
                score = fsum(a*b for a,b in zip(query_vector, unpack("<256f", row["vector"])))
            except (TypeError, ValueError, StructError):
                continue
            if isfinite(score) and score > 0:
                ranked.append((score, row))
        ranked.sort(key=lambda item: (-item[0], item[1]["source_id"], item[1]["ordinal"]))
        candidates = _verify(root, [row for _, row in ranked[:min(limit*4,40)]], secrets)
        with self.bind.connect() as db:
            db.exec_driver_sql("BEGIN")
            if k._scope(db, project_id) != root or _mode(db, project_id) != mode:
                return lexical(), {"mode": "lexical", "requested_mode": mode,
                                   "provider_called": True, "fallback": "policy_changed"}
            valid = []
            for row in candidates:
                current = db.exec_driver_sql("""SELECT revision,enabled FROM ai_knowledge_sources
                    WHERE project_id=? AND source_id=?""", (project_id,row["source_id"])).first()
                if current and tuple(current) == (row["revision"],1):
                    valid.append(_public_hit(row))
        if mode == "semantic":
            return valid[:limit], {"mode": mode, "provider_called": True}
        # Reciprocal rank fusion: no arbitrary mixing of BM25 and cosine units.
        scores = defaultdict(float)
        hits = {}
        for ranking in (lexical(), valid):
            for rank, row in enumerate(ranking, 1):
                key = (row["source_id"],row["ordinal"],row["revision"],row["chunk_hash"])
                scores[key] += 1/(60+rank)
                hits[key] = row
        result = [hits[key] for key in sorted(scores, key=lambda key: (-scores[key],key))[:limit]]
        return result, {"mode": mode, "provider_called": True}
