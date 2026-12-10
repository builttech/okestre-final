"""Semantic memory uses scoped, bounded embeddings and deterministic ranking."""
import asyncio
import json
import pytest
from test_evaluation import corpus
from test_agent_memory import make
from test_agent_studio_extensions import ref
from test_agent_playground import event
from gitide_server.ai import agent_episodes as ep, agent_memory as mem, agent_playground as pg
from gitide_server.ai import knowledge_vectors as vectors
from gitide_server.ai.evaluation import EvalError

class FakeEmbeddings:
    calls=[]
    def __init__(self,config):pass
    def embed(self,texts):
        self.calls.append(list(texts))
        return [[1.0,0.0]+[0.0]*254 if any(w in text.lower() for w in ("automóvel","veículo")) else [0.0,1.0]+[0.0]*254 for text in texts]

def setup(corpus,monkeypatch):
    engine,_=corpus
    FakeEmbeddings.calls=[]
    monkeypatch.setattr(vectors,"OpenAIEmbeddings",FakeEmbeddings)
    a=make(engine,"semantic")
    fields={"agent_ref":ref(a),"memory_mode":"semantic"}
    return engine,a,fields,ep.Store(engine),mem.Store(engine)

def test_semantic_recall_cache_scope_and_delete(corpus,monkeypatch):
    engine,a,f,s,m=setup(corpus,monkeypatch)
    aid=a["agent_id"]
    key=s.record(1,7,f,"workflow","r1","n","Automóvel elétrico","Exemplo anterior aprovado","approved","gate")
    s.record(1,7,f,"workflow","r2","n","Relatório mensal","Irrelevante","approved","gate")
    s.record(1,8,f,"workflow","r3","n","Automóvel segredo outro usuário","Não compartilhar","unverified")
    s.record(1,7,f,"workflow","r4","n","Automóvel segredo-teste","Privado","unverified")
    d={}
    results=m.retrieve(1,7,f,"Veículo",("segredo-teste",),config={},cache=True,diagnostics=d)
    assert d=={"mode":"hybrid","indexed":2,"candidates":2}
    assert [x["id"] for x in results]==[key]
    assert "Exemplo anterior aprovado" in results[0]["content"]
    assert "Exemplo anterior aprovado" not in str(FakeEmbeddings.calls)
    assert "segredo" not in str(FakeEmbeddings.calls)
    assert len(FakeEmbeddings.calls[0])==3
    m.retrieve(1,7,f,"Veículo",("segredo-teste",),config={},cache=True)
    assert FakeEmbeddings.calls[-1]==["Veículo"]
    with pytest.raises(EvalError):m.retrieve(2,7,f,"Veículo",config={})
    s.delete(1,aid,7,key)
    with engine.connect() as db:
        assert db.exec_driver_sql("SELECT COUNT(*) FROM ai_agent_episode_vectors WHERE episode_id=?",(key,)).scalar()==0

def test_fallback_outcome_conflicts_and_learning(corpus,monkeypatch):
    engine,a,f,s,m=setup(corpus,monkeypatch)
    s.record(1,7,f,"workflow","r1","n","Automóvel elétrico","Resposta válida","approved","gate")
    s.record(1,7,f,"workflow","r2","n","Automóvel elétrico","Resposta bloqueada","blocked","gate")
    s.record(1,7,f,"workflow","r3","n","Automóvel elétrico","Resposta válida","approved","gate")
    class Broken(FakeEmbeddings):
        def embed(self,texts):raise RuntimeError("offline")
    monkeypatch.setattr(vectors,"OpenAIEmbeddings",Broken)
    d={}
    results=m.retrieve(1,7,f,"Automóvel",config={},diagnostics=d)
    assert d["mode"]=="lexical_fallback"
    assert results[0]["outcome"]=="approved" and results[0]["occurrences"]==2
    assert all(x["mixed_outcomes"] for x in results)
    assert "Resposta bloqueada" not in json.dumps(results,ensure_ascii=False)
    assert m.retrieve(1,7,dict(f,memory_mode="persistent"),"Automóvel",config={})==[]

def test_playground_semantic_authorized_read_only(corpus,monkeypatch,tmp_path):
    engine,a,f,s,m=setup(corpus,monkeypatch)
    s.record(1,7,f,"workflow","r1","n","Automóvel","Histórico aprovado","approved","gate")
    config={"provider":"codex-cli","enabled_tools":["read_file"]}
    _,plan=pg.plan(engine,1,ref(a),config)
    assert plan[0]["memory_embedding_profile"]==vectors.PROFILE
    async def stage(cfg,context):
        payload=json.loads(context.split("\n",1)[1])
        assert len(payload["private_memories"])==1
        yield event("final",content="READY")
    result=asyncio.run(pg.execute(engine,1,tmp_path,ref(a),"Veículo",config,stage,confirmed_plan=plan,memory_actor=7))
    assert result["status"]=="completed"
    assert result["stages"][0]["memory_retrieval"]["mode"]=="hybrid"
    assert len(s.list(1,a["agent_id"],7))==1
    with engine.connect() as db:assert db.exec_driver_sql("SELECT COUNT(*) FROM ai_agent_episode_vectors").scalar()==0
