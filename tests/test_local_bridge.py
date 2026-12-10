import asyncio
import json
import socket
import sqlite3
import threading
import time
import uuid
from types import SimpleNamespace

import httpx
import pytest
import uvicorn
from fastapi import FastAPI
from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker
from starlette.staticfiles import StaticFiles
from pathlib import Path

from gitide_server.database import Base, Project, FileSnapshot, migrate_project_storage
from gitide_server.local_bridge import DeviceStore, LocalBridge
from gitide_server.mcp_server import create_mcp
from okestre_local.client import Agent
from okestre_local.config import Config
from okestre_local.protocol import BridgeError


def eventually(predicate, seconds=8):
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        if predicate():
            return
        time.sleep(.05)
    raise AssertionError("condition did not become true")


@pytest.fixture
def live(tmp_path, request):
    engine = create_engine("sqlite:///" + str(tmp_path / "server.db"))
    Base.metadata.create_all(engine)
    sessions = sessionmaker(bind=engine, expire_on_commit=False)
    state = SimpleNamespace(grant=SimpleNamespace(subject="1", project_ids=None, can_write=True), active=True)
    oauth = SimpleNamespace(
        active_subject=lambda subject: state.active and subject in ("1", "2"),
        current_user=lambda request: SimpleNamespace(id=1, role="root") if request.cookies.get("session") == "owner" else None,
        management_csrf=lambda request, user: "test-csrf",
    )
    bridge = LocalBridge(DeviceStore(tmp_path / "devices.db"), sessions, oauth, auto_register=getattr(request, "param", None) == "auto-register")
    events = None
    if getattr(request, "param", False) == "events":
        from gitide_server.mcp_events import Events
        from gitide_server.mcp_oauth import OAuthStore
        from gitide_server.mcp_connections import Connections
        oauth.store = OAuthStore(tmp_path / "oauth.db", "test-events")
        oauth.connections = Connections(oauth.store)
        state.grant.connection_id = oauth.connections.ensure("family", {
            "client_id": "work", "subject": "1", "project_ids": None,
            "can_write": True, "expires_at": time.time()+3600}, "Work")
        def list_projects():
            with sessions() as db:
                return [{"id": p.id, "name": p.name} for p in db.query(Project).all()]
        oauth.list_projects = list_projects
        state.webhooks = []
        def webhook(url, headers, body):
            event = json.loads(body)
            state.webhooks.append(event)
            if event.get("type") == "verification":
                return 200, json.dumps({"challenge":event["challenge"]}).encode()
            return 202, b"{}"
        events = Events(oauth, sessions, bridge=bridge, remote_only=True, transport=webhook)
    _, transport, lifespan = create_mcp(lambda request: state.grant if request.headers.get("authorization") == "Bearer test" else False,
                                       sessions, bridge=bridge, remote_only=bool(getattr(request, "param", False)), events=events)
    app = FastAPI(lifespan=lifespan)
    app.router.routes.extend(bridge.routes())
    if events:
        app.router.routes.extend(events.routes())
    app.mount("/mcp", transport)
    app.mount("/static", StaticFiles(directory=Path(__file__).parents[1] / "gitide_server/static"))
    sock = socket.socket()
    sock.bind(("127.0.0.1", 0))
    port = sock.getsockname()[1]
    server = uvicorn.Server(uvicorn.Config(app, log_level="critical", ws_max_size=8 * 1024 * 1024))
    thread = threading.Thread(target=lambda: server.run(sockets=[sock]), daemon=True)
    thread.start()
    eventually(lambda: server.started)
    url = f"http://127.0.0.1:{port}"
    client = httpx.Client(base_url=url, cookies={"session": "owner"}, headers={"X-CSRF-Token": "test-csrf"}, timeout=10)
    state.bridge, state.client, state.url, state.sessions = bridge, client, url, sessions
    state.agents = []
    def enroll(bind=True):
        code = client.post("/api/local/pair", json={"name": "Windows de teste"}).json()["code"]
        config = Config(tmp_path / ("local-" + uuid.uuid4().hex))
        config.pair(url, code)
        folder = tmp_path / ("project-" + uuid.uuid4().hex)
        folder.mkdir()
        marker = "ONLY_ON_COMPUTER_" + uuid.uuid4().hex
        (folder / "README.md").write_text(marker, encoding="utf-8")
        root_id = config.add_root(folder, "Projeto local", True)
        agent = Agent(config)
        agent_thread = threading.Thread(target=lambda: asyncio.run(agent.run()), daemon=True)
        state.agents.append((agent, agent_thread))
        agent_thread.start()
        identifier = config.load()["device_id"]
        eventually(lambda: bridge.online(identifier))
        if not bind:
            return config, folder, marker, None
        result = client.post("/api/local/bind", json={"device_id": identifier, "root_id": root_id, "name": "Local " + root_id[:8]})
        assert result.status_code == 200, result.text
        return config, folder, marker, result.json()["project_id"]
    state.enroll = enroll
    def tool(name, **arguments):
        response = client.post("/mcp/", headers={"Authorization": "Bearer test", "Accept": "application/json, text/event-stream"},
                               json={"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": name, "arguments": arguments}})
        assert response.status_code == 200, response.text
        return response.json()["result"]
    state.tool = tool
    yield state
    for agent, agent_thread in state.agents:
        agent.stopping.set()
        agent_thread.join(7)
        assert not agent_thread.is_alive()
    client.close()
    server.should_exit = True
    thread.join(8)
    assert not thread.is_alive()
    sock.close()
    engine.dispose()


def test_relay_keeps_session_for_equivalent_config_and_reconnects_for_permissions(live, caplog):
    import logging
    caplog.set_level(logging.INFO)
    config, _, _, _ = live.enroll()
    data = config.load()
    identifier = data["device_id"]
    channel = live.bridge.channels[identifier]
    # Saving identical protected content changes mtime, but not effective access.
    config.save(data)
    time.sleep(1.4)
    assert live.bridge.channels[identifier] is channel
    data["desktop_auto_share"] = "read"
    config.save(data)
    time.sleep(1.4)
    assert live.bridge.channels[identifier] is channel
    root = next(iter(data["roots"]))
    data["roots"][root]["writable"] = False
    config.save(data)
    eventually(lambda: live.bridge.online(identifier) and live.bridge.channels[identifier] is not channel)
    assert not live.bridge.channels[identifier].roots[root]["writable"]
    assert "configuration_changed" in caplog.text
    assert data["token"] not in caplog.text


@pytest.mark.parametrize("live", ["auto-register"], indirect=True)
def test_connect_automatically_registers_all_announced_projects(live):
    first, folder, marker, _ = live.enroll(bind=False)
    settings = first.load()
    device_id = settings["device_id"]
    def registry():
        return live.client.get("/api/local/devices").json()
    def projects():
        return registry()["projects"]
    eventually(lambda: len(projects()) == 1)
    original = projects()[0]
    assert original["device_id"] == device_id
    # Future folders are registered without opening AgentChat or calling bind.
    future = folder.parent / ("future-" + uuid.uuid4().hex)
    future.mkdir()
    root = first.add_root(future, "Projeto futuro", False)
    eventually(lambda: len(projects()) == 2, seconds=15)
    future_id = next(p["id"] for p in projects() if p["root_id"] == root)
    # A second authenticated device with an identical display name stays independent.
    second, other, _, _ = live.enroll(bind=False)
    eventually(lambda: len(projects()) == 3, seconds=15)
    second_id = second.load()["device_id"]
    assert len({p["name"] for p in projects()}) == 3
    assert {p["device_id"] for p in projects()} == {device_id, second_id}
    assert original in projects()
    # Existing identities survive reconnect; revocation must never auto-register again.
    assert live.client.post("/api/local/remove-root", json={"device_id":device_id,"root_id":root}).status_code == 200
    eventually(lambda: len(projects()) == 2)
    data = first.load()
    data["roots"][root]["writable"] = True
    first.save(data)
    eventually(lambda: live.bridge.online(device_id) and root not in live.bridge.channels[device_id].roots, seconds=15)
    assert len(projects()) == 2
    with live.sessions() as db:
        assert db.get(Project, future_id) is not None
        assert db.query(Project).count() == 3
    from playwright.sync_api import sync_playwright, expect
    with sync_playwright() as p:
        browser=p.chromium.launch(channel="msedge", headless=True)
        try:
            page=browser.new_page()
            page.context.add_cookies([{"name":"session","value":"owner","url":live.url}])
            page.goto(live.url+"/connect-device")
            expect(page.locator("#connect-overview")).to_be_visible()
            expect(page.locator(".overview-device")).to_have_count(2)
            expect(page.locator(".overview-project")).to_have_count(2)
            expect(page.locator("#legacy-steps")).not_to_be_visible()
            page.get_by_role("button",name="Gerenciamento legado",exact=True).click()
            expect(page.locator("#legacy-steps")).to_be_visible()
        finally:
            browser.close()


@pytest.mark.parametrize("live", ["events"], indirect=True)
def test_one_device_subscription_covers_future_roots_and_isolates_claims(live):
    import base64
    from gitide_server.mcp_events import DEVICE_EVENT, EVENT
    from okestre_desktop.chatgpt_work import request_work
    config, folder, marker, project = live.enroll()
    settings = config.load()
    device_id = settings["device_id"]
    headers = {"Authorization":"Bearer test","Accept":"application/json, text/event-stream"}
    def rpc(method, params=None):
        return live.client.post("/mcp/", headers=headers, json={"jsonrpc":"2.0","id":1,
            "method":method,"params":params or {}}).json()
    delivery = {"mode":"webhook","url":"https://receiver.example.com/callback",
                "secret":"whsec_"+base64.b64encode(b"k"*32).decode()}
    central = {"name":DEVICE_EVENT,"arguments":{"device_id":device_id},"delivery":delivery}
    legacy = {"name":EVENT,"arguments":{"project_id":project},"delivery":delivery}
    assert DEVICE_EVENT in {e["name"] for e in rpc("events/list")["result"]["events"]}
    live.grant.project_ids = [project]
    assert "error" in rpc("events/subscribe", central)
    assert DEVICE_EVENT not in {e["name"] for e in rpc("events/list")["result"]["events"]}
    live.grant.project_ids = None
    assert "error" in rpc("events/subscribe", {**central,"arguments":{"device_id":uuid.uuid4().hex}})
    assert "result" in rpc("events/subscribe", legacy)
    subscription = rpc("events/subscribe", central)["result"]
    assert rpc("events/subscribe", central)["result"]["id"] == subscription["id"]
    assert "error" in rpc("events/subscribe", {**central,"delivery":{**delivery,"url":"https://other.example.com/callback"}})
    assert request_work(settings,folder,{"action":"status"})["subscription_scope"]=="device"
    # Add a new read-only project AFTER creating the subscription.
    future = folder.parent / ("future-"+uuid.uuid4().hex)
    future.mkdir()
    (future/"README.md").write_text("future",encoding="utf-8")
    root = config.add_root(future,"Future project",False)
    eventually(lambda: live.bridge.online(device_id) and root in live.bridge.channels[device_id].roots, seconds=15)
    settings = config.load()
    status = request_work(settings,future,{"action":"status"})
    other_project = status["project_id"]
    assert status["subscription_scope"]=="device" and status["device_id"]==device_id
    # A different device of the same account is NOT covered.
    other_config, other_folder, _, third = live.enroll()
    assert not request_work(other_config.load(),other_folder,{"action":"status"})["subscribed"]
    identifier=uuid.uuid4().hex
    before=len([e for e in live.webhooks if e.get("name") in (DEVICE_EVENT,EVENT)])
    job=request_work(settings,folder,{"action":"submit","id":identifier,"prompt":"Read project"})
    assert job["status"]=="delivered"
    assert live.webhooks[-1]["name"]==DEVICE_EVENT
    assert live.webhooks[-1]["data"]=={"device_id":device_id,"project_id":project,"request_id":identifier}
    assert request_work(settings,folder,{"action":"submit","id":identifier,"prompt":"Read project"})["status"]=="delivered"
    assert len([e for e in live.webhooks if e.get("name") in (DEVICE_EVENT,EVENT)])==before+1
    assert live.tool("chatgpt_claim_request",project_id=other_project,request_id=identifier)["isError"]
    claim=live.tool("chatgpt_claim_request",project_id=project,request_id=identifier)["structuredContent"]
    assert claim["device_id"]==device_id and claim["mode"]=="device_project"
    assert live.tool("read_file",project_id=project,filepath="README.md")["structuredContent"]["content"]==marker
    assert live.tool("read_file",project_id=other_project,filepath="README.md")["isError"]
    assert live.tool("read_file",project_id=third,filepath="README.md")["isError"]
    with pytest.raises(ValueError,match="executor central"):
        request_work(settings,future,{"action":"submit","id":uuid.uuid4().hex,"prompt":"Read future"})
    assert live.tool("chatgpt_claim_request",project_id=project,request_id=identifier)["isError"]
    assert live.tool("chatgpt_complete_request",project_id=project,request_id=identifier,
        claim_token=claim["claim_token"],status="completed",result="Read complete")["structuredContent"]["status"]=="completed"
    future_id=uuid.uuid4().hex
    assert request_work(settings,future,{"action":"submit","id":future_id,"prompt":"Read future"})["status"]=="delivered"
    claim=live.tool("chatgpt_claim_request",project_id=other_project,request_id=future_id)["structuredContent"]
    assert live.tool("read_file",project_id=other_project,filepath="README.md")["structuredContent"]["content"]=="future"
    assert live.tool("write_file",project_id=other_project,filepath="blocked.txt",content="blocked",expected_sha256="missing")["isError"]
    assert not (future/"blocked.txt").exists()
    assert live.tool("chatgpt_complete_request",project_id=other_project,request_id=future_id,
        claim_token=claim["claim_token"],status="completed",result="Read complete")["structuredContent"]["status"]=="completed"
    # Root revocation takes precedence over the central OAuth grant.
    removed=live.client.post("/api/local/remove-root",json={"device_id":device_id,"root_id":root})
    assert removed.status_code==200
    with pytest.raises(ValueError):
        request_work(settings,future,{"action":"status"})
    assert "result" in rpc("events/unsubscribe",central)
    assert request_work(settings,folder,{"action":"status"})["subscription_scope"]=="project"


@pytest.mark.parametrize("live", ["events"], indirect=True)
def test_work_recognizes_shared_project_without_manual_binding(live):
    from okestre_desktop.chatgpt_work import request_work, WorkConnectionError
    config, folder, marker, project = live.enroll(bind=False)
    assert project is None
    settings = config.load()
    before = config.file.read_bytes()
    root = next(iter(settings["roots"]))
    endpoint = "/api/chatgpt/device-resolve"
    auth = {"Authorization": "Bearer " + settings["token"]}
    assert live.client.post(endpoint, json={"action":"status","root_id":root}).status_code == 401
    assert live.client.post(endpoint, headers=auth, json={"action":"status","root_id":"unknown"}).status_code == 403
    assert live.client.post(endpoint, headers=auth, json={"action":"submit","root_id":root}).status_code == 422
    with live.sessions() as db:
        assert db.query(Project).count() == 0
    first = request_work(settings, folder, {"action":"status"})
    second = request_work(config.load(), folder, {"action":"status"})
    assert first == second and first["online"] and not first["subscribed"]
    assert first["project_name"] == "Projeto local"
    with live.sessions() as db:
        row = db.query(Project).one()
        assert row.id == first["project_id"] and row.root_id == root
        assert row.device_id == settings["device_id"]
    assert config.file.read_bytes() == before
    # Another device with the same visible folder name must not reuse this binding.
    config2, folder2, _, _ = live.enroll(bind=False)
    with pytest.raises(WorkConnectionError, match="outro projeto"):
        request_work(config2.load(), folder2, {"action":"status"})
    with live.sessions() as db:
        assert db.query(Project).count() == 1
    # A revoked share cannot be restored merely by resolving it.
    removed=live.client.post("/api/local/remove-root", json={"device_id":settings["device_id"],"root_id":root})
    assert removed.status_code==200
    with pytest.raises(WorkConnectionError, match="revogada"):
        request_work(settings, folder, {"action":"status"})


@pytest.mark.parametrize("live", ["events"], indirect=True)
def test_chatgpt_work_provider_through_paired_device(live):
    import base64
    from okestre_desktop.chatgpt_work import request_work
    config, folder, marker, project = live.enroll()
    settings = config.load()
    status = request_work(settings, folder, {"action":"status"})
    assert status["project_id"] == project and status["online"] and not status["subscribed"]
    root = next(iter(settings["roots"]))
    endpoint = "/api/chatgpt/device-request"
    assert live.client.post(endpoint,json={"root_id":root,"action":"status"}).status_code==401
    assert live.client.post(endpoint,headers={"Authorization":"Bearer "+settings["token"]},
        json={"root_id":"unknown","action":"status"}).status_code==403
    identifier = uuid.uuid4().hex
    with pytest.raises(ValueError,match="inscrição"):
        request_work(settings,folder,{"action":"submit","id":identifier,"prompt":"Atualize README"})
    headers={"Authorization":"Bearer test","Accept":"application/json, text/event-stream"}
    response=live.client.post("/mcp/",headers=headers,json={"jsonrpc":"2.0","id":1,"method":"events/subscribe",
        "params":{"name":"okestre.request.created","arguments":{"project_id":project},
        "delivery":{"mode":"webhook","url":"https://receiver.example.com/callback",
        "secret":"whsec_"+base64.b64encode(b"k"*32).decode()}}})
    assert "result" in response.json(),response.text
    assert request_work(settings,folder,{"action":"status"})["subscribed"]
    job=request_work(settings,folder,{"action":"submit","id":identifier,"prompt":"Atualize README"})
    assert job["status"]=="delivered"
    assert live.webhooks[-1]["data"]=={"project_id":project,"request_id":identifier}
    claim=live.tool("chatgpt_claim_request",project_id=project,request_id=identifier)["structuredContent"]
    assert claim["prompt"]=="Atualize README"
    progress=live.tool("chatgpt_report_progress",project_id=project,request_id=identifier,claim_token=claim["claim_token"],sequence=1,phase="editing",outcome="started")
    assert progress["structuredContent"]["accepted"]
    read=live.tool("read_file",project_id=project,filepath="README.md")["structuredContent"]
    result=live.tool("patch_file",project_id=project,filepath="README.md",expected_sha256=read["sha256"],
        target_content=marker,replacement_content=marker+" updated")
    assert not result.get("isError"),result
    assert (folder/"README.md").read_text()==marker+" updated"
    live.tool("chatgpt_complete_request",project_id=project,request_id=identifier,
        claim_token=claim["claim_token"],status="completed",result="README atualizado")
    job=request_work(settings,folder,{"action":"get","id":identifier})
    assert job["status"]=="completed" and job["result"]=="README atualizado"
    assert set(job)=={"id","project_id","status","result","delivery_error","progress","canvas_status"}
    assert job["progress"][0]["phase"]=="editing"
    assert status["contextual_version"]==1
    contextual_id=uuid.uuid4().hex
    context={"page":"tab-files","selection":"README.md"}
    job=request_work(settings,folder,{"action":"submit","id":contextual_id,"prompt":"Revise README","context":context})
    assert job["status"]=="delivered"
    claim=live.tool("chatgpt_claim_request",project_id=project,request_id=contextual_id)["structuredContent"]
    assert claim["mode"]=="contextual_read_only" and "README.md" in claim["prompt"]
    assert live.tool("read_file",project_id=project,filepath="README.md")["structuredContent"]["content"]==marker+" updated"
    assert live.tool("write_file",project_id=project,filepath="blocked.txt",expected_sha256="missing",content="blocked")["isError"]
    assert not (folder/"blocked.txt").exists()
    live.tool("chatgpt_complete_request",project_id=project,request_id=contextual_id,
        claim_token=claim["claim_token"],status="completed",result="Consulta concluída")
    assert request_work(settings,folder,{"action":"get","id":contextual_id})["result"]=="Consulta concluída"
    # Operational action is bound to the claim and to the original browser delivery key.
    assert status["flowchart_version"]==1
    identifier, key = uuid.uuid4().hex, uuid.uuid4().hex
    canvas={"view":"list","name":"Novo","source":"","dirty":False,"complete":True}
    context={"page":"tab-flowcharts","selection":"Biblioteca","canvas":canvas,"delivery_key":key}
    job=request_work(settings,folder,{"action":"submit","id":identifier,"prompt":"Crie fluxo","context":context})
    claim=live.tool("chatgpt_claim_request",project_id=project,request_id=identifier)["structuredContent"]
    assert claim["mode"]=="contextual_flowchart" and key not in claim["prompt"]
    auth={"project_id":project,"request_id":identifier,"claim_token":claim["claim_token"]}
    proposal={"operation":"create","title":"Teste Work","source":'flowchart TB\n A(["Inicio"]) --> B(["Fim"])'}
    assert live.tool("chatgpt_flowchart_apply",**{**auth,"claim_token":"bad"},**proposal)["isError"]
    assert live.tool("chatgpt_flowchart_apply",**auth,**proposal)["structuredContent"]["state"]=="pending"
    assert live.tool("chatgpt_flowchart_apply",**auth,**proposal)["structuredContent"]["state"]=="pending"
    assert live.tool("chatgpt_flowchart_apply",**auth,**{**proposal,"title":"Outro"})["isError"]
    assert live.tool("chatgpt_complete_request",**auth,status="completed",result="Prematuro")["isError"]
    assert request_work(settings,folder,{"action":"get","id":identifier})["canvas_status"]["state"]=="pending"
    with pytest.raises(ValueError):
        request_work(settings,folder,{"action":"take_canvas","id":identifier,"delivery_key":uuid.uuid4().hex})
    take={"action":"take_canvas","id":identifier,"delivery_key":key}
    action=request_work(settings,folder,take)["canvas_action"]
    assert action["source"]==proposal["source"]
    with pytest.raises(ValueError):
        request_work(settings,folder,take)
    ack={"action":"ack_canvas","id":identifier,"delivery_key":key,"action_id":action["id"],
         "ack":{"ok":True,"message":"Rascunho aplicado","nodes":2,"edges":1}}
    assert request_work(settings,folder,ack)["canvas_status"]["state"]=="acknowledged"
    assert request_work(settings,folder,ack)["canvas_status"]["ack"]["ok"]
    assert live.tool("chatgpt_flowchart_status",**auth)["structuredContent"]["ack"]["nodes"]==2
    assert live.tool("chatgpt_complete_request",**auth,status="completed",result="Canvas confirmado")["structuredContent"]["status"]=="completed"
    assert not (folder/".documents/fluxogramas/Teste Work.mmd").exists()
    # A different folder may never use this project's paired device authorization.
    with pytest.raises(ValueError,match="ainda não foi autorizada"):
        request_work(settings,folder.parent,{"action":"status"})


@pytest.mark.parametrize("live", ["events"], indirect=True)
def test_chatgpt_work_ui_to_local_device_and_back(live):
    import base64
    from playwright.sync_api import sync_playwright, expect

    _, folder, marker, project = live.enroll()
    headers = {"Authorization": "Bearer test", "Accept": "application/json, text/event-stream"}
    response = live.client.post("/mcp/", headers=headers, json={"jsonrpc":"2.0","id":1,
        "method":"events/subscribe","params":{"name":"okestre.request.created","arguments":{"project_id":project},
        "delivery":{"mode":"webhook","url":"https://receiver.example.com/callback",
                    "secret":"whsec_"+base64.b64encode(b"k"*32).decode()}}})
    assert response.status_code == 200 and "result" in response.json(), response.text
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="msedge", headless=True)
        try:
            context = browser.new_context(viewport={"width":1440,"height":950})
            context.add_cookies([{"name":"session","value":"owner","url":live.url}])
            page = context.new_page()
            page.goto(live.url + "/connect-device?view=requests")
            selector = page.locator("#chatgpt-project")
            expect(selector).to_be_visible()
            selector.select_option(str(project))
            expect(page.locator("#chatgpt-subscription")).to_have_text("Assinatura Work individual ativa.")
            page.locator("#chatgpt-prompt").fill("Atualize o README deste projeto.")
            page.locator("#chatgpt-send").click()
            expect(page.locator("#chatgpt-history")).to_contain_text("Recebido pelo ChatGPT")
            event = live.webhooks[-1]
            identifier = event["data"]["request_id"]
            claim = live.tool("chatgpt_claim_request", project_id=project, request_id=identifier)["structuredContent"]
            assert claim["prompt"] == "Atualize o README deste projeto."
            read = live.tool("read_file", project_id=project, filepath="README.md")["structuredContent"]
            result = live.tool("patch_file", project_id=project, filepath="README.md", expected_sha256=read["sha256"],
                               target_content=marker, replacement_content=marker+" updated")
            assert not result.get("isError"), result
            assert (folder/"README.md").read_text() == marker+" updated"
            finish = live.tool("chatgpt_complete_request", project_id=project, request_id=identifier,
                               claim_token=claim["claim_token"], status="completed", result="README atualizado e conferido.")
            assert finish["structuredContent"]["status"] == "completed"
            expect(page.locator("#chatgpt-history")).to_contain_text("README atualizado e conferido.", timeout=15000)
            expect(page.locator("#chatgpt-history")).to_contain_text("Concluída")
            page.reload()
            selector.select_option(str(project))
            expect(page.locator("#chatgpt-history")).to_contain_text("README atualizado e conferido.")
        finally:
            browser.close()


@pytest.mark.parametrize("live", [False, True], indirect=True)
def test_end_to_end_mcp_reads_edits_and_keeps_server_content_free(live, tmp_path):
    config, folder, marker, project = live.enroll()
    read = live.tool("read_file", project_id=project, filepath="README.md")
    assert not read.get("isError"), read
    assert read["structuredContent"]["content"] == marker
    result = live.tool("write_file", project_id=project, filepath="README.md", content=marker + " changed", expected_sha256=read["structuredContent"]["sha256"])
    assert not result.get("isError"), result
    assert folder.joinpath("README.md").read_text() == marker + " changed"
    assert live.tool("search_files", project_id=project, query="changed")["structuredContent"]["items"][0]["filepath"] == "README.md"
    with live.sessions() as db:
        assert db.query(FileSnapshot).count() == 0
        with pytest.raises(ValueError, match="requires_local_bridge"):
            _ = db.get(Project, project).path
    for name in ("server.db", "devices.db"):
        assert marker.encode() not in (tmp_path / name).read_bytes()
    data = live.client.get("/api/local/devices").json()
    assert str(folder) not in json.dumps(data)
    assert config.load()["token"] not in json.dumps(data)
    assert live.tool("execute_command", project_id=project, command="echo forbidden")["isError"]
    assert live.tool("git_status", project_id=project)["isError"]


def test_oauth_owner_write_grant_and_offline(live):
    config, folder, marker, project = live.enroll()
    live.grant.can_write = False
    assert live.tool("write_file", project_id=project, filepath="README.md", content="no", expected_sha256="missing")["isError"]
    live.grant.subject = "2"
    assert live.tool("read_file", project_id=project, filepath="README.md")["isError"]
    live.grant = True
    assert live.tool("read_file", project_id=project, filepath="README.md")["isError"]
    live.grant = SimpleNamespace(subject="1", project_ids=[], can_write=True)
    assert live.tool("read_file", project_id=project, filepath="README.md")["isError"]
    live.grant.project_ids = [project]
    agent, thread = live.agents[0]
    agent.stopping.set()
    thread.join(7)
    eventually(lambda: not live.bridge.online(config.load()["device_id"]))
    assert "device_offline" in str(live.tool("read_file", project_id=project, filepath="README.md"))
    assert folder.joinpath("README.md").read_text() == marker


def test_pairing_csrf_revocation_and_local_pause(live):
    client = live.client
    assert httpx.get(live.url + "/api/local/devices").status_code == 403
    assert client.post("/api/local/pair", json={"name": "no"}, headers={"X-CSRF-Token": "bad"}).status_code == 403
    code = client.post("/api/local/pair", json={"name": "one use"}).json()["code"]
    assert client.post("/api/local/claim", json={"code": code}).status_code == 200
    assert client.post("/api/local/claim", json={"code": code}).status_code == 400
    config, _, _, project = live.enroll()
    settings = config.load()
    settings["paused"] = True
    config.save(settings)
    eventually(lambda: not live.bridge.online(settings["device_id"]))
    settings["paused"] = False
    config.save(settings)
    eventually(lambda: live.bridge.online(settings["device_id"]), seconds=10)
    assert not live.tool("read_file", project_id=project, filepath="README.md").get("isError")
    assert client.post("/api/local/revoke", json={"device_id": settings["device_id"]}).status_code == 200
    assert "device_not_authorized" in str(live.tool("read_file", project_id=project, filepath="README.md"))
    assert live.bridge.store.authenticate(settings["token"]) is None


def test_additive_migration(tmp_path):
    engine = create_engine("sqlite:///" + str(tmp_path / "old.db"))
    with engine.begin() as db:
        db.execute(text("CREATE TABLE projects (id INTEGER PRIMARY KEY,name TEXT,path TEXT,git_remote TEXT,created_at DATETIME)"))
        db.execute(text("INSERT INTO projects(id,name,path) VALUES (1,'old','old-path')"))
    migrate_project_storage(engine)
    migrate_project_storage(engine)
    with engine.connect() as db:
        assert db.execute(text("SELECT storage_kind,path,device_id FROM projects")).fetchone() == ("server", "old-path", None)
    engine.dispose()


def test_batch_binding_is_atomic_authorized_and_repeatable(live):
    config, _, _, existing = live.enroll()
    device = config.load()['device_id']
    a, b = uuid.uuid4().hex, uuid.uuid4().hex
    live.bridge.store.roots(device, [{'id': a, 'name': 'Alpha', 'writable': True}, {'id': b, 'name': 'Beta', 'writable': False}])
    with live.sessions() as db:
        existing_name = db.get(Project, existing).name
    url = '/api/local/bind-many'
    payload = {'device_id': device, 'projects': [{'root_id': a, 'name': 'Alpha'}, {'root_id': b, 'name': existing_name}]}
    result = live.client.post(url, json=payload)
    assert result.status_code == 400 and result.json()['detail'] == 'project_name_exists'
    with live.sessions() as db:
        assert db.query(Project).filter_by(root_id=a).count() == 0
    payload['projects'][1]['name'] = 'Beta'
    assert live.client.post(url, json=payload, headers={'X-CSRF-Token': 'bad'}).status_code == 403
    wrong = dict(payload, device_id='f' * 32)
    assert live.client.post(url, json=wrong).status_code == 400
    result = live.client.post(url, json=payload)
    assert result.status_code == 200, result.text
    assert len(result.json()['projects']) == 2
    assert live.client.post(url, json=payload).json() == result.json()
    with live.sessions() as db:
        assert db.query(Project).count() == 3
    payload['projects'][1]['root_id'] = a
    assert live.client.post(url, json=payload).status_code == 400


def test_slow_request_and_inactive_owner(live):
    config, folder, marker, project = live.enroll()
    agent, _ = live.agents[0]
    original = agent.executor.dispatch
    def slow(message):
        time.sleep(31)
        return original(message)
    agent.executor.dispatch = slow
    live.client.timeout = httpx.Timeout(45)
    assert live.tool("read_file", project_id=project, filepath="README.md")["structuredContent"]["content"] == marker
    agent.executor.dispatch = original
    live.active = False
    assert "device_not_authorized" in str(live.tool("read_file", project_id=project, filepath="README.md"))
    assert folder.joinpath("README.md").read_text() == marker


def test_packaged_windows_agent_with_real_mcp(live):
    import os
    import subprocess
    executable = Path(os.environ.get("OKESTRE_TEST_EXECUTABLE", str(Path(__file__).parents[1] / "outputs/okestre-local/OkestreLocal/OkestreLocal.exe")))
    if os.name != "nt" or not executable.exists():
        pytest.skip("Build the Windows portable executable to run this test")
    config, folder, marker, project = live.enroll()
    agent, thread = live.agents[0]
    agent.stopping.set()
    thread.join(7)
    eventually(lambda: not live.bridge.online(config.load()["device_id"]))
    process = subprocess.Popen([str(executable), "--home", str(config.home), "run"], creationflags=subprocess.CREATE_NO_WINDOW)
    try:
        eventually(lambda: live.bridge.online(config.load()["device_id"]), seconds=10)
        read_result = live.tool("read_file", project_id=project, filepath="README.md")
        assert not read_result.get("isError"), read_result
        assert "structuredContent" in read_result, read_result
        read = read_result["structuredContent"]
        assert read["content"] == marker
        result = live.tool("write_file", project_id=project, filepath="README.md", content="packaged executable edit", expected_sha256=read["sha256"])
        assert not result.get("isError"), result
        assert folder.joinpath("README.md").read_text() == "packaged executable edit"
        live.grant.can_execute = True
        terminal = live.tool("execute_command", project_id=project, command="echo packaged-terminal")
        assert not terminal.get("isError"), terminal
        assert "packaged-terminal" in terminal["structuredContent"]["output"]
        subprocess.run(["git", "init", str(folder)], capture_output=True, check=True)
        assert "README.md" in live.tool("git_status", project_id=project)["structuredContent"]["output"]
    finally:
        process.terminate()
        process.wait(timeout=10)


def test_multiple_pending_computers_expiry_and_one_use_codes(live):
    client = live.client
    pairs = []
    for number, duration in enumerate((1, 3, 9, None), 1):
        result = client.post("/api/local/pair",
                             json={"name": f"Computador {number}", "expires_in_months": duration})
        assert result.status_code == 200, result.text
        assert result.json()["expires_in"] is None
        pairs.append(result.json()["code"])
    assert len(set(pairs)) == 4
    listing = client.get("/api/local/devices").json()
    assert sum(d["pending"] for d in listing["devices"]) == 4
    assert not any(code in json.dumps(listing) for code in pairs)
    assert client.post("/api/local/pair", json={"name": "invalido", "expires_in_months": 2}).status_code == 400
    assert client.post("/api/local/pair", json={"name": "invalido", "expires_in_months": True}).status_code == 400
    for duration, code in zip((1, 3, 9, None), pairs):
        claim = client.post("/api/local/claim", json={"code": code})
        assert claim.status_code == 200, claim.text
        assert client.post("/api/local/claim", json={"code": code}).status_code == 400
        device_id, token = claim.json()["device_id"], claim.json()["token"]
        stored = live.bridge.store.get(device_id)
        assert stored is not None
        assert stored["token_hash"] != token
        assert live.bridge.store.authenticate(token)["id"] == device_id
        if duration is None:
            assert stored["expires_at"] is None
        else:
            assert stored["created"] < stored["expires_at"]
            assert stored["expires_at"] == pytest.approx(
                live.bridge.store.months_after(stored["created"], duration))
    assert not any(d["pending"] for d in client.get("/api/local/devices").json()["devices"])


def test_expired_token_does_not_authenticate_or_show_online(live):
    config, folder, marker, project = live.enroll()
    identifier, token = config.load()["device_id"], config.load()["token"]
    with live.bridge.store.connect() as db:
        db.execute("UPDATE devices SET expires_at=? WHERE id=?", (time.time() - 1, identifier))
    assert live.bridge.store.authenticate(token) is None
    assert live.bridge.store.get(identifier) is None
    state = live.client.get("/api/local/devices").json()["devices"]
    expired = next(item for item in state if item["id"] == identifier)
    assert expired["expired"]
    assert not expired["online"]
    assert not any(p["id"] == project for p in live.client.get("/api/local/devices").json()["projects"])
    assert "device_not_authorized" in str(live.tool("read_file", project_id=project, filepath="README.md"))
    assert folder.joinpath("README.md").read_text() == marker


def test_remove_folder_access_preserves_physical_content_and_blocks_project(live):
    config, folder, marker, project = live.enroll()
    settings = config.load()
    device_id = settings["device_id"]
    root_id = next(iter(settings["roots"]))
    before = live.client.get("/api/local/devices").json()
    assert any(r["id"] == root_id for d in before["devices"] for r in d["roots"])
    assert live.bridge.store.remove_root(device_id, root_id, owner="2") is False
    bad = live.client.post("/api/local/remove-root",
        json={"device_id": device_id, "root_id": "not-a-root"})
    assert bad.status_code == 400
    result = live.client.post("/api/local/remove-root",
        json={"device_id": device_id, "root_id": root_id})
    assert result.status_code == 200, result.text
    assert result.json()["status"] == "removed"
    after = live.client.get("/api/local/devices").json()
    assert not any(r["id"] == root_id for d in after["devices"] for r in d["roots"])
    assert not any(p["id"] == project for p in after["projects"])
    assert live.client.post("/api/local/bind",
        json={"device_id": device_id, "root_id": root_id, "name": "Outra pasta"}).status_code == 400
    assert live.client.post("/api/local/bind-many",
        json={"device_id": device_id, "projects": [{"root_id": root_id, "name": "Outra pasta"}]}).status_code == 400
    assert "root_unavailable" in str(live.tool("read_file", project_id=project, filepath="README.md"))
    assert folder.joinpath("README.md").read_text() == marker
    # Revocation remains active in durable SQLite independently of the running channel.
    assert root_id in json.loads(live.bridge.store.get(device_id)["blocked_roots"])
    assert live.client.post("/api/local/remove-root",
        json={"device_id": device_id, "root_id": root_id}).status_code == 200


def test_expiry_uses_calendar_months_and_preserves_end_of_month():
    from datetime import datetime, timezone
    jan_31 = datetime(2027, 1, 31, 12, 45, tzinfo=timezone.utc).timestamp()
    actual = DeviceStore.months_after(jan_31, 1)
    assert datetime.fromtimestamp(actual, timezone.utc) == datetime(
        2027, 2, 28, 12, 45, tzinfo=timezone.utc)
    leap = datetime(2028, 1, 31, tzinfo=timezone.utc).timestamp()
    assert datetime.fromtimestamp(DeviceStore.months_after(leap, 1), timezone.utc) == datetime(
        2028, 2, 29, tzinfo=timezone.utc)
    assert DeviceStore.months_after(jan_31, None) is None


def test_store_additive_migration_preserves_old_device_tokens(tmp_path):
    database = tmp_path / "legacy_devices.db"
    with sqlite3.connect(database) as db:
        db.executescript("""
            CREATE TABLE devices (id TEXT PRIMARY KEY, owner TEXT NOT NULL, name TEXT NOT NULL,
                token_hash TEXT NOT NULL UNIQUE, roots TEXT NOT NULL DEFAULT '[]',
                created REAL NOT NULL, revoked REAL);
            CREATE TABLE pairing (code_hash TEXT PRIMARY KEY, owner TEXT NOT NULL,
                name TEXT NOT NULL, expires REAL NOT NULL);
        """)
        db.execute("INSERT INTO devices VALUES (?,?,?,?,?,?,?)",
                   ("legacy", "1", "antigo", DeviceStore.digest("legacy-secret"), "[]", time.time(), None))
    store = DeviceStore(database)
    store_again = DeviceStore(database)
    assert store_again.authenticate("legacy-secret")["expires_at"] is None
    assert store_again.page("1")[0]["name"] == "antigo"


def test_disconnect_releases_pending_request_even_if_socket_already_closed():
    from gitide_server.local_bridge import Channel
    from starlette.websockets import WebSocketDisconnect
    async def scenario():
        class ClosedSocket:
            async def close(self, **kwargs):
                raise WebSocketDisconnect(1006)
        bridge = LocalBridge(None, None, None)
        future = asyncio.get_running_loop().create_future()
        bridge.channels['device'] = Channel(ClosedSocket(), {}, {'request': future})
        await bridge.disconnect('device')
        assert 'device' not in bridge.channels
        with pytest.raises(BridgeError, match='device_disconnected_result_unknown'):
            await future
    asyncio.run(scenario())

def test_local_terminal_jobs_permissions_and_git(live):
    import subprocess
    config, folder, marker, project = live.enroll()
    command = 'echo local-terminal>terminal.txt'
    denied = live.tool('execute_command', project_id=project, command=command)
    assert denied.get('isError') and not (folder / 'terminal.txt').exists()
    live.grant.can_execute = True
    result = live.tool('execute_command', project_id=project, command=command)
    assert not result.get('isError'), result
    job = result['structuredContent']['command_id']
    eventually(lambda: (folder / 'terminal.txt').exists())
    polled = live.tool('execute_command', project_id=project, command=command, command_id=job)
    assert polled['structuredContent']['exit_code'] == 0
    assert 'local-terminal' in (folder / 'terminal.txt').read_text()
    subprocess.run(['git', 'init', str(folder)], check=True, capture_output=True)
    status = live.tool('git_status', project_id=project)
    assert not status.get('isError'), status
    assert 'terminal.txt' in status['structuredContent']['output']
    subprocess.run(['git', '-C', str(folder), 'add', 'README.md'], check=True)
    diff = live.tool('git_diff', project_id=project, filepath='README.md', staged=True)
    assert marker in diff['structuredContent']['diff']
    live.grant.can_write = False
    assert live.tool('execute_command', project_id=project, command='echo denied')['isError']


def test_pairing_code_has_no_time_expiry(tmp_path, monkeypatch):
    import gitide_server.local_bridge as module
    store = DeviceStore(tmp_path / "no-expiry.db")
    code = store.pair("1", "Persistent code")
    future = time.time() + 10 * 365 * 86400
    monkeypatch.setattr(module.time, "time", lambda: future)
    assert any(item["pending"] for item in store.page("1"))
    reopened = DeviceStore(tmp_path / "no-expiry.db")
    result = reopened.claim(code)
    assert result["device_id"]
    with pytest.raises(BridgeError):
        reopened.claim(code)


def test_new_pairing_code_replaces_previous_without_affecting_other_computer(tmp_path):
    store = DeviceStore(tmp_path / "replacement.db")
    first = store.pair("1", "Computer A")
    other = store.pair("1", "Computer B")
    replacement = store.pair("1", "Computer A")
    with pytest.raises(BridgeError):
        store.claim(first)
    assert store.claim(replacement)["device_id"]
    assert store.claim(other)["device_id"]


def test_ops_error_codes_survive_connect(live):
    _, _, _, project = live.enroll()
    agent = live.agents[0][0]
    for code in ('ops_infra_rate_limited', 'ops_infra_auth_failed', 'ops_infra_timeout', 'ops_infra_busy'):
        def fail(message, code=code):
            raise BridgeError(code)
        agent.executor.dispatch = fail
        result = live.tool('read_file', project_id=project, filepath='README.md')
        assert result.get('isError') and code in json.dumps(result)
    def unknown(message):
        raise BridgeError('private-provider-message')
    agent.executor.dispatch = unknown
    result = live.tool('read_file', project_id=project, filepath='README.md')
    assert 'private-provider-message' not in json.dumps(result)
    assert 'local_operation_failed' in json.dumps(result)
