"""Pinned Builder inputs and verifiable release provenance (stdlib only)."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import shutil
import zipfile

ROOT = Path(__file__).resolve().parents[1]
PIN = ROOT / 'builder' / 'upstream'
ENTRIES = ('src', 'public', 'scripts', 'index.html', 'package.json', 'package-lock.json',
           'tsconfig.json', 'vite.config.ts', 'vite.sandbox.config.ts',
           'vite.preview.config.ts', 'LICENSE', 'NOTICE', 'LUCIDE_LICENSE.txt', 'README.md')
REMOVED_FEATURES = ('code/features/structured-variables.ts', 'canvas/structured-instance-sizing.ts',
            'editor/controls/StructuredVariableConfig.tsx', 'editor/controls/StructuredVariableEditor.tsx')


def digest(data):
    return hashlib.sha256(data).hexdigest()


def inventory(root):
    return {p.relative_to(root).as_posix(): digest(p.read_bytes())
            for p in sorted(root.rglob('*')) if p.is_file() and p.name != 'release-manifest.json'}


def write_json(path, value):
    path.write_text(json.dumps(value, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')


def capture(source):
    """Explicit maintenance operation; ordinary builds never update the pin."""
    if (PIN / 'source.zip').exists():
        raise ValueError('Baseline already frozen; review a version change before replacing it.')
    files = {}
    for entry in ENTRIES:
        p = source / entry
        if not p.exists():
            raise ValueError('Missing upstream input: ' + entry)
        for f in sorted(p.rglob('*')) if p.is_dir() else [p]:
            if f.is_symlink():
                raise ValueError('Symlink in upstream source: ' + str(f))
            if f.is_file():
                files[f.relative_to(source).as_posix()] = f.read_bytes()
    PIN.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(PIN / 'source.zip', 'w', zipfile.ZIP_DEFLATED) as z:
        for name, data in sorted(files.items()):
            info = zipfile.ZipInfo(name, (2026, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            z.writestr(info, data)
    write_json(PIN / 'manifest.json', {
        'schemaVersion': 1, 'archiveSha256': digest((PIN / 'source.zip').read_bytes()),
        'nodeVersion': subprocess.check_output(['node', '--version'], text=True).strip(),
        'npmVersion': subprocess.check_output([shutil.which('npm.cmd') or shutil.which('npm'), '--version'], text=True).strip(),
        'files': {name: digest(data) for name, data in sorted(files.items())}})


def verify_pin():
    lock = json.loads((PIN / 'manifest.json').read_text(encoding='utf-8'))
    archive = PIN / 'source.zip'
    if digest(archive.read_bytes()) != lock['archiveSha256']:
        raise ValueError('Upstream archive differs from frozen baseline')
    with zipfile.ZipFile(archive) as z:
        if len(z.namelist()) != len(set(z.namelist())):
            raise ValueError('Duplicate archive entries')
        actual = {n: digest(z.read(n)) for n in z.namelist()}
    if actual != lock['files']:
        raise ValueError('Upstream file inventory differs from frozen baseline')
    return lock


def extract(target):
    lock = verify_pin()
    node = subprocess.check_output(['node', '--version'], text=True).strip()
    if node != lock['nodeVersion']:
        raise ValueError('Use pinned Node ' + lock['nodeVersion'] + '; found ' + node)
    if target.exists() and any(target.iterdir()):
        raise ValueError('Source staging directory must be empty')
    target.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(PIN / 'source.zip') as z:
        for name in z.namelist():
            dest = target / name
            if not dest.resolve().is_relative_to(target.resolve()):
                raise ValueError('Unsafe archive path')
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(z.read(name))


def adaptation_inputs():
    paths = list((ROOT / 'builder').rglob('*')) + list((ROOT / 'scripts').glob('*builder*'))
    paths += [ROOT / 'docs/builder-production-contract.json', ROOT / 'tests/builder_stage6_catalogue.test.ts']
    return {p.relative_to(ROOT).as_posix(): digest(p.read_bytes()) for p in sorted(set(paths))
            if p.is_file() and 'upstream' not in p.relative_to(ROOT).parts}


def seal(bundle, stage, inputs):
    lock = verify_pin()
    before = json.loads(inputs.read_text(encoding='utf-8'))
    if before != adaptation_inputs():
        raise ValueError('Build inputs changed during compilation; do not publish this bundle')
    with zipfile.ZipFile(bundle / 'builder-source.zip') as z:
        names = {n.replace('\\', '/'): n for n in z.namelist() if not n.endswith('/')}
        expected = set()
        for entry in (*ENTRIES, 'assistant.html', 'builder-vite-build.mjs'):
            p = stage / entry
            expected.update(f.relative_to(stage).as_posix()
                            for f in (p.rglob('*') if p.is_dir() else [p]) if f.is_file())
        if set(names) != expected:
            raise ValueError('Source archive inventory differs from compiled staging')
        for feature in REMOVED_FEATURES:
            if 'src/' + feature in names:
                raise ValueError('Removed feature reintroduced: ' + feature)
        for normalized, name in names.items():
            if digest(z.read(name)) != digest((stage / normalized).read_bytes()):
                raise ValueError('Source archive does not match compiled staging: ' + normalized)
    for surface in ('editor', 'canvas', 'preview'):
        if not (bundle / surface / 'index.html').exists():
            raise ValueError('Missing compiled surface: ' + surface)
    for p in bundle.rglob('*.js'):
        code = p.read_text(encoding='utf-8')
        if 'data-structured-repeater' in code or 'data-structured-group' in code:
            raise ValueError('Removed structured editor found in compiled bundle')
    write_json(bundle / 'release-manifest.json', {
        'schemaVersion': 1,
        'stage': ('R01-R15' if (stage / 'src/code/project/delivery.ts').is_file()
                  else 'R01-R12' if (stage / 'src/code/project/data-preview.ts').is_file()
                  else 'R01-R09' if (stage / 'src/code/project/interactive-source.ts').is_file() else 'R01-R03'),
        'stage6Candidate': (stage / 'src/stage6.test.ts').is_file(), 'productionCertified': False,
        'upstreamSha256': lock['archiveSha256'], 'nodeVersion': lock['nodeVersion'], 'npmVersion': lock['npmVersion'],
        'adaptations': before, 'artifacts': inventory(bundle)})


def verify_release(bundle):
    report = json.loads((bundle / 'release-manifest.json').read_text(encoding='utf-8'))
    if report['artifacts'] != inventory(bundle):
        raise ValueError('Release artifacts missing, modified or unexpected')
    return report


if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('command', choices=['capture', 'extract', 'inputs', 'seal', 'verify'])
    p.add_argument('path', type=Path)
    p.add_argument('--stage', type=Path)
    p.add_argument('--inputs', type=Path)
    a = p.parse_args()
    if a.command == 'capture': capture(a.path)
    elif a.command == 'extract': extract(a.path)
    elif a.command == 'inputs': write_json(a.path, adaptation_inputs())
    elif a.command == 'seal': seal(a.path, a.stage, a.inputs)
    else: verify_release(a.path)
    print('Builder ' + a.command + ': OK')
