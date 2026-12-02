"""Shard MCP relay regression tests (no provider credentials or network)."""
import asyncio
from contextlib import contextmanager
from types import SimpleNamespace
import pytest

from gitide_server.shard_catalog import TOOLS, META_TOOLS, READ_TOOLS, WRITE_TOOLS
from gitide_server.mcp_server import create_mcp, request_grant
from okestre_local.executor import Executor
from okestre_local.protocol import BridgeError
from okestre_desktop.shard_relay import execute_ops, sanitize


def test_catalog_and_registration():
    bridge = object()
    mcp, _, _ = create_mcp(lambda _: True, bridge=bridge, remote_only=True)
    names = {t.name for t in asyncio.run(mcp.list_tools())}
    assert len(TOOLS) == 89
    assert not READ_TOOLS & WRITE_TOOLS
    assert {"shard_" + name for name in TOOLS} <= names
    assert META_TOOLS | {"ops_infra_mcp_call"} <= names


def test_dispatch_checks_oauth_and_terminal_scope():
    calls = []
    class Bridge:
        async def request(self, project, op, args, subject, writable):
            calls.append((op, args, subject, writable))
            return {"ok": True}
    @contextmanager
    def sessions():
        yield SimpleNamespace(get=lambda model, ident: SimpleNamespace(storage_kind="device", id=ident))
    mcp, _, _ = create_mcp(lambda _: True, session_factory=sessions, bridge=Bridge(), remote_only=True)
    async def run():
        token = request_grant.set(SimpleNamespace(subject="owner", project_ids={2}, can_write=False, can_execute=False))
        try:
            await mcp.call_tool("shard_list_apps", {"project_id": 2})
            with pytest.raises(Exception):
                await mcp.call_tool("shard_list_apps", {"project_id": 1})
            with pytest.raises(Exception):
                await mcp.call_tool("shard_delete_app", {"project_id": 2, "arguments": {"id": "test"}})
            with pytest.raises(Exception):
                await mcp.call_tool("ops_infra_mcp_call", {"project_id": 2, "tool_name": "delete_app"})
        finally:
            request_grant.reset(token)
        token = request_grant.set(SimpleNamespace(subject="owner", project_ids={2}, can_write=True, can_execute=False))
        try:
            with pytest.raises(Exception):
                await mcp.call_tool("shard_exec_command", {"project_id": 2})
            await mcp.call_tool("shard_restart_app", {"project_id": 2, "arguments": {"id": "test"}})
        finally:
            request_grant.reset(token)
    asyncio.run(run())
    assert calls == [
        ("ops_infra_read", {"tool_name": "list_apps", "arguments": {}}, "owner", False),
        ("ops_infra_write", {"tool_name": "restart_app", "arguments": {"id": "test"}}, "owner", True),
    ]


@pytest.fixture
def local(tmp_path):
    root = tmp_path / "project"
    root.mkdir()
    project = SimpleNamespace(id=27, path=str(root), name="Fixture")
    config = {"roots": {"root": {"path": str(root), "writable": True}}}
    calls = []
    manager = SimpleNamespace(
        public=lambda p: {"connection_type": "mcp", "allow_ai": True, "has_key": True},
        read=lambda p: {"key": "encrypted-placeholder"},
    )
    async def call(p, name, arguments):
        calls.append((p.id, name, arguments))
        return {"isError": False, "structuredContent": {"name": "fixture", "password": "test-secret"}}
    async def discover(p):
        return {"connected": True, "count": 1, "tools": [
            {"name": "list_apps", "inputSchema": {"type": "object"}}]}
    manager.call, manager.test = call, discover
    @contextmanager
    def session():
        yield SimpleNamespace(query=lambda _: SimpleNamespace(filter_by=lambda **_: SimpleNamespace(all=lambda: [project])))
    existing = SimpleNamespace(SessionLocal=session, Project=object(), ops_mcp_connection=manager)
    return existing, SimpleNamespace(load=lambda: config), root, calls, manager, config


def test_local_scope_authorization_and_confirmation(local):
    existing, config, root, calls, manager, data = local
    def run(tool, args=None, confirm=None):
        return execute_ops(existing, config, "root", root, tool, args or {}, confirm)
    result = run("list_apps")
    assert result["structuredContent"]["password"] == "[redacted]"
    assert calls[0][0] == 27
    assert run("ops_infra_test_mcp")["connected"]
    assert run("ops_infra_mcp_tools", {"tool_name": "list_apps"})["tools"][0]["inputSchema"] == {"type": "object"}
    with pytest.raises(BridgeError, match="approval_unavailable"):
        run("restart_app")
    with pytest.raises(BridgeError, match="denied"):
        run("delete_app", confirm=lambda *args: False)
    assert len(calls) == 1
    assert run("restart_app", {"id": "app"}, confirm=lambda *args: True)["isError"] is False
    assert run("get_envs", confirm=lambda *args: True)["result_withheld"]
    data["roots"]["root"]["writable"] = False
    with pytest.raises(BridgeError, match="denied"):
        run("restart_app", confirm=lambda *args: True)
    manager.public = lambda p: {"connection_type": "mcp", "allow_ai": False, "has_key": True}
    with pytest.raises(BridgeError, match="denied"):
        run("list_apps")
    assert len(calls) == 3


def test_recheck_after_confirmation(local):
    existing, config, root, calls, manager, data = local
    def revoke(*args):
        data["roots"]["root"]["writable"] = False
        return True
    with pytest.raises(BridgeError, match="denied"):
        execute_ops(existing, config, "root", root, "delete_app", {}, revoke)
    assert not calls


def test_executor_does_not_allow_write_via_read_operation(tmp_path):
    root = tmp_path / "root"
    root.mkdir()
    identifier = "a" * 32
    executor = Executor({identifier: {"path": str(root), "writable": False}}, tmp_path / "data")
    calls = []
    executor.ops_handler = lambda *args: calls.append(args)
    message = {"request_id": "b" * 32, "root_id": identifier, "operation": "ops_infra_read",
               "arguments": {"tool_name": "delete_app", "arguments": {}}, "can_write": False}
    with pytest.raises(BridgeError, match="denied"):
        executor.dispatch(message)
    message["operation"] = "ops_infra_write"
    with pytest.raises(BridgeError, match="read_only"):
        executor.dispatch(message)
    assert not calls


def test_nested_secret_fields_are_scrubbed():
    raw = {"content": [{"type": "text", "text": '{"api_key":"secret-value","name":"app"}'}]}
    assert "secret-value" not in str(sanitize(raw))


def test_safe_provider_errors_preserved(local):
    from fastapi import HTTPException
    existing, config, root, calls, manager, data = local
    async def fail(*args):
        raise HTTPException(429, 'ops_infra_rate_limited')
    manager.call = fail
    manager.test = fail
    for tool in ['list_databases', 'list_vms', 'list_custom_images', 'ops_infra_test_mcp']:
        with pytest.raises(BridgeError, match='ops_infra_rate_limited'):
            execute_ops(existing, config, 'root', root, tool, {})
