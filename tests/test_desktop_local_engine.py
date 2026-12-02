"""Embedded agent policy and lifecycle tests; no production credentials or network."""
import asyncio
import time
from pathlib import Path

import pytest
from okestre_desktop.local_engine import LocalEngine, folder_key
from okestre_local.config import Config


@pytest.fixture
def engine(tmp_path):
    config = Config(tmp_path / "agent")
    config.save({"token":"test", "server":"https://example.invalid", "device_id":"device", "roots":{}})
    catalog = []
    calls = []
    def resolve(data, path, body):
        calls.append((path, body))
        return {"project_id":71, "subscribed":True}
    instance = LocalEngine(config, lambda: list(catalog), desktop_home=tmp_path/"desktop", resolve=resolve)
    instance.owned = True
    def add(name):
        path = tmp_path / name
        path.mkdir()
        project = {"id":len(catalog)+1, "name":name, "path":str(path)}
        catalog.append(project)
        return project
    return instance, config, catalog, add, calls


def test_policy_is_opt_in_persistent_and_does_not_upgrade(engine):
    instance, config, catalog, add, calls = engine
    first = add("Existing")
    instance.reconcile()
    assert config.load()["roots"] == {}
    instance.policy("read")
    before = config.load()
    key = before["desktop_shares"][folder_key(first["path"])]
    assert not before["roots"][key]["writable"]
    instance.policy("write")
    second = add("Future")
    instance.reconcile()
    current = config.load()
    assert not current["roots"][key]["writable"]
    assert current["roots"][current["desktop_shares"][folder_key(second["path"])]]["writable"]
    original_bytes = config.file.read_bytes()
    instance.reconcile()
    assert config.file.read_bytes() == original_bytes
    instance.policy("off")
    third = add("NotShared")
    instance.reconcile()
    assert folder_key(third["path"]) not in config.load()["desktop_shares"]
    assert len(config.load()["roots"]) == 2


def test_removed_and_denied_projects_are_not_reauthorized(engine):
    instance, config, catalog, add, calls = engine
    first, second = add("First"), add("Second")
    instance.permission(first["id"], "off")
    instance.policy("write")
    data = config.load()
    assert len(data["roots"]) == 1
    root_id = data["desktop_shares"][folder_key(second["path"])]
    instance.permission(second["id"], "off")
    instance.reconcile()
    assert config.load()["roots"][root_id]["paused"]
    instance.permission(second["id"], "read")
    assert not config.load()["roots"][root_id]["paused"]
    catalog.remove(second)
    instance.reconcile()
    assert config.load()["roots"][root_id]["paused"]
    catalog.append(second)
    instance.reconcile()
    assert config.load()["roots"][root_id]["paused"]
    data = config.load()
    del data["roots"][root_id]
    config.save(data)
    instance.reconcile()
    assert config.load()["roots"] == {}
    with pytest.raises(ValueError, match="removido"):
        instance.permission(second["id"], "write")


def test_legacy_share_keeps_identity_and_no_overlap(engine):
    instance, config, catalog, add, calls = engine
    first = add("Legacy")
    root_id = config.add_root(first["path"], first["name"], writable=True)
    nested = Path(first["path"]) / "Nested"
    nested.mkdir()
    catalog.append({"id":2,"name":"Nested","path":str(nested)})
    instance.policy("read")
    roots = config.load()["roots"]
    assert list(roots) == [root_id]
    assert roots[root_id]["writable"]
    instance.permission(first["id"], "read")
    assert not config.load()["roots"][root_id]["writable"]
    with pytest.raises(ValueError, match="sobreposta"):
        instance.permission(2,"write")
    instance.bind_one()
    state = instance.snapshot()
    assert calls == [(first["path"],{"action":"status"})]
    assert state["projects"][0]["remote_id"] == 71
    assert state["projects"][0]["subscribed"]
    instance.pause(True)
    instance.reconcile()
    assert instance.snapshot()["paused"]
    assert config.load()["device_id"] == "device"


def test_refuses_private_folder_and_changes_without_lock(engine):
    instance, config, catalog, add, calls = engine
    project = add("Normal")
    catalog.append({"id":2,"name":"Private","path":str(config.home)})
    instance.policy("write")
    assert len(config.load()["roots"]) == 1
    with pytest.raises(ValueError,match="privada"):
        instance.permission(2,"read")
    instance.owned=False
    before=config.file.read_bytes()
    with pytest.raises(ValueError,match="agente anterior"):
        instance.permission(project["id"],"off")
    assert config.file.read_bytes()==before


def test_embedded_relay_exclusive_lock_and_shutdown(tmp_path):
    config=Config(tmp_path/"agent")
    config.save({"roots":{}})
    started=[]
    class Relay:
        def __init__(self, config, status):
            import threading
            self.stopping=threading.Event()
            self.status=status
        async def run(self):
            started.append(True)
            self.status("Conectado")
            while not self.stopping.is_set():
                await asyncio.sleep(.02)
    engine=LocalEngine(config,lambda:[],desktop_home=tmp_path/"desktop",relay_factory=Relay)
    try:
        with config.single_instance():
            engine.start()
            time.sleep(.4)
            assert not engine.owned and not started
        deadline=time.monotonic()+6
        while not started and time.monotonic()<deadline:
            time.sleep(.05)
        assert started==[True] and engine.owned
    finally:
        engine.close()
    assert not engine.thread.is_alive()
    with config.single_instance():
        pass
