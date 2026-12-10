"""Explicitly curated, private agent memory. No implicit writes or provider calls."""
import re
from datetime import datetime, timedelta, timezone
from uuid import uuid4
from .evaluation import EvalError, invalid, integer, safe_text
from .agent_studio import Store as Studio, reference
from .policy import redact

MAX_PER_AGENT = 100
MAX_PER_PROJECT = 1000
MAX_CONTEXT = 4000
MAX_TEXT = 1000

def install(db):
    db.exec_driver_sql("""CREATE TABLE ai_agent_memory (
        id TEXT PRIMARY KEY, project_id INTEGER NOT NULL, agent_id TEXT NOT NULL,
        actor INTEGER NOT NULL, content TEXT NOT NULL, created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        FOREIGN KEY(project_id,agent_id) REFERENCES ai_studio_agents(project_id,id) ON DELETE CASCADE)""")
    db.exec_driver_sql("CREATE INDEX ix_agent_memory_scope ON ai_agent_memory(project_id,agent_id,actor,expires_at)")

def stamp():
    return datetime.now(timezone.utc)

def iso(value):
    return value.isoformat(timespec="milliseconds")

def terms(value):
    return set(re.findall(r"[^\W_]{3,}", value.casefold()))

class Store:
    def __init__(self, bind):
        self.bind = bind

    def list(self, pid, aid, actor, secrets=()):
        Studio(self.bind).get(pid, aid)
        with self.bind.connect() as db:
            rows = db.exec_driver_sql("""SELECT id,content,created_at,expires_at FROM ai_agent_memory
                WHERE project_id=? AND agent_id=? AND actor=? AND expires_at>?
                ORDER BY created_at DESC,id DESC LIMIT ?""",
                (pid, aid, actor, iso(stamp()), MAX_PER_AGENT)).mappings()
            return [dict(row) for row in rows if redact(row["content"], secrets)==row["content"]]

    def add(self, pid, aid, actor, content, days=30, secrets=()):
        Studio(self.bind).get(pid, aid)
        content = safe_text(content, secrets, MAX_TEXT).strip()
        integer(days, 1, 90)
        now = stamp()
        key = uuid4().hex
        created, expires = iso(now), iso(now + timedelta(days=days))
        with self.bind.begin() as db:
            db.exec_driver_sql("BEGIN IMMEDIATE")
            db.exec_driver_sql("DELETE FROM ai_agent_memory WHERE project_id=? AND actor=? AND expires_at<=?", (pid, actor, created))
            scope = (pid, aid, actor)
            if db.exec_driver_sql("SELECT COUNT(*) FROM ai_agent_memory WHERE project_id=? AND agent_id=? AND actor=?", scope).scalar() >= MAX_PER_AGENT:
                raise invalid("Limite de memórias privadas atingido.")
            if db.exec_driver_sql("SELECT COUNT(*) FROM ai_agent_memory WHERE project_id=? AND expires_at>?", (pid, created)).scalar() >= MAX_PER_PROJECT:
                raise invalid("Limite de memórias do projeto atingido.")
            if db.exec_driver_sql("SELECT 1 FROM ai_agent_memory WHERE project_id=? AND agent_id=? AND actor=? AND content=?", (*scope, content)).first():
                raise EvalError("eval_conflict", "Memória já cadastrada.")
            db.exec_driver_sql("INSERT INTO ai_agent_memory VALUES (?,?,?,?,?,?,?)", (key, pid, aid, actor, content, created, expires))
        return dict(id=key, content=content, created_at=created, expires_at=expires)

    def delete(self, pid, aid, actor, key):
        with self.bind.begin() as db:
            result = db.exec_driver_sql("DELETE FROM ai_agent_memory WHERE project_id=? AND agent_id=? AND actor=? AND id=?", (pid, aid, actor, key))
            if result.rowcount != 1:
                raise EvalError("eval_missing", "Memória não encontrada.")
        return {"deleted": True}

    def retrieve(self, pid, actor, fields, query, secrets=(), *, config=None, cache=False, diagnostics=None, shared_grants=None):
        if fields.get("memory_mode") not in ("persistent","semantic"):
            return []
        aid, rev = reference(fields.get("agent_ref"))
        saved = Studio(self.bind).get(pid, aid, rev)
        if not any(n["id"]=="memory" and n["fields"]["mode"]==fields["memory_mode"] for n in saved["definition"]["nodes"]):
            return []
        query_terms = terms(query)
        ranked = [(len(terms(row["content"]) & query_terms), row) for row in self.list(pid, aid, actor, secrets)]
        from .agent_shared_memory import Store as Shared
        shared=Shared(self.bind).retrieve(pid,actor,aid,query,secrets,allowed=shared_grants)
        result, size = [], 0
        # Reserve room for up to two relevant authorized shared episodes.
        for entry in shared:
            length=len(entry["content"].encode("utf-8"))
            if size+length<=MAX_CONTEXT:
                result.append(entry)
                size+=length
        if diagnostics is not None and result:diagnostics["shared_count"]=len(result)
        for score, row in sorted(ranked, key=lambda pair: pair[0], reverse=True):
            if not score or len(result)>=5:
                break
            length = len(row["content"].encode("utf-8"))
            if size+length>MAX_CONTEXT:
                continue
            size += length
            result.append({"id":row["id"],"content":row["content"]})
        from .agent_episodes import Store as Episodes
        episodes=Episodes(self.bind)
        if fields["memory_mode"]=="semantic":
            from . import agent_semantic_memory as semantic
            from .knowledge_vectors import OpenAIEmbeddings
            rows=episodes.list(pid,aid,actor,secrets)
            provider=OpenAIEmbeddings(config) if config is not None else None
            scores,mode=semantic.similarities(self.bind,pid,aid,actor,rows,query,provider,secrets,cache)
            if diagnostics is not None:diagnostics.update(mode=mode,indexed=len(scores),candidates=len(rows))
            ranked=semantic.rank(rows,query,scores)
            recalled=[]
            for score,row,count,conflict,similarity in ranked:
                episode=episodes.as_context(row,count)
                episode.update(retrieval=mode,relevance=round(score,4),mixed_outcomes=conflict)
                if conflict:episode["content"]+=" Atenção: existem resultados positivos e negativos para tarefa semelhante; revalide antes de reutilizar."
                recalled.append(episode)
        else:
            recalled=episodes.retrieve(pid,aid,actor,query,secrets)
            if diagnostics is not None:diagnostics["mode"]="lexical"
        for episode in recalled:
            length=len(episode["content"].encode("utf-8"))
            if len(result)>=5:
                break
            if size+length<=MAX_CONTEXT:
                result.append(episode)
                size+=length
        return result
