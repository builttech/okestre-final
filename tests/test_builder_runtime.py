from pathlib import Path

import httpx

from okestre_desktop.builder import BuilderManager


def test_builder_auth_scope_revision_and_restart(tmp_path):
    manager = BuilderManager(tmp_path, 'http://127.0.0.1:45678')
    project_root = tmp_path / 'actual-project'
    project_root.mkdir()
    original = project_root / 'screen.tsx'
    original.write_text('export const endpoint = "/existing-api";', encoding='utf-8')
    first = manager.start(1, 'Actual project', project_root)
    assert manager.items[1]['project_root'] == str(project_root.resolve())
    assert '--project-root' in manager.items[1]['process'].args
    assert str(project_root.resolve()) in manager.items[1]['process'].args
    try:
        with httpx.Client(follow_redirects=True) as client:
            assert client.get(first['origin'] + '/api/local/projects').status_code == 401
            assert client.get(first['origin'] + '/api/agent/engines').status_code == 401
            assert client.get(first['url']).status_code == 200
            assert client.get(first['origin'] + '/api/agent/engines').status_code == 200
            assert client.get(first['origin'] + '/api/agent/engines', headers={'Origin':'https://external.example'}).status_code == 403
            assert client.get(first['origin'] + '/api/github/status').status_code == 501
            base = first['origin'] + '/api/local/projects'
            assert client.post(base + '/proof', headers={'Origin':'https://external.example'}, json={}).status_code == 403
            bound = client.get(base).json()['projects'][0]['id']
            assert client.post(base + '/another', json={'metadata':{'name':'Another'}}).status_code == 403
            project = {'files':{'app/page.tsx':'export default function Page(){return <h1>Saved</h1>}'}}
            saved = client.post(base + '/' + bound, json={'project':project,'expectedRevision':0})
            assert saved.status_code == 200
            assert client.post(base + '/' + bound, json={'project':project,'expectedRevision':0}).status_code == 409
            assert client.get(base + '/' + bound).json()['project'] == project
            assert client.get(first['origin'] + '/dashboard').url.path == '/builder/' + bound
            assert client.delete(base + '/' + bound).status_code == 403
            other = manager.start(2)
            client.get(other['url'])
            assert len(client.get(other['origin'] + '/api/local/projects').json()['projects']) == 1
            assert client.get(other['origin'] + '/api/local/projects/okestre').json()['project'] is None
        manager.close()
        restarted = manager.start(1, 'Actual project', project_root)
        with httpx.Client(follow_redirects=True) as client:
            client.get(restarted['url'])
            assert client.get(restarted['origin'] + '/api/local/projects/' + bound).json()['project'] == project
        assert (tmp_path / 'builder/projects/1/backups/canvaly-latest.sqlite').is_file()
        assert original.read_text(encoding='utf-8') == 'export const endpoint = "/existing-api";'
    finally:
        manager.close()


def test_legacy_binding_preserves_all_documents(tmp_path):
    import subprocess
    import json
    module = (Path(__file__).resolve().parents[1]/'outputs/builder-visual/local-store.mjs').as_uri()
    binding = (Path(__file__).resolve().parents[1]/'builder/project-binding.mjs').as_uri()
    script = f"""
    import {{createLocalStore}} from {json.dumps(module)};
    import {{bindProject}} from {json.dumps(binding)};
    let clock=1;
    const store=createLocalStore({{directory:process.argv[1],now:()=>clock++}});
    store.create('old',{{name:'Old'}});store.save('old',{{files:{{'page.tsx':'old-content'}}}},0);
    store.create('recent',{{name:'Recent'}});store.save('recent',{{files:{{'page.tsx':'recent-content'}}}},0);
    store.create('empty',{{name:'Empty'}});
    const selected=await bindProject(store,process.argv[1],'Okestre project');
    if(selected!=='recent'||store.list().length!==3)throw Error('Selection or preservation failed');
    if(store.get('old').project.files['page.tsx']!=='old-content')throw Error('Legacy data changed');
    store.updateMeta('old',{{name:'Updated old'}});
    if(await bindProject(store,process.argv[1],'Renamed Okestre')!=='recent')throw Error('Binding changed');
    if(store.get('recent').name!=='Renamed Okestre')throw Error('Project identity drifted');
    await store.close();
    """
    subprocess.run(['node','--input-type=module','-e',script,str(tmp_path)],check=True,capture_output=True)
