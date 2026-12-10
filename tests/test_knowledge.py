"""Knowledge Engine: opt-in ingestion, isolation, FTS lifecycle and API."""
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
import json
import os
from types import SimpleNamespace

import pytest
from sqlalchemy.orm import Session

from gitide_server.ai.knowledge import Knowledge, KnowledgeError, chunks, MAX_BYTES
from gitide_server.database import ActivityLog, Project, initialize_database
from gitide_server.persistence import create_sqlite_engine, copy_database


@pytest.fixture
def corpus(tmp_path):
    root = tmp_path / "first"
    other = tmp_path / "second"
    root.mkdir()
    other.mkdir()
    engine = create_sqlite_engine(tmp_path / "knowledge.db")
    initialize_database(engine)
    with Session(engine) as db:
        db.add_all([Project(id=1,name="first",path=str(root)), Project(id=2,name="second",path=str(other)),
                    Project(id=3,name="device",path="device",storage_kind="device")])
        db.commit()
    try:
        yield Knowledge(engine), engine, root, other
    finally:
        engine.dispose()


def test_registration_index_refresh_disable_remove_and_isolation(corpus):
    store, engine, root, other = corpus
    a = root / "readme.md"
    a.write_text("Arquitetura persistência WAL.\nPrimeiro projeto.", encoding="utf-8")
    (other / "readme.md").write_text("Arquitetura persistência. SEGUNDO", encoding="utf-8")
    first = store.register(1,"readme.md",7)
    second = store.register(2,"readme.md",7)
    sid = first["source_id"]
    assert first["status"] == "pending"
    assert store.search(1,"arquitetura") == []
    with pytest.raises(KnowledgeError, match="cadastrada"):
        store.register(1,"readme.md",7)
    indexed = store.index(1,sid,1,7)
    store.index(2,second["source_id"],1,7)
    assert indexed["status"] == "indexed" and indexed["revision"] == 2
    assert store.index(1,sid,2,7) == indexed
    hits = store.search(1,"arquitetura persistencia")
    assert len(hits) == 1 and hits[0]["source_id"] == sid
    assert hits[0]["start_line"] == 1 and hits[0]["end_line"] == 2
    assert "SEGUNDO" not in json.dumps(hits)
    assert "SEGUNDO" in store.search(2,"persistência")[0]["body"]
    with pytest.raises(KnowledgeError):
        store.index(2,sid,2,7)
    a.write_text("Nova arquitetura de cache.",encoding="utf-8")
    assert store.search(1,"WAL") == []  # stale snapshot never returned
    refreshed = store.index(1,sid,2,7)
    assert refreshed["revision"] == 3 and refreshed["content_hash"] != indexed["content_hash"]
    assert store.search(1,"WAL") == []
    assert store.search(1,"cache")[0]["revision"] == 3
    with pytest.raises(KnowledgeError,match="alterada"):
        store.enable(1,sid,2,False,7)
    disabled = store.enable(1,sid,3,False,7)
    assert disabled["status"] == "disabled" and disabled["chunk_count"] == 0
    assert store.search(1,"cache") == []
    with pytest.raises(KnowledgeError,match="Ative"):
        store.index(1,sid,4,7)
    assert store.enable(1,sid,4,True,7)["status"] == "pending"
    store.index(1,sid,5,7)
    store.remove(1,sid,6,7)
    assert store.list(1) == [] and store.search(1,"cache") == []
    assert a.read_text(encoding="utf-8") == "Nova arquitetura de cache."
    with Session(engine) as db:
        logs = db.query(ActivityLog).filter_by(project_id=1,action_type="AI_KNOWLEDGE").all()
        assert len(logs) == 7 and all("arquitetura" not in l.details and "readme" not in l.details for l in logs)
        db.delete(db.get(Project,2))
        db.commit()
    with engine.connect() as db:
        assert db.exec_driver_sql("SELECT COUNT(*) FROM ai_knowledge_sources").scalar() == 0
        assert db.exec_driver_sql("SELECT COUNT(*) FROM ai_knowledge_chunks").scalar() == 0
        assert db.exec_driver_sql("SELECT COUNT(*) FROM ai_knowledge_fts WHERE ai_knowledge_fts MATCH 'SEGUNDO'").scalar() == 0
        assert db.exec_driver_sql("PRAGMA foreign_key_check").all() == []


@pytest.mark.parametrize("path",["../other.md","C:/private.md","/absolute.md",".env",".git/config.txt",
    ".documents/agent/history.txt","node_modules/readme.md","outputs/test.md","secret.pem","auth.json",
    "file.md:stream","foo/../file.md","file.md.","NUL.txt","./file.md"])
def test_reject_protected_and_invalid_paths(corpus,path):
    store, _, root, _ = corpus
    with pytest.raises(KnowledgeError):
        store.register(1,path,7)
    assert store.list(1) == []


def test_device_and_link_denial(corpus):
    store, _, root, other = corpus
    target = other / "data.md"
    target.write_text("private",encoding="utf-8")
    os.link(target,root/"linked.md")
    with pytest.raises(KnowledgeError):
        store.register(1,"linked.md",7)
    with pytest.raises(KnowledgeError,match="locais"):
        store.register(3,"linked.md",7)
    with pytest.raises(KnowledgeError):
        store.register(999,"linked.md",7)


def test_secret_and_stale_content_not_retrievable(corpus):
    store,engine,root,_=corpus
    p=root/"notes.md"
    p.write_text("Example credential: saved-secret",encoding="utf-8")
    row=store.register(1,"notes.md",7)
    with pytest.raises(KnowledgeError,match="protegido"):
        store.index(1,row["source_id"],1,7,secrets=("saved-secret",))
    with engine.connect() as db:
        assert db.exec_driver_sql("SELECT COUNT(*) FROM ai_knowledge_chunks").scalar()==0
    p.write_text("Safe document",encoding="utf-8")
    indexed=store.index(1,row["source_id"],1,7)
    assert store.search(1,"safe",secrets=("Safe document",))==[]
    p.write_text("Safe document sk-"+"a"*32,encoding="utf-8")
    assert store.search(1,"safe")==[]
    with pytest.raises(KnowledgeError):
        store.index(1,row["source_id"],indexed["revision"],7)
    p.unlink()
    assert store.search(1,"safe")==[]


def test_parser_chunking_and_limits(corpus):
    store,_,root,_=corpus
    doc=root/".documents"/"business-editor"/"example.json"
    doc.parent.mkdir(parents=True)
    doc.write_text(json.dumps({"type":"doc","content":[{"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"Inventário"}]},{"type":"paragraph","content":[{"type":"text","text":"Regra de estoque"}]}]}),encoding="utf-8")
    row=store.register(1,".documents/business-editor/example.json",7)
    assert row["kind"]=="tiptap"
    store.index(1,row["source_id"],1,7)
    assert "## Inventário" in store.search(1,"inventario")[0]["body"]
    assert "Regra de estoque" in store.search(1,"estoque")[0]["body"]
    long="linha de teste\n"*500
    parts=list(chunks(long))
    assert parts==list(chunks(long))
    assert len(parts)>1 and all(len(item[-1])<=1600 for item in parts)
    assert parts[0][1]==1 and parts[-1][2]==500
    (root/"large.md").write_bytes(b"x"*(MAX_BYTES+1))
    with pytest.raises(KnowledgeError):
        store.register(1,"large.md",7)
    (root/"binary.md").write_bytes(b"\x00\xff")
    row=store.register(1,"binary.md",7)
    with pytest.raises(KnowledgeError):
        store.index(1,row["source_id"],1,7)
    with pytest.raises(KnowledgeError):
        store.search(1,"*")
    # User query is tokenized, not interpreted as FTS operators.
    assert store.search(1,'inventario OR "something"')==[]


def test_concurrent_mutation_and_atomic_rollback(corpus,monkeypatch):
    store,engine,root,_=corpus
    (root/"notes.md").write_text("arquitetura",encoding="utf-8")
    source=store.register(1,"notes.md",7)
    sid=source["source_id"]
    def change(enabled):
        try:
            return store.enable(1,sid,1,enabled,7)["status"]
        except KnowledgeError as exc:
            return exc.code
    with ThreadPoolExecutor(max_workers=2) as pool:
        results=list(pool.map(change,[False,False]))
    assert sorted(results)==["disabled","revision_conflict"]
    store.enable(1,sid,2,True,7)
    store.index(1,sid,3,7)
    (root/"notes.md").write_text("replacement",encoding="utf-8")
    from gitide_server.ai import knowledge
    def fail(*args):
        raise RuntimeError("simulated")
    monkeypatch.setattr(knowledge,"_audit",fail)
    with pytest.raises(RuntimeError,match="simulated"):
        store.index(1,sid,4,7)
    assert store.list(1)[0]["revision"]==4
    (root/"notes.md").write_text("arquitetura",encoding="utf-8")
    assert store.search(1,"arquitetura")
    assert store.search(1,"replacement")==[]


def test_upgrade_schema4_and_backup(tmp_path,monkeypatch):
    from gitide_server import database
    from gitide_server.ai.prompt_registry import Registry
    engine=create_sqlite_engine(tmp_path/"core.db")
    version=database.SCHEMA_VERSION
    try:
        monkeypatch.setattr(database,"SCHEMA_VERSION",4)
        initialize_database(engine)
        with Session(engine) as db:
            db.add(Project(id=1,name="existing",path=str(tmp_path)))
            db.commit()
        template=Registry(engine).publish(1,"native.agent","Preserve this",0,7)
        monkeypatch.setattr(database,"SCHEMA_VERSION",version)
        initialize_database(engine)
        initialize_database(engine)
        assert Registry(engine).resolve(1,"native.agent")==template
        (tmp_path/"notes.md").write_text("backup knowledge",encoding="utf-8")
        store=Knowledge(engine)
        row=store.register(1,"notes.md",7)
        store.index(1,row["source_id"],1,7)
        backup=tmp_path/"backup.db"
        assert copy_database(tmp_path/"core.db",backup)["integrity_ok"]
        restored=create_sqlite_engine(backup)
        try:
            assert Knowledge(restored).search(1,"knowledge")[0]["source_id"]==row["source_id"]
        finally:
            restored.dispose()
    finally:
        engine.dispose()


def test_admin_api(tmp_path,monkeypatch):
    from fastapi.testclient import TestClient
    from gitide_server import main
    from gitide_server.database import SessionLocal
    (tmp_path/"notes.md").write_text("api knowledge",encoding="utf-8")
    with SessionLocal() as db:
        p=Project(name="knowledge-api-test",path=str(tmp_path))
        db.add(p)
        db.commit()
        pid=p.id
    actor=[None]
    monkeypatch.setattr(main,"get_current_user_from_request",lambda request:actor[0])
    monkeypatch.setattr(main.agent,"load_agent_config",lambda:{"api_key":"test-key"})
    headers={"Authorization":f"Bearer {main.API_KEY}"}
    base=f"/api/projects/{pid}/knowledge"
    try:
        with closing(TestClient(main.app)) as client:
            assert client.get(base+"/sources",headers=headers).status_code==403
            actor[0]=SimpleNamespace(id=7,role="member")
            assert client.post(base+"/search",headers=headers,json={"query":"knowledge"}).status_code==403
            actor[0]=SimpleNamespace(id=7,role="root")
            invalid=client.post(base+"/sources",headers=headers,json={"relative_path":{"private":"DO-NOT-ECHO"}})
            assert invalid.status_code==422 and "DO-NOT-ECHO" not in invalid.text
            response=client.post(base+"/sources",headers=headers,json={"relative_path":"notes.md"})
            assert response.status_code==200,response.text
            assert response.headers["cache-control"]=="no-store"
            path=base+"/sources/"+response.json()["source_id"]
            assert client.post(path+"/index",headers=headers,json={"expected_revision":1}).status_code==200
            assert client.post(path+"/index",headers=headers,json={"expected_revision":1}).status_code==409
            result=client.post(base+"/search",headers=headers,json={"query":"knowledge"})
            assert result.status_code==200 and result.json()["hits"][0]["body"]=="api knowledge"
            preview=client.post(base+"/context",headers=headers,json={"query":"knowledge"})
            assert preview.status_code==200
            assert preview.json()["provider_called"] is False
            assert json.loads(preview.json()["context"])[0]["text"]=="api knowledge"
            assert client.post(path+"/enabled",headers=headers,json={"expected_revision":2,"enabled":False}).status_code==200
            assert client.post(base+"/search",headers=headers,json={"query":"knowledge"}).json()=={"hits":[]}
            assert client.post(path+"/remove",headers=headers,json={"expected_revision":3}).json()=={"removed":True}
            assert client.get(base+"/sources",headers=headers).json()=={"sources":[]}
    finally:
        with SessionLocal() as db:
            db.delete(db.get(Project,pid))
            db.commit()


def test_context_budget_stable_citations_and_revalidation(corpus):
    from gitide_server.ai.knowledge_context import build_context
    from hashlib import sha256
    store,engine,root,other=corpus
    for i in range(7):
        path=f"doc{i}.md"
        (root/path).write_text("arquitetura "+("é"*1200),encoding="utf-8")
        row=store.register(1,path,7)
        store.index(1,row["source_id"],1,7)
    (other/"private.md").write_text("arquitetura SEGUNDO",encoding="utf-8")
    row=store.register(2,"private.md",7)
    store.index(2,row["source_id"],1,7)
    preview=build_context(engine,1,"arquitetura")
    assert preview==build_context(engine,1,"arquitetura")
    assert 1<=len(preview["references"])<=5
    assert preview["context_bytes"]==len(preview["context"].encode("utf-8"))<=8192
    assert "SEGUNDO" not in preview["context"]
    for ref,item in zip(preview["references"],json.loads(preview["context"])):
        assert ref["citation"]==item["citation"]
        assert ref["location_kind"]=="file_lines"
        assert sha256(item["text"].encode("utf-8")).hexdigest()==ref["chunk_hash"]
    ref=preview["references"][0]
    with engine.begin() as db:
        fake="arquitetura CORRUPTED"
        db.exec_driver_sql("UPDATE ai_knowledge_chunks SET body=?,chunk_hash=? WHERE project_id=? AND source_id=? AND ordinal=?",
            (fake,sha256(fake.encode()).hexdigest(),1,ref["source_id"],ref["ordinal"]))
    assert "CORRUPTED" not in build_context(engine,1,"arquitetura")["context"]
    (root/ref["relative_path"]).unlink()
    assert ref["source_id"] not in {x["source_id"] for x in build_context(engine,1,"arquitetura")["references"]}
