"""Launch the real dev:web entry point with an isolated, unpaired profile."""
import re
import socket
import subprocess
import sys
import time
from pathlib import Path

import pytest
from playwright.sync_api import sync_playwright, expect
from okestre_local.config import Config


def test_web_entrypoint_shows_integrated_connections(tmp_path):
    home = tmp_path / "desktop"
    agent = Config(tmp_path / "agent")
    agent.save({"roots": {}})
    before = agent.file.read_bytes()
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    root = Path(__file__).resolve().parents[1]
    log = tmp_path / "web.log"
    with log.open("w", encoding="utf-8") as stream:
        process = subprocess.Popen(
            [sys.executable, "-u", str(root / "okestre-web.py"), "--home", str(home),
             "--agent-home", str(agent.home), "--port", str(port), "--no-browser"],
            cwd=root, stdout=stream, stderr=stream,
        )
        try:
            deadline = time.monotonic() + 45
            launch = None
            while time.monotonic() < deadline:
                output = log.read_text(encoding="utf-8", errors="replace")
                match = re.search(r"http://127\.0\.0\.1:\d+/desktop-launch/[A-Za-z0-9_-]+", output)
                if match:
                    launch = match.group()
                    break
                if process.poll() is not None:
                    break
                time.sleep(.15)
            assert launch is not None, "Web local não inicializou"
            with sync_playwright() as p:
                browser = p.chromium.launch(channel="msedge", headless=True)
                try:
                    page = browser.new_page(viewport={"width":1440,"height":950})
                    page.goto(launch)
                    page.wait_for_function("!!window.okestreSettings")
                    assert page.evaluate("window.OKESTRE_INTEGRATED_ENGINE") is True
                    page.evaluate("switchTab('tab-settings')")
                    page.get_by_role("button", name="Conexões e permissões", exact=True).click()
                    expect(page.locator("#oc-engine")).to_have_text("Serviço integrado ativo", timeout=20000)
                    expect(page.get_by_role("button", name="Conectar com minha conta", exact=True)).to_be_visible()
                    expect(page.locator("#oc-pair-submit")).to_be_enabled()
                    expect(page.locator("#oc-policy")).to_be_disabled()
                    assert page.request.post(f"http://127.0.0.1:{port}/desktop/action",
                        data={"action":"engine_state"}).status == 403
                    page.goto(f"http://127.0.0.1:{port}/local-devices")
                    expect(page.locator("#oc-pair-submit")).to_be_visible(timeout=20000)
                finally:
                    browser.close()
        finally:
            process.terminate()
            try:
                process.wait(15)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()
    assert agent.file.read_bytes() == before
