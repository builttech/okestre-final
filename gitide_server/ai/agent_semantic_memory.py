"""Bounded semantic recall of private episodes using the existing embedding adapter."""
from math import fsum, log1p
from . import knowledge_vectors as vectors
from .agent_memory import terms, stamp, iso
from .policy import redact

MAX_NEW = 16
THRESHOLD = 0.40
BAD = {"blocked", "failed", "review", "checks_failed"}
GOOD = {"approved", "checks_passed"}

def install(db):
    db.exec_driver_sql("""CREATE TABLE ai_agent_episode_vectors (
        episode_id TEXT PRIMARY KEY REFERENCES ai_agent_episodes(id) ON DELETE CASCADE,
        profile TEXT NOT NULL, fingerprint TEXT NOT NULL,
        vector BLOB NOT NULL CHECK(length(vector)=1024))""")

def similarities(bind,pid,aid,actor,rows,query,provider,secrets=(),cache=False):
    if not rows or not query.strip() or redact(query,secrets)!=query:
        return {}, "lexical"
    if provider is None:
        return {}, "lexical_fallback"
    try:
        with vectors._admit(pid):
            with bind.connect() as db:
                stored=db.exec_driver_sql("""SELECT v.episode_id,v.fingerprint,v.vector
                    FROM ai_agent_episode_vectors v JOIN ai_agent_episodes e ON e.id=v.episode_id
                    WHERE e.project_id=? AND e.agent_id=? AND e.actor=? AND e.expires_at>? AND v.profile=?""",
                    (pid,aid,actor,iso(stamp()),vectors.PROFILE)).mappings()
                cached={r["episode_id"]:r for r in stored}
            valid={}
            pending=[]
            for row in rows:
                old=cached.get(row["id"])
                if old and old["fingerprint"]==row["fingerprint"]:
                    valid[row["id"]]=vectors._normalize(vectors.unpack("<256f",old["vector"]))
                else:
                    pending.append(row)
            pending=pending[:MAX_NEW]
            # Send only task descriptions, never prior answers, to the embedding service.
            query_vector,*new=vectors._embed(provider,[query[:4000],*[r["task"] for r in pending]],
                bind=bind,project_id=pid)
            for row,vector in zip(pending,new):
                valid[row["id"]]=vector
            if cache and pending:
                with bind.begin() as db:
                    for row,vector in zip(pending,new):
                        db.exec_driver_sql("""INSERT INTO ai_agent_episode_vectors(episode_id,profile,fingerprint,vector)
                            SELECT id,?,?,? FROM ai_agent_episodes
                            WHERE id=? AND project_id=? AND agent_id=? AND actor=? AND fingerprint=? AND expires_at>?
                            ON CONFLICT(episode_id) DO UPDATE SET profile=excluded.profile,fingerprint=excluded.fingerprint,vector=excluded.vector""",
                            (vectors.PROFILE,row["fingerprint"],vectors.pack("<256f",*vector),row["id"],pid,aid,actor,row["fingerprint"],iso(stamp())))
            return {key:fsum(a*b for a,b in zip(query_vector,vector)) for key,vector in valid.items()}, "hybrid"
    except Exception:
        # Credentials, budget, provider, invalid vectors or contention: preserve local recall.
        return {}, "lexical_fallback"

def rank(rows,query,scores):
    query_terms=terms(query)
    groups={}
    for row in rows:
        fingerprint=row["fingerprint"]
        if fingerprint not in groups:groups[fingerprint]=[row,0]
        groups[fingerprint][1]+=1
    outcomes={}
    for row,count in groups.values():
        key=" ".join(sorted(terms(row["task"])))
        outcomes.setdefault(key,set()).add(row["outcome"])
    ranked=[]
    for row,count in groups.values():
        task_terms=terms(row["task"])
        lexical=len(task_terms & query_terms)/max(1,len(task_terms | query_terms))
        semantic=scores.get(row["id"],-1)
        if not lexical and semantic<THRESHOLD:continue
        relevance=max(lexical,semantic if semantic>=THRESHOLD else 0)
        quality=0.12 if row["outcome"] in GOOD else 0.03 if row["outcome"]=="unverified" else 0
        age=max(0,(stamp()-__import__("datetime").datetime.fromisoformat(row["created_at"])).total_seconds()/86400)
        score=relevance+quality+min(0.10,log1p(count)*0.03)-min(0.12,age*0.004)
        observed=outcomes[" ".join(sorted(task_terms))]
        conflict=bool(observed & GOOD and observed & BAD)
        ranked.append((score,row,count,conflict,semantic))
    ranked.sort(key=lambda entry:entry[0],reverse=True)
    return ranked[:5]
