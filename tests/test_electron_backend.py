"""Exercise the actual private host protocol and parent-disconnect cleanup."""
import json
import queue
import subprocess
import sys
import threading
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import requests


def test_host_dialog_authentication_and_parent_disconnect(tmp_path):
    root = Path(__file__).resolve().parents[1]
    messages = queue.Queue()
    with (tmp_path / 'backend.log').open('w') as log:
        process = subprocess.Popen(
            [sys.executable, str(root / 'okestre-electron-backend.py'),
             '--home', str(tmp_path / 'home'), '--agent-home', str(tmp_path / 'agent')],
            cwd=root, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=log, text=True,
        )
        def read():
            for line in process.stdout:
                messages.put(json.loads(line))
        threading.Thread(target=read, daemon=True).start()
        try:
            ready = messages.get(timeout=60)
            assert ready['type'] == 'ready'
            origin, key = ready['url'].split('/desktop-launch/')
            assert requests.get(origin + '/api/info', timeout=10).status_code in (401, 403)
            with requests.Session() as session:
                assert session.get(ready['url'], timeout=10).status_code == 200
                assert session.post(origin + '/desktop/action', json={'action': 'state'}, timeout=10).status_code == 403
                with ThreadPoolExecutor() as pool:
                    response = pool.submit(session.post, origin + '/desktop/action',
                                           headers={'x-desktop-key': key}, json={'action': 'choose_agent'}, timeout=15)
                    assert messages.get(timeout=10) == {'type': 'choose-agent'}
                    process.stdin.write(json.dumps({'type': 'dialog-result', 'paths': []}) + '\n')
                    process.stdin.flush()
                    assert response.result(timeout=20).json() == {'ok': True, 'data': ''}
            # Losing the parent pipe must stop the server without an HTTP shutdown API.
            process.stdin.close()
            assert process.wait(timeout=15) == 0
        finally:
            if process.poll() is None:
                process.kill()
                process.wait(timeout=10)
