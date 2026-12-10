"""Materialize Builder source in the project's frontend without clobbering user edits."""
import base64
import hashlib
import json
from pathlib import Path
import threading
import uuid

_lock = threading.RLock()


class SourceConflict(ValueError):
    """Export is pending; the separately persisted visual project is still usable."""
    def __init__(self, files):
        self.files = sorted(files)
        super().__init__('Front-end alterado fora do Builder. Nenhum arquivo foi sobrescrito: ' + ', '.join(self.files[:12]))


def digest(data):
    return hashlib.sha256(data).hexdigest()


def safe_file(root, name):
    parts = name.split('/')
    if not name or any(p in ('', '.', '..') or ':' in p or '\\' in p for p in parts):
        raise ValueError('Caminho inválido no front-end: ' + name)
    if any(p.lower() in ('.git', 'node_modules', '.next', '.okestre') for p in parts):
        raise ValueError('Pasta reservada: ' + name)
    if any(p.lower().startswith('.env') and p != '.env.example' for p in parts):
        raise ValueError('Credenciais não podem ser geradas pelo Builder.')
    target = root.joinpath(*parts)
    if not target.resolve().is_relative_to(root.resolve()) or any(p.is_symlink() for p in [target, *target.parents] if p != root.parent):
        raise ValueError('Links não são permitidos no front-end gerado.')
    return target


def sync_source(workspace, files, assets=None, directories=None):
    with _lock:
        workspace = Path(workspace).resolve()
        root = workspace / 'frontend'
        if root.is_symlink():
            raise ValueError('A pasta frontend não pode ser um link.')
        metadata = workspace / '.okestre'
        if metadata.is_symlink():
            raise ValueError('A pasta .okestre não pode ser um link.')
        manifest = metadata / 'builder-source.json'
        if manifest.is_symlink():
            raise ValueError('Manifesto inválido.')
        prior = json.loads(manifest.read_text('utf-8')) if manifest.exists() else {}
        previous = prior.get('files', {})
        # Include ancestors so nested route renames also remove empty parents.
        def parents(names):
            return {str(parent).replace('\\', '/') for name in names
                    for parent in Path(name).parents if str(parent) != '.'}
        requested_dirs = set(directories or [])
        if len(requested_dirs) > 10000:
            raise ValueError('Volume de pastas inválido.')
        for name in requested_dirs:
            if not name.startswith('app/'):
                raise ValueError('Pasta de página inválida: ' + name)
            safe_file(root, name)
        data = {}
        for name, text in files.items():
            if not isinstance(text, str): raise ValueError('Conteúdo de arquivo inválido.')
            data[name] = text.encode('utf-8')
        for name, content in (assets or {}).items():
            if name in data: raise ValueError('Arquivo duplicado.')
            data[name] = base64.b64decode(content, validate=True)
        if not data or len(data) > 10000 or sum(map(len, data.values())) > 100 * 1024 * 1024:
            raise ValueError('Volume do front-end inválido.')
        paths = {name: safe_file(root, name) for name in set(data) | set(previous)}
        wanted_dirs = requested_dirs | parents(requested_dirs) | parents(data)
        old_dirs = set(prior.get('directories', [])) | parents(previous)
        directory_paths = {name: safe_file(root, name) for name in wanted_dirs | old_dirs}
        if set(data) & wanted_dirs or any(path.exists() and not path.is_dir()
                                         for name, path in directory_paths.items() if name in wanted_dirs):
            raise ValueError('Uma pasta do Builder conflita com um arquivo existente.')
        conflicts = []
        for name, target in paths.items():
            current = digest(target.read_bytes()) if target.is_file() else None
            wanted = digest(data[name]) if name in data else None
            if target.exists() and not target.is_file(): conflicts.append(name)
            elif current != wanted and ((name in previous and current != previous[name]) or (name not in previous and current is not None)):
                conflicts.append(name)
        if conflicts:
            raise SourceConflict(conflicts)
        metadata.mkdir(exist_ok=True)
        # Keep the previous managed version for recovery, including removed files.
        changes = [name for name, target in paths.items() if target.is_file() and (name not in data or target.read_bytes() != data[name])]
        if changes:
            backup = metadata / 'builder-backups' / uuid.uuid4().hex
            if (metadata / 'builder-backups').is_symlink(): raise ValueError('Pasta de backup inválida.')
            for name in changes:
                dest = backup / name
                dest.parent.mkdir(parents=True, exist_ok=True)
                dest.write_bytes(paths[name].read_bytes())
        for name, content in data.items():
            target = paths[name]
            if target.is_file() and target.read_bytes() == content: continue
            target.parent.mkdir(parents=True, exist_ok=True)
            temp = target.with_name(target.name + '.' + uuid.uuid4().hex + '.tmp')
            temp.write_bytes(content)
            temp.replace(target)
        for name in previous.keys() - data.keys():
            paths[name].unlink(missing_ok=True)
        for name in wanted_dirs:
            directory_paths[name].mkdir(parents=True, exist_ok=True)
        for name in sorted(old_dirs - wanted_dirs, key=lambda value: value.count('/'), reverse=True):
            target = directory_paths[name]
            # Never recursively remove a directory: user files keep it alive.
            if target.is_dir() and not any(target.iterdir()):
                target.rmdir()
        temp = metadata / ('builder-source-' + uuid.uuid4().hex + '.tmp')
        temp.write_text(json.dumps({'version': 2, 'directory': 'frontend', 'directories': sorted(wanted_dirs), 'files': {n: digest(v) for n,v in data.items()}}, indent=2), 'utf-8')
        temp.replace(manifest)
        return {'ok': True, 'directory': 'frontend', 'files': len(data)}


def initialize_frontend(workspace, name):
    root = Path(workspace)
    if (root / '.okestre/builder-source.json').exists(): return
    # Existing workspaces are never silently adopted or overwritten.
    if (root / 'frontend').exists() and any((root / 'frontend').iterdir()): return
    package = {'name': 'okestre-frontend', 'version': '0.1.0', 'private': True, 'type': 'module',
        'scripts': {'dev': 'next dev', 'build': 'next build', 'start': 'next start', 'typecheck': 'tsc --noEmit'},
        'dependencies': {'next': '^16', 'react': '^19', 'react-dom': '^19'},
        'devDependencies': {'typescript': '^5', '@types/node': '^20', '@types/react': '^19', '@types/react-dom': '^19'}}
    sync_source(root, {
        'package.json': json.dumps(package, indent=2),
        'app/layout.tsx': "import './globals.css';\nexport default function RootLayout({children}: {children: React.ReactNode}) { return <html lang=\"pt-BR\"><body>{children}</body></html>; }\n",
        'app/page.tsx': 'export default function Home() { return <main aria-label="Página inicial" />; }\n',
        'app/globals.css': '* { box-sizing: border-box; }\nhtml, body { margin: 0; min-height: 100%; }\n',
        'next.config.mjs': 'export default { reactStrictMode: true };\n',
        'next-env.d.ts': '/// <reference types="next" />\n/// <reference types="next/image-types/global" />\n',
        'tsconfig.json': json.dumps({'compilerOptions': {'target': 'ES2017', 'lib': ['dom','dom.iterable','esnext'], 'strict': True, 'skipLibCheck': True, 'noEmit': True, 'esModuleInterop': True, 'module': 'esnext', 'moduleResolution': 'bundler', 'resolveJsonModule': True, 'isolatedModules': True, 'jsx': 'react-jsx', 'plugins': [{'name':'next'}], 'paths': {'@/*':['./*']}}, 'include':['next-env.d.ts','**/*.ts','**/*.tsx','.next/types/**/*.ts'], 'exclude':['node_modules']}, indent=2),
        '.env.example': 'NEXT_PUBLIC_API_BASE_URL=http://localhost:8080\n',
        'README.md': '# ' + name + '\n\nFront-end Next.js integrado ao Builder do Okestre.\n\n`npm install` e `npm run dev` iniciam o projeto. `npm run build` gera a versão de produção.\n\nA versão principal do Builder atualiza automaticamente estes arquivos. Mudanças externas são preservadas e sinalizadas como conflitos.\n',
    })
    for folder in ['components','lib/services','lib/hooks','types','public']:
        (root / 'frontend' / folder).mkdir(parents=True, exist_ok=True)
