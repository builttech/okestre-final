"""Vector search acceptance with synthetic data and no network or API charges."""
import json

import pytest
from sqlalchemy.orm import Session

from gitide_server import database
from gitide_server.ai import knowledge_vectors as v
from gitide_server.ai.knowledge import Knowledge, KnowledgeError
from gitide_server.ai.knowledge_context import KnowledgeSession, build_context
from gitide_server.persistence import create_sqlite_engine


class Fake:
    def __init__(self):
        self.calls = []

    def embed(self, texts):
        self.calls.append(list(texts))
        return [[float("automóvel" in t or "carro" in t or "veículo" in t),
                 float("banana" in t)] + [0.0]*(v.DIM-2) for t in texts]


@pytest.fixture
def corpus(tmp_path):
    engine = create_sqlite_engine(tmp_path/"core.db")
    database.initialize_database(engine)
    for i in (1,2):
        root = tmp_path/str(i)
        root.mkdir()
        with Session(engine) as db:
            db.add(database.Project(id=i,name=str(i),path=str(root)))
            db.commit()
    try:
        yield engine,tmp_path,Knowledge(engine),v.VectorKnowledge(engine)
    finally:
        engine.dispose()


def add(corpus,pid,name,body):
    engine,root,k,store = corpus
    path = root/str(pid)/name
    path.write_text(body,encoding="utf-8")
    row = k.register(pid,name,7)
    return k.index(pid,row["source_id"],row["revision"],7),path


def test_opt_in_index_semantic_hybrid_lifecycle(corpus):
    engine,root,k,store = corpus
    row,path = add(corpus,1,"cars.md","Manutenção de automóvel")
    second,_ = add(corpus,1,"fruit.md","banana")
    private,_ = add(corpus,2,"private.md","veículo SEGUNDO")
    fake = Fake()
    assert store.status(1)["mode"] == "lexical"
    assert store.search(1,"carro",fake)[0] == []
    assert not fake.calls
    with pytest.raises(KnowledgeError,match="explicitamente"):
        store.index(1,row["source_id"],row["revision"],7,fake)
    store.configure(1,"semantic",7)
    store.configure(2,"semantic",7)
    assert store.index(1,row["source_id"],row["revision"],7,fake)["added"] == 1
    assert store.index(1,second["source_id"],second["revision"],7,fake)["added"] == 1
    store.index(2,private["source_id"],private["revision"],7,fake)
    calls = len(fake.calls)
    assert store.index(1,row["source_id"],row["revision"],7,fake)["added"] == 0
    assert len(fake.calls) == calls
    hits,meta = store.search(1,"carro",fake)
    assert meta["mode"] == "semantic" and len(hits) == 1 and hits[0]["source_id"] == row["source_id"]
    assert "SEGUNDO" not in json.dumps(hits)
    store.configure(1,"hybrid",7)
    hits,meta = store.search(1,"automóvel",fake)
    assert len(hits) == 1 and meta["mode"] == "hybrid"
    path.write_text("banana",encoding="utf-8")
    assert store.search(1,"carro",fake)[0] == []
    new = k.index(1,row["source_id"],row["revision"],7)
    assert row["source_id"] not in store.status(1)["counts"]
    store.index(1,row["source_id"],new["revision"],7,fake)
    k.enable(1,row["source_id"],new["revision"],False,7)
    assert row["source_id"] not in store.status(1)["counts"]
    k.remove(1,second["source_id"],second["revision"],7)
    assert store.status(1)["counts"] == {}
    assert store.status(2)["counts"] == {private["source_id"]:1}
    with engine.connect() as db:
        assert db.exec_driver_sql("PRAGMA foreign_key_check").all() == []


def test_fallback_corruption_and_protected_data(corpus):
    engine,root,k,store = corpus
    row,path = add(corpus,1,"cars.md","automóvel seguro")
    store.configure(1,"hybrid",7)
    fake = Fake()
    assert store.search(1,"automóvel",fake)[1]["fallback"] == "vector_index_unavailable"
    assert not fake.calls
    with pytest.raises(KnowledgeError):
        store.index(1,row["source_id"],row["revision"],7,fake,secrets=("seguro",))
    assert not fake.calls
    class Invalid:
        def embed(self,texts):
            return [[float("nan")]*v.DIM for _ in texts]
    with pytest.raises(KnowledgeError):
        store.index(1,row["source_id"],row["revision"],7,Invalid())
    assert store.status(1)["counts"] == {}
    store.index(1,row["source_id"],row["revision"],7,fake)
    hits,meta = store.search(1,"automóvel",Invalid())
    assert hits and meta["fallback"] == "embedding_invalid"
    with pytest.raises(KnowledgeError):
        store.search(1,"seguro",fake,secrets=("seguro",))
    with engine.begin() as db:
        db.exec_driver_sql("UPDATE ai_knowledge_chunks SET body='CORRUPTED' WHERE project_id=1")
    assert store.search(1,"carro",fake)[0] == []
    store.configure(1,"lexical",7)
    calls = len(fake.calls)
    store.search(1,"carro",fake)
    assert len(fake.calls) == calls


def test_revision_race_and_batch(corpus):
    engine,root,k,store = corpus
    row,path = add(corpus,1,"big.md","automóvel "*6000)
    assert row["chunk_count"] > v.BATCH
    store.configure(1,"hybrid",7)
    class Race(Fake):
        def embed(self,texts):
            k.enable(1,row["source_id"],row["revision"],False,7)
            return super().embed(texts)
    with pytest.raises(KnowledgeError):
        store.index(1,row["source_id"],row["revision"],7,Race())
    assert not store.status(1)["counts"]
    enabled = k.enable(1,row["source_id"],row["revision"]+1,True,7)
    row = k.index(1,row["source_id"],enabled["revision"],7)
    fake=Fake()
    assert store.index(1,row["source_id"],row["revision"],7,fake)["added"] == v.BATCH
    assert store.index(1,row["source_id"],row["revision"],7,fake)["added"] == min(v.BATCH,row["chunk_count"]-v.BATCH)
    assert max(map(len,fake.calls)) <= v.BATCH


def test_rag_opt_in_and_citations(corpus,monkeypatch):
    engine,root,k,store = corpus
    row,_ = add(corpus,1,"cars.md","automóvel")
    fake=Fake()
    store.configure(1,"semantic",7)
    store.index(1,row["source_id"],row["revision"],7,fake)
    monkeypatch.setattr(v,"OpenAIEmbeddings",lambda config:fake)
    config={"api_key":"fake-test-key"}
    preview=build_context(engine,1,"carro",config=config)
    assert preview["provider_called"] and preview["references"]
    assert preview["retrieval"]["mode"] == "semantic"
    session=KnowledgeSession(engine,1,config)
    answer=json.loads(session.query("carro"))
    citation=answer["evidence"][0]["citation"]
    assert citation == preview["references"][0]["citation"]
    assert answer["retrieval"]["mode"] == "semantic"
    assert session.validate_answer(citation)==citation
    assert not build_context(engine,1,"carro")["provider_called"]


def test_migration_5_to_6(tmp_path,monkeypatch):
    engine=create_sqlite_engine(tmp_path/"legacy.db")
    with monkeypatch.context() as m:
        m.setattr(database,"SCHEMA_VERSION",5)
        database.initialize_database(engine)
        with Session(engine) as db:
            db.add(database.Project(id=1,name="old",path=str(tmp_path)))
            db.commit()
        path=tmp_path/"old.md"
        path.write_text("automóvel",encoding="utf-8")
        k=Knowledge(engine)
        row=k.register(1,"old.md",7)
        k.index(1,row["source_id"],row["revision"],7)
    database.initialize_database(engine)
    database.initialize_database(engine)
    assert v.VectorKnowledge(engine).status(1)["mode"]=="lexical"
    assert Knowledge(engine).search(1,"automóvel")[0]["source_id"]==row["source_id"]
    engine.dispose()


def test_unchanged_chunks_keep_vectors_on_reindex(corpus):
    engine,root,k,store = corpus
    row,path = add(corpus,1,"multi.md","automóvel "*600+"\n"+"banana "*600)
    store.configure(1,"hybrid",7)
    fake = Fake()
    store.index(1,row["source_id"],row["revision"],7,fake)
    old_count = store.status(1)["counts"][row["source_id"]]
    path.write_text(path.read_text(encoding="utf-8")+"banana novo",encoding="utf-8")
    new = k.index(1,row["source_id"],row["revision"],7)
    preserved = store.status(1)["counts"][row["source_id"]]
    assert 0 < preserved < old_count
    result = store.index(1,new["source_id"],new["revision"],7,fake)
    assert result["added"] == new["chunk_count"]-preserved
    assert result["counts"][new["source_id"]] == new["chunk_count"]


def test_vector_api_admin_opt_in_and_retrieval(tmp_path, monkeypatch):
    from contextlib import closing
    from types import SimpleNamespace
    from fastapi.testclient import TestClient
    from gitide_server import main
    (tmp_path/"cars.md").write_text("automóvel", encoding="utf-8")
    with database.SessionLocal() as db:
        project=database.Project(name="vector-api-test",path=str(tmp_path))
        db.add(project)
        db.commit()
        pid=project.id
    fake=Fake()
    actor=[SimpleNamespace(id=7,role="member")]
    monkeypatch.setattr(main,"get_current_user_from_request",lambda req:actor[0])
    monkeypatch.setattr(main.agent,"load_agent_config",lambda:{"api_key":"synthetic-test"})
    monkeypatch.setattr(v,"OpenAIEmbeddings",lambda config:fake)
    base=f"/api/projects/{pid}/knowledge"
    headers={"Authorization":f"Bearer {main.API_KEY}"}
    try:
        with closing(TestClient(main.app)) as client:
            assert client.get(base+"/vectors",headers=headers).status_code==403
            assert client.post(base+"/vectors",headers=headers,json={"mode":"hybrid"}).status_code==403
            actor[0]=SimpleNamespace(id=7,role="root")
            assert client.get(base+"/vectors",headers=headers).json()["mode"]=="lexical"
            source=client.post(base+"/sources",headers=headers,json={"relative_path":"cars.md"}).json()
            path=base+"/sources/"+source["source_id"]
            assert client.post(path+"/index",headers=headers,json={"expected_revision":1}).status_code==200
            assert client.post(path+"/vectors",headers=headers,json={"expected_revision":2}).status_code==422
            assert not fake.calls
            assert client.post(base+"/vectors",headers=headers,json={"mode":"hybrid"}).status_code==200
            result=client.post(path+"/vectors",headers=headers,json={"expected_revision":2})
            assert result.status_code==200,result.text
            assert result.json()["added"]==1
            assert result.headers["cache-control"]=="no-store"
            preview=client.post(base+"/context",headers=headers,json={"query":"carro"})
            assert preview.status_code==200,preview.text
            assert preview.json()["references"][0]["source_id"]==source["source_id"]
            assert preview.json()["retrieval"]["mode"]=="hybrid"
            assert client.post(base+"/vectors",headers=headers,json={"mode":"lexical"}).status_code==200
            calls=len(fake.calls)
            assert client.post(base+"/search",headers=headers,json={"query":"carro"}).json()=={"hits":[]}
            assert len(fake.calls)==calls
    finally:
        with database.SessionLocal() as db:
            db.delete(db.get(database.Project,pid))
            db.commit()
