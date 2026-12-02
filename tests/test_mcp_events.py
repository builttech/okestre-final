"""HTTP/MCP round trip with a signed, simulated Work webhook."""
import base64
import hashlib
import hmac
import json
import socket
import uuid
from types import SimpleNamespace

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from gitide_server.database import Base, Project
from gitide_server.mcp_connections import Connections
from gitide_server.mcp_oauth import OAuthStore
from gitide_server.mcp_server import create_mcp, mount_mcp
from gitide_server.mcp_events import Events, EVENT, deliver_https

SECRET = "whsec_" + base64.b64encode(b"k"*32).decode()
URL = "https://receiver.example.com/callback"


@pytest.fixture
def setup(tmp_path):
    engine = create_engine("sqlite:///" + str(tmp_path / "db.sqlite"))
    Base.metadata.create_all(engine)
    sessions = sessionmaker(bind=engine, expire_on_commit=False)
    root = tmp_path / "project"
    root.mkdir()
    (root / "hello.txt").write_text("before", encoding="utf-8")
    with sessions() as db:
        db.add(Project(id=14, name="Test project", path=str(root)))
        db.commit()
    store = OAuthStore(tmp_path / "oauth.db", "test-secret")
    connections = Connections(store)
    import time
    conn = connections.ensure("family", {"client_id": "chatgpt", "subject": "1",
        "project_ids": [14], "can_write": True, "expires_at": time.time()+3600}, "Work")
    grant = SimpleNamespace(subject="1", connection_id=conn, project_ids=[14], can_write=True)
    user = SimpleNamespace(id=1, role="root")
    oauth = SimpleNamespace(store=store, connections=connections, active_subject=lambda s: str(s)=="1",
        list_projects=lambda: [{"id":14,"name":"Test"}],
        current_user=lambda req: user if req.cookies.get("session")=="owner" else None,
        management_csrf=lambda req, user: "csrf")
    calls = []
    def webhook(url, headers, body):
        assert url == URL
        stamp, event_id = headers["webhook-timestamp"], headers["webhook-id"]
        expected = base64.b64encode(hmac.new(b"k"*32, event_id.encode()+b"."+stamp.encode()+b"."+body, hashlib.sha256).digest()).decode()
        assert headers["webhook-signature"] == "v1,"+expected
        obj = json.loads(body)
        calls.append(obj)
        if obj.get("type") == "verification":
            return 200, json.dumps({"challenge": obj["challenge"]}).encode()
        return 202, b"{}"
    events = Events(oauth, sessions, transport=webhook)
    _, transport, lifespan = create_mcp(lambda req: grant if req.headers.get("authorization") == "Bearer work" else False, sessions, events=events)
    app = FastAPI(lifespan=lifespan)
    app.router.routes.extend(events.routes())
    mount_mcp(app, transport)
    with TestClient(app, base_url="http://localhost", cookies={"session":"owner"}) as client:
        yield SimpleNamespace(client=client, calls=calls, grant=grant, root=root, events=events,
                              oauth=oauth, sessions=sessions, connection=conn)
    engine.dispose()


def rpc(s, method, params=None, auth=True):
    headers={"Accept":"application/json, text/event-stream","MCP-Protocol-Version":"2025-06-18"}
    if auth:
        headers["Authorization"]="Bearer work"
    return s.client.post("/mcp/",headers=headers,json={"jsonrpc":"2.0","id":1,"method":method,"params":params or {}})


def subscription(project=14, secret=SECRET):
    return {"name":EVENT,"arguments":{"project_id":project},"delivery":{"mode":"webhook","url":URL,"secret":secret}}


def tool(s,name,**args):
    response=rpc(s,"tools/call",{"name":name,"arguments":args})
    assert response.status_code == 200, response.text
    return response.json()["result"]


def submit(s,identifier):
    return s.client.post("/api/chatgpt/requests?project_id=14",headers={"X-CSRF-Token":"csrf"},
                         json={"action":"submit","id":identifier,"prompt":"Atualize hello.txt"})


def test_round_trip_and_existing_tools(setup):
    s=setup
    init=rpc(s,"initialize",{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"work","version":"1"}})
    assert "events" in init.json()["result"]["capabilities"], init.text
    assert rpc(s,"events/list",auth=False).status_code==401
    assert rpc(s,"events/list").json()["result"]["events"][0]["name"]==EVENT
    result=rpc(s,"events/subscribe",subscription()).json()
    assert result["result"]["id"], result
    assert rpc(s,"events/subscribe",subscription()).json()["result"]["id"] == result["result"]["id"]
    assert "error" in rpc(s,"events/subscribe",subscription(15)).json()
    identifier=uuid.uuid4().hex
    assert s.client.post("/api/chatgpt/requests?project_id=14",json={"action":"submit","id":identifier,"prompt":"x"}).status_code==403
    submitted=submit(s,identifier)
    assert submitted.status_code==200, submitted.text
    assert submitted.json()["status"]=="delivered"
    assert s.calls[-1]["data"]=={"project_id":14,"request_id":identifier}
    assert submit(s,identifier).json()["status"]=="delivered"
    assert len([c for c in s.calls if c.get("name")==EVENT])==1
    claim=tool(s,"chatgpt_claim_request",project_id=14,request_id=identifier)["structuredContent"]
    assert claim["prompt"]=="Atualize hello.txt"
    report={"project_id":14,"request_id":identifier,"claim_token":claim["claim_token"],
            "sequence":1,"phase":"analysis","outcome":"started"}
    assert tool(s,"chatgpt_report_progress",**{**report,"claim_token":"bad"})["isError"]
    assert tool(s,"chatgpt_report_progress",**{**report,"sequence":2})["isError"]
    assert tool(s,"chatgpt_report_progress",**report)["structuredContent"]["accepted"]
    assert tool(s,"chatgpt_report_progress",**report)["structuredContent"]["accepted"]
    assert tool(s,"chatgpt_report_progress",**{**report,"phase":"editing"})["isError"]
    assert tool(s,"chatgpt_report_progress",**{**report,"sequence":2,"outcome":"completed"})["structuredContent"]["accepted"]
    assert tool(s,"chatgpt_claim_request",project_id=14,request_id=identifier)["isError"]
    read=tool(s,"read_file",project_id=14,filepath="hello.txt")["structuredContent"]
    assert read["content"]=="before"
    tool(s,"patch_file",project_id=14,filepath="hello.txt",expected_sha256=read["sha256"],target_content="before",replacement_content="after")
    assert (s.root/"hello.txt").read_text()=="after"
    args={"project_id":14,"request_id":identifier,"claim_token":claim["claim_token"],"status":"completed","result":"Arquivo alterado; teste verificado."}
    assert tool(s,"chatgpt_complete_request",**{**args,"claim_token":"invalid"})["isError"]
    assert tool(s,"chatgpt_complete_request",**args)["structuredContent"]["status"]=="completed"
    assert tool(s,"chatgpt_complete_request",**args)["structuredContent"]["status"]=="completed"
    saved=s.client.get("/api/chatgpt/requests?project_id=14").json()["requests"][0]
    assert saved["status"]=="completed" and "claim_token" not in saved
    assert saved["result"]==args["result"]
    assert len(saved["progress"])==2
    assert set(saved["progress"][0])=={"sequence","phase","outcome","reported_at"}
    assert tool(s,"chatgpt_report_progress",**{**report,"sequence":3})["isError"]
    reopened=Events(s.oauth,s.sessions,transport=s.events.transport)
    assert reopened.public(reopened.rows("1",14)[0])["result"]==args["result"]
    assert rpc(s,"events/unsubscribe",subscription()).json()["result"]=={}
    assert not s.client.get("/api/chatgpt/requests?project_id=14").json()["subscribed"]
    assert submit(s,uuid.uuid4().hex).status_code==422


def test_contextual_claim_restricts_tools_and_restores_general_access(setup):
    import asyncio
    s = setup
    assert "result" in rpc(s, "events/subscribe", subscription()).json()
    folder = s.root / ".documents" / "fluxogramas"
    folder.mkdir(parents=True)
    (folder / "sample.mmd").write_text("flowchart TB", encoding="utf-8")
    scope = {"page": "tab-flowcharts", "selection": "Fluxograma: sample", "snapshot": "flowchart TB"}
    identifier = uuid.uuid4().hex
    s.events.submit("1", 14, "Revise o fluxo", identifier, scope=scope)
    asyncio.run(s.events.dispatch("1", 14, identifier))
    with pytest.raises(ValueError):
        s.events.submit("1", 14, "Revise o fluxo", identifier, scope=None)
    claim = tool(s, "chatgpt_claim_request", project_id=14, request_id=identifier)["structuredContent"]
    assert claim["mode"] == "contextual_read_only"
    assert claim["page"] == "tab-flowcharts"
    assert "MODO CONSULTA CONTEXTUAL" in claim["prompt"]
    assert "Revise o fluxo" in claim["prompt"]
    assert tool(s, "read_file", project_id=14, filepath=".documents/fluxogramas/sample.mmd")["structuredContent"]["content"] == "flowchart TB"
    for name, args in (
        ("read_file", {"project_id": 14, "filepath": "hello.txt"}),
        ("read_file", {"project_id": 14, "filepath": ".documents/fluxogramas/../../hello.txt"}),
        ("read_file", {"project_id": 14, "filepath": ".documents/fluxogramas/secret.json"}),
        ("read_file", {"project_id": 15, "filepath": ".documents/fluxogramas/sample.mmd"}),
        ("execute_command", {"project_id": 14, "command": "cd"}),
        ("write_file", {"project_id": 14, "filepath": ".documents/fluxogramas/new.mmd", "expected_sha256": "missing", "content": "flowchart TB"}),
        ("list_projects", {}),
        ("git_status", {"project_id": 14}),
    ):
        assert tool(s, name, **args)["isError"], name
    assert not (folder / "new.mmd").exists()
    assert tool(s, "chatgpt_complete_request", project_id=14, request_id=identifier,
                claim_token=claim["claim_token"], status="completed", result="Consulta concluída")["structuredContent"]["status"] == "completed"
    assert tool(s, "read_file", project_id=14, filepath="hello.txt")["structuredContent"]["content"] == "before"
    with pytest.raises(ValueError):
        s.events.submit("1", 14, "teste", uuid.uuid4().hex, scope={**scope, "page": "unknown"})


def test_revocation_and_callback_validation(setup,monkeypatch):
    s=setup
    assert "error" in rpc(s,"events/subscribe",subscription(secret="bad")).json()
    assert rpc(s,"events/subscribe",subscription()).json()["result"]["id"]
    s.oauth.connections.revoke(s.connection)
    assert not s.client.get("/api/chatgpt/requests?project_id=14").json()["subscribed"]
    assert submit(s,uuid.uuid4().hex).status_code==422
    monkeypatch.setattr(socket,"getaddrinfo",lambda *a,**k:[(socket.AF_INET,socket.SOCK_STREAM,6,"",("127.0.0.1",443))])
    with pytest.raises(ValueError,match="Non-public"):
        deliver_https(URL,{},b"{}")
