"""Owned Vite front-end processes. Never executes a project's generic start script."""
import json
import os
from pathlib import Path
import shutil
import socket
import subprocess
import sys
import tempfile
import time

import requests


def project_folder(root, directory='.'):
    root = Path(root).resolve()
    folder = (root / directory).resolve()
    if not folder.is_relative_to(root) or not folder.is_dir():
        raise ValueError('A pasta do front-end deve estar dentro do projeto.')
    return folder


def detect(root, directory='.'):
    folder = project_folder(root, directory)
    package = folder / 'package.json'
    data = json.loads(package.read_text(encoding='utf-8-sig')) if package.is_file() else {}
    dependencies = {**data.get('dependencies', {}), **data.get('devDependencies', {})}
    vite = folder / 'node_modules/vite/bin/vite.js'
    return {'directory': directory, 'framework': 'Vue' if 'vue' in dependencies else 'React' if 'react' in dependencies else 'HTML',
            'vite': 'vite' in dependencies or vite.is_file(), 'installed': vite.is_file(),
            'entry': 'index.html', 'package': package.is_file()}


def prepare_dependencies(root, directory):
    folder = project_folder(root, directory)
    if not (folder / 'package.json').is_file():
        raise ValueError('package.json não encontrado na pasta do front-end.')
    bundled = Path(getattr(sys, '_MEIPASS', '')) / 'frontend-runtime'
    node = bundled / 'node.exe' if (bundled / 'node.exe').is_file() else Path(shutil.which('node') or '')
    npm = bundled / 'npm/bin/npm-cli.js' if (bundled / 'npm/bin/npm-cli.js').is_file() else node.parent / 'node_modules/npm/bin/npm-cli.js'
    if not node.is_file() or not npm.is_file():
        raise ValueError('Node/npm não encontrado. Use o Desktop com runtime incluído ou instale o Node.js.')
    command = 'ci' if (folder / 'package-lock.json').is_file() else 'install'
    result = subprocess.run([str(node), str(npm), command, '--ignore-scripts', '--no-audit', '--no-fund'],
        cwd=str(folder), stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
        timeout=240, creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
    if result.returncode:
        raise ValueError('Não foi possível instalar as dependências. Confira package.json, lockfile, acesso ao registro npm e autenticação de pacotes privados.')
    return {'prepared': True, 'message': 'Dependências instaladas. Clique em Renderizar.'}


class FrontendProcess:
    def __init__(self, root, directory):
        self.folder = project_folder(root, directory)
        self.process = None
        self.temp = None
        self.log = None
        info = detect(root, directory)
        if not info['vite']:
            raise ValueError('Esta pasta não contém um projeto Vite. Selecione a pasta do front-end ou use o modo HTML.')
        if not info['installed']:
            raise ValueError('Dependências ausentes. Instale as dependências do front-end antes de iniciar a prévia.')
        bundled_node = Path(getattr(sys, '_MEIPASS', '')) / 'frontend-runtime/node.exe'
        node = str(bundled_node) if bundled_node.is_file() else shutil.which('node')
        if not node:
            raise ValueError('Node.js não encontrado. Instale o Node.js ou use o Desktop com runtime incluído.')
        with socket.socket() as sock:
            sock.bind(('127.0.0.1', 0))
            port = sock.getsockname()[1]
        self.origin = f'http://127.0.0.1:{port}'
        self.temp = tempfile.TemporaryDirectory(prefix='okestre-frontend-')
        self.log = open(Path(self.temp.name) / 'vite.log', 'w+b')
        env = dict(os.environ, BROWSER='none', NODE_ENV='development')
        env.pop('NODE_OPTIONS', None)
        try:
            self.process = subprocess.Popen([node, str(self.folder / 'node_modules/vite/bin/vite.js'),
                '--host', '127.0.0.1', '--port', str(port), '--strictPort'], cwd=str(self.folder), env=env,
                stdin=subprocess.DEVNULL, stdout=self.log, stderr=self.log,
                creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
            client = requests.Session()
            client.trust_env = False
            try:
                for _ in range(200):
                    if self.process.poll() is not None:
                        raise ValueError('O servidor Vite encerrou durante a inicialização. Confira as dependências e a configuração do front-end.')
                    try:
                        if client.get(self.origin, timeout=.5).status_code < 500:
                            return
                    except requests.RequestException:
                        pass
                    time.sleep(.1)
                raise ValueError('O front-end não respondeu em 30 segundos. Confira sua configuração Vite.')
            finally:
                client.close()
        except Exception:
            self.close()
            raise

    def close(self):
        if self.process and self.process.poll() is None:
            if os.name == 'nt':
                subprocess.run(['taskkill', '/PID', str(self.process.pid), '/T', '/F'],
                    stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                    creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
            else:
                self.process.terminate()
            try:
                self.process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                self.process.kill()
                self.process.wait()
        if self.log:
            self.log.close()
        if self.temp:
            self.temp.cleanup()
