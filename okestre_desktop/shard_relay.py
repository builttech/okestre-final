"""Execute only allowlisted Ops Infra calls using the Desktop's existing encrypted connection."""
import asyncio
import json
import os
import re
from fastapi import HTTPException
from gitide_server.shard_catalog import (
    TOOLS, META_TOOLS, WRITE_TOOLS, PRIVATE_RESULTS, CONTENT_READS, operation,
)
from okestre_local.protocol import BridgeError

# Defense in depth: do not relay recognized credential fields, signed URLs or bearer values.
_SECRET = re.compile(r"password|passwd|credential|secret|token|api.?key|anon.?key|service.?role.?key|private.?key|authorization|connection.?url|database.?url|dsn|cookie|signed.?url|download.?url", re.I)
_INLINE = re.compile(r"(?i)(bearer\s+)[^\s\"']+|([\w+.-]+://)[^\s/@:]+:[^\s/@]+@|([?&](?:token|key|signature|sig|password|x-amz-signature|x-amz-credential)=)[^&\s]+")
_ASSIGN = re.compile(r"(?i)((?:[\w-]*(?:password|passwd|secret|token|api[_-]?key|anon[_-]?key|service[_-]?role[_-]?key|authorization)[\w-]*)\s*[:=]\s*)[^\s,;]+")
_PRIVATE_FIELDS = {"key", "env", "envs", "environment", "environmentvariables",
                   "variables", "headers", "auth", "curl", "connectionstring"}

def sanitize(value):
    if isinstance(value, dict):
        return {k: "[redacted]" if (_SECRET.search(str(k)) or
                re.sub(r"[^a-z]", "", str(k).casefold()) in _PRIVATE_FIELDS)
                else sanitize(v) for k, v in value.items()}
    if isinstance(value, list):
        return [sanitize(v) for v in value]
    if isinstance(value, str):
        # MCP content is often a text block containing JSON.
        try:
            nested = json.loads(value)
        except (ValueError, TypeError):
            nested = None
        if isinstance(nested, (list, dict)):
            return json.dumps(sanitize(nested), ensure_ascii=False)
        value = _INLINE.sub(lambda m: (next((x for x in m.groups() if x), "") + "[redacted]"), value)
        return _ASSIGN.sub(r"\1[redacted]", value)
    return value

def relay_error(error, write=False):
    if write:
        return BridgeError('ops_infra_call_failed_result_unknown')
    known = {'ops_infra_rate_limited', 'ops_infra_auth_failed', 'ops_infra_timeout',
             'ops_infra_busy', 'ops_infra_denied', 'ops_infra_unknown_tool',
             'ops_infra_catalog_invalid', 'invalid_arguments', 'ops_infra_connection_failed'}
    return BridgeError(error.detail if isinstance(error.detail, str) and error.detail in known else 'ops_infra_call_failed')


def _key(path):
    return os.path.normcase(os.path.abspath(path))

def execute_ops(existing, agent_config, root_id, root_path, tool, arguments, confirm=None):
    """Resolve a shared path to exactly one local Desktop project; never use the Connect ID."""
    if tool not in TOOLS | META_TOOLS or not isinstance(arguments, dict):
        raise BridgeError("invalid_arguments")
    if len(json.dumps(arguments, ensure_ascii=False, allow_nan=False).encode("utf-8")) > 60000:
        raise BridgeError("invalid_arguments")
    write = operation(tool) == "ops_infra_write"
    def check_root():
        data = agent_config.load()
        root = data.get("roots", {}).get(root_id)
        if (data.get("paused") or not root or root.get("paused")
                or _key(root["path"]) != _key(root_path)
                or (write and not root.get("writable"))):
            raise BridgeError("ops_infra_denied")
    check_root()
    with existing.SessionLocal() as db:
        matches = [p for p in db.query(existing.Project).filter_by(storage_kind="server").all()
                   if _key(p.path) == _key(root_path)]
        if len(matches) != 1:
            raise BridgeError("ops_infra_project_not_found")
        project = matches[0]
        manager = existing.ops_mcp_connection
        settings = manager.public(project)
        if tool == "ops_infra_status":
            return settings
        if settings.get("connection_type") != "mcp" or not settings.get("allow_ai") or not settings.get("has_key"):
            raise BridgeError("ops_infra_denied")
        if tool in META_TOOLS:
            try:
                discovered = asyncio.run(manager.test(project))
            except HTTPException as error:
                raise relay_error(error) from None
            if tool == "ops_infra_test_mcp":
                return {"connected": bool(discovered.get("connected")), "count": discovered.get("count"), **settings}
            name = arguments.get("tool_name")
            if name is not None and not isinstance(name, str):
                raise BridgeError("invalid_arguments")
            items = [item if name else {k: v for k, v in item.items() if k != "inputSchema"}
                     for item in discovered.get("tools", []) if not name or item.get("name") == name]
            return {"connected": True, "count": len(items), "tools": items,
                    "note": "Only the locally allowlisted Shard tools are callable."}

        # The local user must approve every mutation and every arbitrary-content/credential read.
        # A model-provided confirmation flag is not accepted.
        initial = manager.read(project)
        if write or tool in PRIVATE_RESULTS or tool in CONTENT_READS:
            if not confirm:
                raise BridgeError("ops_infra_approval_unavailable")
            preview = json.dumps(sanitize(arguments), ensure_ascii=False, indent=2)
            if len(preview) > 12000:
                raise BridgeError("ops_infra_approval_payload_too_large")
            if not confirm(project.name, tool, preview):
                raise BridgeError("ops_infra_denied")
            check_root()
            if manager.read(project) != initial:
                raise BridgeError("ops_infra_denied")
        try:
            result = asyncio.run(manager.call(project, tool, arguments))
        except HTTPException as error:
            # Do not forward provider exception bodies or retry a potentially executed write.
            raise relay_error(error, write) from None
        if tool in PRIVATE_RESULTS:
            return {"isError": bool(result.get("isError")), "tool": tool, "result_withheld": True,
                    "message": "Provider result may contain credentials or signed commands. Inspect the operation in the authorized local provider console; no secret is relayed."}
        if result.get("truncated"):
            # Truncated JSON cannot be reliably scrubbed.
            return {"isError": bool(result.get("isError")), "truncated": True,
                    "message": "Provider output too large to relay safely."}
        return sanitize(result)
