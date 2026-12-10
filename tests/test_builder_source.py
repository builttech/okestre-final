import base64
import json
import pytest
from gitide_server.builder_source import initialize_frontend, sync_source


def test_new_project_and_source_lifecycle(tmp_path):
    initialize_frontend(tmp_path, 'Meu projeto')
    assert json.loads((tmp_path/'frontend/package.json').read_text())['scripts']['build']=='next build'
    files={'app/page.tsx':'export default function Page(){return <h1>Builder</h1>}', 'package.json':'{}'}
    sync_source(tmp_path, files, {'public/proof.png':base64.b64encode(b'image').decode()})
    assert (tmp_path/'frontend/public/proof.png').read_bytes()==b'image'
    assert not (tmp_path/'frontend/app/globals.css').exists()
    assert list((tmp_path/'.okestre/builder-backups').rglob('layout.tsx'))
    sync_source(tmp_path, files)
    assert not (tmp_path/'frontend/public/proof.png').exists()


def test_external_edits_block_entire_sync(tmp_path):
    sync_source(tmp_path, {'app/page.tsx':'original','styles.css':'original'})
    (tmp_path/'frontend/app/page.tsx').write_text('manual')
    with pytest.raises(ValueError, match='Nenhum arquivo'):
        sync_source(tmp_path, {'app/page.tsx':'builder','styles.css':'changed'})
    assert (tmp_path/'frontend/app/page.tsx').read_text()=='manual'
    assert (tmp_path/'frontend/styles.css').read_text()=='original'


def test_route_reports_pending_sync_without_blocking_editor(tmp_path):
    import ast
    from pathlib import Path
    from types import SimpleNamespace
    from fastapi import HTTPException
    # Execute the actual route without starting the application's services.
    tree = ast.parse(Path('gitide_server/main.py').read_text('utf-8'))
    route = next(n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name == 'sync_builder_source')
    route.decorator_list = []
    route.args.defaults = []
    for arg in route.args.args:
        arg.annotation = None
    scope = {'HTTPException': HTTPException}
    exec(compile(ast.Module(body=[route], type_ignores=[]), '<route>', 'exec'), scope)
    sync_source(tmp_path, {'app/page.tsx': 'original'})
    page = tmp_path/'frontend/app/page.tsx'
    page.write_text('external')
    payload = SimpleNamespace(files={'app/page.tsx': 'builder'}, assets={}, directories=[])
    call = lambda: scope['sync_builder_source'](payload, SimpleNamespace(path=tmp_path), None)
    result = call()
    assert result['ok'] is True and result['synced'] is False
    assert result['code'] == 'external_source_conflict'
    assert result['conflicts'] == ['app/page.tsx']
    assert page.read_text() == 'external'
    assert call() == result  # Retries never adopt or overwrite the external file.
    page.write_text('original')
    assert call()['ok'] is True
    assert page.read_text() == 'builder'
    payload.files = {'../escape': 'bad'}
    with pytest.raises(HTTPException) as error:
        call()
    assert error.value.status_code == 409


@pytest.mark.parametrize('path',['../escape','/absolute','C:/file','app/../../escape','app\\file','.env','.git/config','node_modules/a'])
def test_reject_paths(tmp_path,path):
    with pytest.raises(ValueError):sync_source(tmp_path,{path:'bad'})
    assert not (tmp_path/'frontend').exists()


def test_preserve_existing_frontend(tmp_path):
    (tmp_path/'frontend').mkdir()
    (tmp_path/'frontend/custom.txt').write_text('keep')
    initialize_frontend(tmp_path,'Existing')
    assert not (tmp_path/'frontend/package.json').exists()
    with pytest.raises(ValueError):sync_source(tmp_path,{'custom.txt':'replace'})


def test_nested_page_move_rename_and_delete(tmp_path):
    home = {'app/page.tsx': 'home'}
    sync_source(tmp_path, {**home, 'app/page-3/page.tsx': 'server',
                           'app/page-3/page.client.tsx': 'client'})
    moved = {**home, 'app/portal/cadastro/perfil/page.tsx': 'server',
             'app/portal/cadastro/perfil/page.client.tsx': 'client'}
    sync_source(tmp_path, moved)
    assert not (tmp_path/'frontend/app/page-3').exists()
    assert (tmp_path/'frontend/app/portal/cadastro/perfil/page.client.tsx').read_text() == 'client'
    sync_source(tmp_path, home)
    assert not (tmp_path/'frontend/app/portal').exists()
    assert (tmp_path/'frontend/app/page.tsx').read_text() == 'home'
    assert list((tmp_path/'.okestre/builder-backups').rglob('page.client.tsx'))


def test_empty_folders_lifecycle_and_preserve_user_files(tmp_path):
    files = {'app/page.tsx': 'home'}
    sync_source(tmp_path, files, directories=['app/portal/cadastro'])
    assert (tmp_path/'frontend/app/portal/cadastro').is_dir()
    sync_source(tmp_path, files, directories=['app/conta/cadastro'])
    assert not (tmp_path/'frontend/app/portal').exists()
    (tmp_path/'frontend/app/conta/cadastro/manual.txt').write_text('keep')
    sync_source(tmp_path, files)
    assert (tmp_path/'frontend/app/conta/cadastro/manual.txt').read_text() == 'keep'


def test_old_manifest_directory_cleanup(tmp_path):
    sync_source(tmp_path, {'app/old/page.tsx': 'page'})
    manifest = tmp_path/'.okestre/builder-source.json'
    saved = json.loads(manifest.read_text())
    saved.pop('directories')
    saved['version'] = 1
    manifest.write_text(json.dumps(saved))
    sync_source(tmp_path, {'app/new/page.tsx': 'page'})
    assert not (tmp_path/'frontend/app/old').exists()


@pytest.mark.parametrize('directory', ['app/../../escape', 'app/.git', 'app/.env', 'outside', 'app/a\\b'])
def test_invalid_directory_does_not_change_files(tmp_path, directory):
    sync_source(tmp_path, {'app/page.tsx': 'home'})
    with pytest.raises(ValueError):
        sync_source(tmp_path, {'app/page.tsx': 'changed'}, directories=[directory])
    assert (tmp_path/'frontend/app/page.tsx').read_text() == 'home'


def test_edited_page_blocks_rename_and_delete(tmp_path):
    sync_source(tmp_path, {'app/old/page.tsx': 'page'})
    (tmp_path/'frontend/app/old/page.tsx').write_text('manual')
    with pytest.raises(ValueError):
        sync_source(tmp_path, {'app/new/page.tsx': 'page'})
    assert not (tmp_path/'frontend/app/new').exists()
    assert (tmp_path/'frontend/app/old/page.tsx').read_text() == 'manual'
