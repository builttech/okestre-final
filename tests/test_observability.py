"""Phase 7 local tracing, privacy, project scope, persistence and policy."""
import asyncio
import json
from datetime import datetime, timezone, timedelta
from types import SimpleNamespace
import pytest
from sqlalchemy.orm import Session
from gitide_server import database
from gitide_server.ai import gateway, observability as o
from gitide_server.ai.knowledge import Knowledge
from gitide_server.ai.knowledge_context import build_context
from gitide_server.persistence import create_sqlite_engine


@pytest.fixture
def corpus(tmp_path):
    engine=create_sqlite_engine(tmp_path/"traces.db")
    database.initialize_database(engine)
    with Session(engine) as db:
        for i in (1,2):
            root=tmp_path/str(i);root.mkdir()
            db.add(database.Project(id=i,name=str(i),path=str(root)))
        db.commit()
    try:yield engine,tmp_path,o.TraceStore(engine)
    finally:engine.dispose()


def test_nested_trace_rag_privacy_and_scope(corpus):
    engine,root,store=corpus
    (root/"1"/"private-filename.md").write_text("private-content synthetic",encoding="utf-8")
    k=Knowledge(engine);source=k.register(1,"private-filename.md",7)
    k.index(1,source["source_id"],source["revision"],7)
    run=gateway.Run(gateway.PROVIDERS["openai"],gateway.Scope(1,"agent"))
    with o.span(run.trace,"tool","search_knowledge"):
        preview=build_context(engine,1,"synthetic",config={})
        assert preview["references"]
    with o.span(run.trace,"tool","private-tool-name") as meta:
        meta.update(outcome="private-error",secret="private-value")
    run.trace.tokens("api_reported",12,5,17)
    run.outcome="completed";run.tool_calls=2
    gateway.record_run(run,bind=engine)
    gateway.record_run(run,bind=engine)
    assert store.list(1)["summary"]["runs"]==1
    assert store.list(2)["runs"]==[]
    assert store.detail(2,run.id) is None
    detail=store.detail(1,run.id)
    assert detail["total_tokens"]==17
    assert detail["spans"][1]["parent_id"]==1
    assert detail["spans"][2]["parent_id"]==2
    assert detail["spans"][2]["mode"]=="lexical"
    assert detail["spans"][2]["hits"]==1
    assert "private-" not in json.dumps(detail)
    assert store.list(1,provider="codex-cli")["runs"]==[]


def test_retention_limits_pagination_and_disable(corpus,monkeypatch):
    engine,root,store=corpus
    monkeypatch.setattr(o,"MAX_TRACES",3)
    monkeypatch.setattr(o,"MAX_SPANS",2)
    for _ in range(5):
        t=o.Trace(1,"agent","openai")
        for i in range(3):
            with o.span(t,"tool","read_file"):pass
        t.persist(engine,"completed")
    first=store.list(1,limit=2)
    assert first["summary"]["runs"]==3 and len(first["runs"])==2
    assert len(store.list(1,limit=2,before=first["next_before"])["runs"])==1
    assert store.detail(1,t.run_id)["dropped_spans"]==1
    assert store.detail(1,t.run_id)["total_tokens"] is None
    store.configure(1,False,7)
    o.Trace(1,"agent","openai").persist(engine,"error")
    assert store.list(1)["summary"]["runs"]==3
    o.Trace(2,"agent","openai").persist(engine,"completed")
    with engine.begin() as db:
        old=(datetime.now(timezone.utc)-timedelta(days=8)).isoformat(timespec="milliseconds")
        db.exec_driver_sql("UPDATE ai_traces SET started_at=? WHERE project_id=1",(old,))
    assert not store.list(1)["runs"]
    store.clear(1)
    assert len(store.list(2)["runs"])==1


def test_provider_exception_and_thread_usage(corpus):
    engine,root,store=corpus
    trace=o.Trace(1,"agent","codex-cli")
    with pytest.raises(RuntimeError):
        with o.span(trace,"tool","read_file"):
            raise RuntimeError("secret error body")
    trace.tokens("codex_thread_observed",10,2,12)
    trace.tokens("codex_thread_observed",20,4,24)
    trace.persist(engine,"provider_error")
    row=store.detail(1,trace.run_id)
    assert row["total_tokens"]==24 and row["usage_kind"]=="codex_thread_observed"
    assert row["spans"][0]["outcome"]=="error"
    assert "secret" not in json.dumps(row)


def test_migration_6_to_7(tmp_path,monkeypatch):
    engine=create_sqlite_engine(tmp_path/"legacy.db")
    with monkeypatch.context() as m:
        m.setattr(database,"SCHEMA_VERSION",6)
        database.initialize_database(engine)
        with Session(engine) as db:
            db.add(database.Project(id=1,name="legacy",path=str(tmp_path)));db.commit()
    database.initialize_database(engine);database.initialize_database(engine)
    assert o.TraceStore(engine).list(1)["policy"]["enabled"]
    with engine.connect() as db:
        assert db.exec_driver_sql("SELECT MAX(version) FROM okestre_schema_migrations").scalar()==database.SCHEMA_VERSION
        assert not db.exec_driver_sql("PRAGMA foreign_key_check").all()
    engine.dispose()


def test_api_scope_and_authorization(monkeypatch,tmp_path):
    from contextlib import closing
    from fastapi.testclient import TestClient
    from gitide_server import main
    actor=[SimpleNamespace(id=7,role="member")]
    monkeypatch.setattr(main,"get_current_user_from_request",lambda req:actor[0])
    with database.SessionLocal() as db:
        p=database.Project(name="obs-test-one",path=str(tmp_path));q=database.Project(name="obs-test-two",path=str(tmp_path))
        db.add_all([p,q]);db.commit();pid,other=p.id,q.id
    trace=o.Trace(pid,"agent","openai");trace.persist(database.engine,"completed")
    headers={"Authorization":f"Bearer {main.API_KEY}"}
    base=f"/api/projects/{pid}/observability"
    try:
        with closing(TestClient(main.app)) as client:
            assert client.get(base,headers=headers).status_code==403
            assert client.delete(base,headers=headers).status_code==403
            actor[0].role="root"
            response=client.get(base,headers=headers)
            assert response.status_code==200 and response.headers["cache-control"]=="no-store"
            assert response.json()["summary"]["runs"]==1
            assert client.get(f"/api/projects/{other}/observability/runs/{trace.run_id}",headers=headers).status_code==404
            assert client.post(base+"/policy",headers=headers,json={"enabled":False,"retention_days":0}).status_code==422
            assert client.post(base+"/policy",headers=headers,json={"enabled":False,"retention_days":7}).status_code==200
            assert client.delete(base,headers=headers).status_code==200
            assert client.get(base,headers=headers).json()["runs"]==[]
    finally:
        with database.SessionLocal() as db:
            db.delete(db.get(database.Project,pid));db.delete(db.get(database.Project,other));db.commit()

def test_live_gateway_scope_and_retention_policy(corpus,monkeypatch):
    engine,root,store=corpus
    admission=gateway.Admission()
    monkeypatch.setattr(gateway,"ADMISSION",admission)
    first=gateway.Run(gateway.PROVIDERS["openai"],gateway.Scope(1))
    second=gateway.Run(gateway.PROVIDERS["codex-cli"],gateway.Scope(2))
    with admission.acquire(first),admission.acquire(second):
        with o.span(first.trace,"tool","read_file"):
            live=store.live(1)
            assert live["enabled"] and len(live["runs"])==1
            assert live["runs"][0]["run_id"]==first.id
            assert live["runs"][0]["spans"][0]["outcome"]=="running"
            assert second.id not in json.dumps(live)
            store.configure(1,False,30)
            assert store.live(1)=={"enabled":False,"runs":[]}
            store.configure(1,True,30)
        assert store.live(1)["runs"][0]["spans"][0]["outcome"]=="completed"
    assert store.live(1)["runs"]==[]
    assert store.live(2)["runs"]==[]

