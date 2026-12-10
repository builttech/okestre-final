"""Automatic, bounded episodic learning from observed agent outcomes."""
import hashlib
import json
from datetime import timedelta
from uuid import uuid4
from .agent_memory import stamp, iso, terms
from .agent_studio import Store as Studio, reference
from .evaluation import EvalError, invalid
from .policy import redact

OUTCOMES = ("approved", "unverified", "review", "blocked", "failed", "checks_passed", "checks_failed")
POSITIVE = ("approved", "checks_passed")
MAX_AGENT = 100
MAX_PROJECT = 1000
DAYS = 30

def install(db):
    db.exec_driver_sql("""CREATE TABLE ai_agent_episodes (
        id TEXT PRIMARY KEY, project_id INTEGER NOT NULL, agent_id TEXT NOT NULL,
        revision INTEGER NOT NULL, actor INTEGER NOT NULL, source TEXT NOT NULL,
        run_id TEXT NOT NULL, node_id TEXT NOT NULL, outcome TEXT NOT NULL,
        decision_id TEXT, task TEXT NOT NULL, example TEXT NOT NULL, fingerprint TEXT NOT NULL,
        created_at TEXT NOT NULL, expires_at TEXT NOT NULL,
        UNIQUE(project_id,agent_id,actor,source,run_id,node_id,outcome),
        FOREIGN KEY(project_id,agent_id,revision) REFERENCES ai_studio_agent_versions(project_id,agent_id,revision) ON DELETE CASCADE)""")
    db.exec_driver_sql("CREATE INDEX ix_agent_episodes_scope ON ai_agent_episodes(project_id,agent_id,actor,expires_at)")

def lesson(outcome):
    return {
        "approved":"Exemplo que passou nos critérios do Quality Gate; não é prova de correção factual.",
        "checks_passed":"Exemplo que passou nos critérios locais do Playground; não é aprovação formal.",
        "unverified":"Execução concluída sem avaliação; trate o exemplo como hipótese, verifique novamente.",
        "review":"O Quality Gate exigiu revisão. Não reutilize a resposta anterior sem nova validação.",
        "blocked":"O Quality Gate bloqueou o resultado. Verifique os requisitos antes de prosseguir.",
        "failed":"A etapa falhou. Verifique condições e resultado antes de repetir.",
        "checks_failed":"Os critérios locais não foram satisfeitos. Reavalie o formato e os requisitos."
    }[outcome]

class Store:
    def __init__(self, bind):
        self.bind = bind

    def record(self, pid, actor, fields, source, run_id, node_id, task, output, outcome, decision_id=None, secrets=()):
        if fields.get("memory_mode") not in ("persistent","semantic"):
            return None
        aid, rev = reference(fields.get("agent_ref"))
        saved = Studio(self.bind).get(pid, aid, rev)
        if not any(n["id"]=="memory" and n["fields"]["mode"]==fields["memory_mode"] for n in saved["definition"]["nodes"]):
            return None
        if source not in ("workflow","playground","chat") or outcome not in OUTCOMES:
            raise invalid("Origem ou resultado de experiência inválido.")
        # Reject the entire candidate if known secrets are present, before truncation.
        # Never persist failed/blocked output. No tools, files or full traces stored.
        if not isinstance(task,str) or not isinstance(output,str) or redact(task,secrets)!=task or redact(output,secrets)!=output:
            return None
        task = task.strip()[:500]
        example = output.strip()[:700] if outcome in (*POSITIVE,"unverified") else ""
        if not task:
            return None
        fingerprint = hashlib.sha256(json.dumps([rev,outcome,task,example],ensure_ascii=False).encode("utf-8")).hexdigest()
        current = stamp()
        created, expires = iso(current), iso(current+timedelta(days=DAYS))
        scope = (pid,aid,actor)
        with self.bind.begin() as db:
            db.exec_driver_sql("BEGIN IMMEDIATE")
            db.exec_driver_sql("DELETE FROM ai_agent_episodes WHERE project_id=? AND actor=? AND expires_at<=?",(pid,actor,created))
            existing = db.exec_driver_sql("""SELECT id FROM ai_agent_episodes WHERE project_id=? AND agent_id=? AND actor=?
                AND source=? AND run_id=? AND node_id=? AND outcome=?""",(*scope,source,run_id,node_id,outcome)).scalar()
            if existing:
                return existing
            count = db.exec_driver_sql("SELECT COUNT(*) FROM ai_agent_episodes WHERE project_id=? AND agent_id=? AND actor=?",scope).scalar()
            if count>=MAX_AGENT:
                db.exec_driver_sql("""DELETE FROM ai_agent_episodes WHERE id IN (
                    SELECT id FROM ai_agent_episodes WHERE project_id=? AND agent_id=? AND actor=? ORDER BY created_at,id LIMIT ?)""",(*scope,count-MAX_AGENT+1))
            if db.exec_driver_sql("SELECT COUNT(*) FROM ai_agent_episodes WHERE project_id=? AND expires_at>?",(pid,created)).scalar()>=MAX_PROJECT:
                return None
            key=uuid4().hex
            db.exec_driver_sql("INSERT INTO ai_agent_episodes VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                (key,pid,aid,rev,actor,source,run_id,node_id,outcome,decision_id,task,example,fingerprint,created,expires))
        return key

    def list(self,pid,aid,actor,secrets=()):
        Studio(self.bind).get(pid,aid)
        with self.bind.connect() as db:
            rows=db.exec_driver_sql("""SELECT id,revision,source,run_id,node_id,outcome,decision_id,task,example,fingerprint,created_at,expires_at
                FROM ai_agent_episodes WHERE project_id=? AND agent_id=? AND actor=? AND expires_at>?
                ORDER BY created_at DESC,id DESC LIMIT ?""",(pid,aid,actor,iso(stamp()),MAX_AGENT)).mappings()
            return [dict(r,lesson=lesson(r["outcome"])) for r in rows
                if redact(r["task"],secrets)==r["task"] and redact(r["example"],secrets)==r["example"]]

    def delete(self,pid,aid,actor,key):
        with self.bind.begin() as db:
            result=db.exec_driver_sql("DELETE FROM ai_agent_episodes WHERE project_id=? AND agent_id=? AND actor=? AND id=?",(pid,aid,actor,key))
            if result.rowcount!=1:
                raise EvalError("eval_missing","Experiência não encontrada.")
        return {"deleted":True}

    def retrieve(self,pid,aid,actor,query,secrets=()):
        # Consolidate identical experiences for retrieval, preserving individual provenance.
        groups={}
        for row in self.list(pid,aid,actor,secrets):
            key=row["fingerprint"]
            if key not in groups:
                groups[key]=(row,0)
            first,count=groups[key]
            groups[key]=(first,count+1)
        query_terms=terms(query)
        ranked=[]
        for row,count in groups.values():
            overlap=len(terms(row["task"]) & query_terms)
            if overlap:
                ranked.append((overlap, row["outcome"] in POSITIVE, count,row))
        ranked.sort(key=lambda x:x[:3],reverse=True)
        result=[]
        for _,_,count,row in ranked[:5]:
            result.append(self.as_context(row,count))
        return result

    @staticmethod
    def as_context(row,count):
        content="Experiência ("+row["outcome"]+"): "+row["lesson"]+" Tarefa: "+row["task"]
        if row["example"]:
            content+=" Exemplo anterior: "+row["example"]
        return {"id":row["id"],"content":content,"kind":"episode","outcome":row["outcome"],
            "occurrences":count,"source":row["source"],"revision":row["revision"]}
