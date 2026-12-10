"""Lifecycle of isolated, packaged Builder workspaces (one per Okestre project)."""
import json
import os
from pathlib import Path
import queue
import shutil
import subprocess
import sys
import threading
from .builder_gateway import BuilderGateway
from gitide_server.ai.gateway import GatewayError


class BuilderManager:
    def __init__(self, home, origin):
        self.home, self.origin = Path(home), origin
        self.items = {}
        self.lock = threading.RLock()
        if getattr(sys, 'frozen', False):
            self.bundle = Path(sys.executable).parent.parent / 'builder-visual'
            self.node = Path(sys._MEIPASS) / 'frontend-runtime' / 'node.exe'
        else:
            self.bundle = Path(__file__).resolve().parents[1] / 'outputs' / 'builder-visual'
            self.node = shutil.which('node')

    def start(self, project_id, project_name=None, project_root=None, *, knowledge_allowed=False):
        project_id = int(project_id)
        project_root = str(Path(project_root).resolve(strict=True)) if project_root else None
        if project_root and not Path(project_root).is_dir():
            raise ValueError('Pasta do projeto indisponível.')
        if project_id < 1:
            raise ValueError('Projeto inválido.')
        with self.lock:
            previous = self.items.get(project_id)
            if previous and previous['process'].poll() is None:
                if previous.get('project_root') == project_root and previous.get('knowledge_allowed', False) == knowledge_allowed:
                    return dict(ok=True, **previous['ready'])
                previous['process'].terminate()
                previous['process'].wait(timeout=5)
            if not (self.bundle / 'editor/index.html').is_file() or not self.node:
                raise ValueError('Builder não empacotado. Execute scripts/build-builder.ps1 ou instale a versão com Builder Visual.')
            data = self.home / 'builder' / 'projects' / str(project_id)
            data.mkdir(parents=True, exist_ok=True)
            log = (data / 'runtime.log').open('a', encoding='utf-8')
            env = os.environ.copy()
            # The Node child never needs billable API credentials. Python resolves them.
            for key in ('OPENAI_API_KEY', 'CODEX_API_KEY', 'CODEX_ACCESS_TOKEN'):
                env.pop(key, None)
            if env.get('OKESTRE_CODEX_HOME'):
                env['CODEX_HOME'] = env['OKESTRE_CODEX_HOME']
                from gitide_server.ai.codex import executable
                try: env['CODEX_BIN'] = executable()
                except ValueError: pass
            process = subprocess.Popen([str(self.node), str(self.bundle / 'server.mjs'), '--home', str(data),
                '--parent-origin', self.origin, '--project-name', project_name or f'Projeto {project_id}', *(['--project-root', project_root] if project_root else [])], cwd=self.bundle, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                stderr=log, env=env, text=True, encoding='utf-8', creationflags=subprocess.CREATE_NO_WINDOW if os.name == 'nt' else 0)
            messages = queue.Queue()
            channel = BuilderGateway(project_id, knowledge_allowed=True) if knowledge_allowed else BuilderGateway(project_id)
            write_lock = threading.Lock()
            def consume():
                try:
                    for line in process.stdout:
                        try:
                            message = json.loads(line)
                            if message.get('type') == 'ready':
                                messages.put(message)
                            elif message.get('type') == 'ai_gateway':
                                request_id = message.get('id')
                                if not isinstance(request_id, str) or len(request_id) > 64:
                                    continue
                                reply = {'type': 'ai_gateway_result', 'id': request_id}
                                try:
                                    if len(line) > 32 * 1024 * 1024:
                                        raise GatewayError('request_too_large', 'Contexto muito grande.')
                                    reply['result'] = channel.handle(message.get('data'))
                                except GatewayError as exc:
                                    reply['error'] = str(exc)
                                    reply['code'] = exc.code
                                except Exception:
                                    reply['error'] = 'Falha no gateway interno.'
                                with write_lock:
                                    process.stdin.write(json.dumps(reply, ensure_ascii=True) + '\n')
                                    process.stdin.flush()
                        except ValueError:
                            pass
                        except (OSError, BrokenPipeError):
                            break
                finally:
                    channel.close()
                    messages.put(None)
                    log.close()
            threading.Thread(target=consume, daemon=True).start()
            try:
                ready = messages.get(timeout=30)
                if not ready or not ready.get('origin', '').startswith('http://127.0.0.1:'):
                    raise ValueError('O Builder não iniciou. Consulte runtime.log na pasta do Builder.')
                self.items[project_id] = dict(process=process, project_root=project_root, knowledge_allowed=knowledge_allowed, write_lock=write_lock, ready={**{k:ready[k] for k in ('url','origin')}, 'contextualAssistantVersion': ready.get('contextualAssistantVersion', 0)})
                return dict(ok=True, **self.items[project_id]['ready'])
            except Exception:
                process.terminate()
                process.wait(timeout=5)
                raise ValueError('Não foi possível iniciar o Builder Visual. Consulte o log local.') from None

    def close(self):
        with self.lock:
            for item in self.items.values():
                process = item['process']
                if process.poll() is not None:
                    continue
                try:
                    with item['write_lock']:
                        process.stdin.write('shutdown\n')
                        process.stdin.flush()
                        process.stdin.close()
                    process.wait(timeout=8)
                except (OSError, subprocess.TimeoutExpired):
                    process.terminate()
                    process.wait(timeout=5)
            self.items.clear()
