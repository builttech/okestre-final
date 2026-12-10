"""Local-only Codex account lifecycle; no OAuth tokens are handled by Okestre."""
import json
import os
import queue
import subprocess
import threading
import tempfile
import time
import webbrowser
from urllib.parse import urlsplit

from .codex import executable, codex_environment, codex_args

LOGIN_TIMEOUT = 300
RPC_TIMEOUT = 15


def account_state(result):
    account = result.get('account')
    if not isinstance(account, dict):
        return {'status': 'disconnected'}
    if account.get('type') != 'chatgpt':
        return {'status': 'different_auth', 'message': 'Conecte uma conta ChatGPT. Para cobrança por chave, selecione OpenAI API.'}
    return {'status': 'connected', 'email': str(account.get('email') or '')[:254],
            'plan': str(account.get('planType') or '')[:50]}


def official_url(url):
    if not isinstance(url, str) or len(url) > 8192 or any(ord(c) < 32 for c in url):
        raise ValueError('Endereço de autenticação inválido.')
    parsed = urlsplit(url)
    if parsed.scheme != 'https' or parsed.hostname not in {'auth.openai.com', 'chatgpt.com', 'auth0.openai.com'} or parsed.username or parsed.password or parsed.port not in (None, 443):
        raise ValueError('Endereço de autenticação não autorizado.')
    return url


class AccountWire:
    def __init__(self):
        self.process = subprocess.Popen([executable(), *codex_args()],
            env=codex_environment(), cwd=tempfile.gettempdir(), stdin=subprocess.PIPE, stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL, encoding='utf-8', errors='replace', bufsize=1,
            creationflags=0x08000000 if os.name == 'nt' else 0)
        self.messages = queue.Queue(maxsize=256)
        self.notifications = []
        self.seq = 0
        self.closed = threading.Event()
        def read():
            try:
                for line in self.process.stdout:
                    try: value = json.loads(line)
                    except ValueError: continue
                    if not isinstance(value, dict): continue
                    while not self.closed.is_set():
                        try:
                            self.messages.put(value, timeout=.2)
                            break
                        except queue.Full: pass
            finally:
                try: self.messages.put_nowait(None)
                except queue.Full: pass
        threading.Thread(target=read, daemon=True).start()
        try:
            self.request('initialize', {'clientInfo': {'name': 'okestre', 'title': 'Okestre', 'version': '1.0.0'}})
            self.send({'method': 'initialized', 'params': {}})
        except BaseException:
            self.close()
            raise

    def send(self, value):
        self.process.stdin.write(json.dumps(value)+'\n')
        self.process.stdin.flush()

    def request(self, method, params=None):
        self.seq += 1
        seq = self.seq
        self.send({'id': seq, 'method': method, 'params': params or {}})
        until = time.monotonic() + RPC_TIMEOUT
        while time.monotonic() < until:
            try: msg = self.messages.get(timeout=max(.01, until-time.monotonic()))
            except queue.Empty: break
            if msg is None: raise RuntimeError('Codex encerrou a conexão.')
            if msg.get('id') == seq and not msg.get('method'):
                if 'error' in msg: raise RuntimeError('Codex recusou a operação de conta. Confira a versão instalada.')
                return msg.get('result') or {}
            if 'id' in msg and 'method' in msg:
                self.send({'id': msg['id'], 'error': {'code': -32601, 'message': 'Account operations only'}})
            elif msg.get('method') == 'account/login/completed':
                self.notifications.append(msg)
        raise TimeoutError('O Codex não respondeu ao diagnóstico.')

    def completed(self, login_id):
        messages, self.notifications = self.notifications, []
        while True:
            try: msg = self.messages.get_nowait()
            except queue.Empty: break
            if msg is None: raise RuntimeError('Codex encerrou a conexão.')
            if 'id' in msg and 'method' in msg:
                self.send({'id': msg['id'], 'error': {'code': -32601, 'message': 'Account operations only'}})
            else: messages.append(msg)
        for msg in messages:
            if msg.get('method') == 'account/login/completed':
                params = msg.get('params') or {}
                if params.get('loginId') == login_id:
                    return params.get('success') is True
        return None

    def close(self):
        self.closed.set()
        if self.process.poll() is None:
            self.process.terminate()
            try: self.process.wait(timeout=3)
            except subprocess.TimeoutExpired:
                self.process.kill()
                self.process.wait(timeout=3)
        for stream in (self.process.stdin, self.process.stdout):
            if stream: stream.close()


class CodexAccount:
    def __init__(self, factory=AccountWire, browser=webbrowser.open, clock=time.monotonic):
        self.factory, self.browser, self.clock = factory, browser, clock
        self.lock = threading.RLock()
        self.wire = None
        self.login_id = None
        self.deadline = 0
        self.url = None

    def _clear(self):
        wire, self.wire = self.wire, None
        self.login_id = self.url = None
        self.deadline = 0
        if wire: wire.close()

    def _cancel(self):
        try:
            if self.wire and self.login_id:
                self.wire.request('account/login/cancel', {'loginId': self.login_id})
        finally: self._clear()

    def status(self):
        with self.lock:
            if self.wire:
                try:
                    completed = self.wire.completed(self.login_id)
                    if completed is not None:
                        try:
                            return account_state(self.wire.request('account/read', {'refreshToken': False})) if completed else {'status': 'failed', 'message': 'Login cancelado ou recusado. Tente novamente.'}
                        finally: self._clear()
                    if self.clock() >= self.deadline:
                        self._cancel()
                        return {'status': 'failed', 'message': 'Tempo de conexão expirado. Tente novamente.'}
                    return {'status': 'pending'}
                except Exception:
                    self._clear()
                    return {'status': 'failed', 'message': 'A conexão foi interrompida. Tente novamente.'}
            try: executable()
            except ValueError: return {'status': 'missing', 'message': 'Codex CLI não encontrado. Instale e verifique novamente.'}
            wire = None
            try:
                wire = self.factory()
                return account_state(wire.request('account/read', {'refreshToken': False}))
            except Exception:
                return {'status': 'error', 'message': 'Não foi possível consultar o Codex. Confira a instalação e a versão.'}
            finally:
                if wire: wire.close()

    def limits(self):
        """Explicit read-only usage diagnostic; never redeem credits or run a turn."""
        from .consumption import rate_windows
        with self.lock:
            if self.wire:
                return {"status": "pending", "message": "Conclua primeiro a conexão."}
            wire = None
            try:
                wire = self.factory()
                state = account_state(wire.request("account/read", {"refreshToken": False}))
                if state["status"] != "connected":
                    return state
                result = wire.request("account/rateLimits/read")
                snapshot = result.get("rateLimits") or {}
                buckets = result.get("rateLimitsByLimitId") or {}
                if isinstance(buckets, dict) and isinstance(buckets.get("codex"), dict):
                    snapshot = buckets["codex"]
                windows = rate_windows({"rateLimits": snapshot})
                state["rate_limits"] = windows
                credits = snapshot.get("credits")
                if isinstance(credits, dict):
                    state["credits"] = {key: credits[key] for key in ("hasCredits", "unlimited")
                                        if type(credits.get(key)) is bool}
                state["message"] = ("Limites retornados pelo Codex. A conexão não garante saldo ou acesso ao modelo."
                                    if windows else "Conta conectada, mas o Codex não informou as janelas de limite.")
                return state
            except Exception:
                return {"status": "error", "message": "Não foi possível consultar os limites. Verifique a versão do CLI e a conexão."}
            finally:
                if wire:
                    wire.close()

    def connect(self):
        with self.lock:
            if self.wire: return {'status': 'pending'}
            wire = None
            try:
                wire = self.factory()
                current = account_state(wire.request('account/read', {'refreshToken': False}))
                if current['status'] == 'connected':
                    wire.close()
                    return current
                login = wire.request('account/login/start', {'type': 'chatgpt'})
                if login.get('type') != 'chatgpt' or not isinstance(login.get('loginId'), str):
                    raise ValueError('Fluxo de login incompatível.')
                self.wire, self.login_id = wire, login['loginId']
                self.url = official_url(login.get('authUrl'))
                self.deadline = self.clock() + LOGIN_TIMEOUT
                # Do not send the OAuth URL (state/PKCE) to the renderer or logs.
                self.browser(self.url)
                return {'status': 'pending'}
            except Exception:
                if self.wire:
                    try: self._cancel()
                    except Exception: pass
                elif wire: wire.close()
                return {'status': 'error', 'message': 'Não foi possível iniciar o login. Verifique o Codex CLI e tente novamente.'}

    def reopen(self):
        with self.lock:
            if self.wire and self.url and self.clock() < self.deadline:
                self.browser(self.url)
                return {'status': 'pending'}
            return self.status()

    def cancel(self):
        with self.lock:
            if self.wire:
                try: self._cancel()
                except Exception: pass
            return self.status()

    def disconnect(self):
        with self.lock:
            if self.wire:
                self._cancel()
            wire = self.factory()
            try:
                wire.request('account/logout')
                return account_state(wire.request('account/read', {'refreshToken': False}))
            finally: wire.close()

    def close(self):
        with self.lock:
            if self.wire:
                try: self._cancel()
                except Exception: self._clear()
