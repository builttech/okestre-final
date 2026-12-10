import asyncio
import logging
import time

from okestre_local.client import Agent, failure_reason
from okestre_local.config import Config


def test_stable_session_resets_backoff_even_on_exception(tmp_path, monkeypatch, caplog):
    config = Config(tmp_path)
    config.save({"server": "http://localhost", "token": "secret-test", "roots": {}})
    agent = Agent(config)
    attempts = 0

    async def session(settings, version):
        nonlocal attempts
        attempts += 1
        if attempts == 3:
            agent.connected_since = time.monotonic() - 60
        raise OSError("secret-test must never be logged")

    async def sleep(_):
        if attempts == 3:
            agent.stopping.set()

    monkeypatch.setattr(agent, "session", session)
    monkeypatch.setattr(asyncio, "sleep", sleep)
    caplog.set_level(logging.INFO)
    asyncio.run(agent.run())
    records = [r.getMessage() for r in caplog.records if "relay_disconnected" in r.getMessage()]
    assert len(records) == 3
    assert "retry_s=2" in records[1]
    assert "retry_s=1" in records[2]
    assert "secret-test" not in caplog.text


def test_diagnostics_never_include_exception_contents():
    assert failure_reason(TimeoutError("private endpoint/token")) == "timeout"
    assert failure_reason(OSError("private file")) == "transport_error"
