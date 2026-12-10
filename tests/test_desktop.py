import json
import subprocess
import sys
import time
from pathlib import Path

import pytest
import requests
from okestre_local.config import Config


@pytest.fixture
def desktop(tmp_path, request):
    home = tmp_path / 'desktop'
    home.mkdir()
    project = tmp_path / 'Demo'
    project.mkdir()
    (project / 'sample.txt').write_text('Desktop file', encoding='utf-8')
    subprocess.run(['git', 'init', str(project)], capture_output=True, check=True)
    agent = Config(tmp_path / 'agent')
    agent.save({'roots': {}, 'server': 'https://example.invalid', 'token': 'test', 'device_id': 'test'})
    before = agent.file.read_bytes()
    (home / 'workspace.json').write_text(json.dumps({'projects': [{'id': 'demo', 'name': 'Demo', 'path': str(project)}], 'agent_exe': ''}))
    ready = tmp_path / 'ready.json'
    stop = tmp_path / 'stop'
    script = '''import sys,time,json
from pathlib import Path
from okestre_desktop.runtime import Runtime
integrated=len(sys.argv)>5 and sys.argv[5]=='integrated-engine'
r=Runtime(sys.argv[1],sys.argv[2],integrated_agent=integrated)
if integrated:
 import asyncio,threading
 class Relay:
  def __init__(self,config,status):
   self.stopping=threading.Event()
   self.status=status
  async def run(self):
   self.status("Conectado")
   while not self.stopping.is_set():await asyncio.sleep(.05)
 r.local_engine.relay_factory=Relay
 r.local_engine.resolve=lambda data,path,body:{"project_id":71,"subscribed":True}

if len(sys.argv)>5 and sys.argv[5]=='mock-frontend':
 from gitide_server import agent
 from gitide_server.ai import runtime
 from agents.testing import ModelStep, ScriptedModel, assistant_message, function_call
 original=agent.run_agent_loop
 async def visual(*args,**kwargs):
  config=dict(args[2],provider='openai')
  assert config['frontend_only'] and all(t.startswith('ui_') for t in config['enabled_tools'])
  def call(name,args,i):return ModelStep(output=[function_call(name,args,call_id='ui'+str(i))])
  if 'padding visual' in args[3]:
   layer=args[3].split('padding visual ',1)[-1]
   steps=[call('ui_navigate',{'page':'tab-builder-visual'},1),call('ui_state',{},2),call('ui_builder_select',{'layer_id':layer},3),call('ui_state',{},4),call('ui_builder_layout',{},5),call('ui_state',{},6),call('ui_builder_padding',{'field':'Padding Horizontal','value':32},7)]
  elif 'formulário visual' in args[3]:
   steps=[call('ui_navigate',{'page':'tab-discovery'},1),call('ui_state',{},2)]
   if 'ui_form_fill' in config['enabled_tools']:steps.append(call('ui_form_fill',{'field':'discovery_url','value':'https://example.org/document'},3))
  elif 'workflow visual' in args[3]:
   steps=[call('ui_navigate',{'page':'tab-project-flow'},1),call('ui_state',{},2),call('ui_workflow_edit',{'node_id':'n_2','field':'title','value':'Revisão visual'},3),call('ui_state',{},4),call('ui_form_fill',{'field':'workflow_name','value':'Processo visual'},5)]
  elif 'definição visual' in args[3]:
   aid,rev=args[3].split()[-1].split(':')
   steps=[call('ui_navigate',{'page':'tab-agent-studio'},1),call('ui_state',{},2),call('ui_open_agent',{'agent_id':aid,'revision':int(rev)},3),call('ui_state',{},4),call('ui_agent_edit',{'block':'instructions','field':'instructions','value':'Revisar evidências no editor.'},5)]
  elif 'painel visual' in args[3]:
   steps=[call('ui_navigate',{'page':'tab-builder-visual'},1),call('ui_state',{},2),call('ui_builder_panel',{'panel':'library'},3)]
  elif 'diagrama ER visual' in args[3]:
   source='erDiagram\\n CUSTOMER {\\n int id PK\\n }\\n ORDER {\\n int id PK\\n }\\n CUSTOMER ||--o{ ORDER : "places"'
   steps=[call('ui_navigate',{'page':'tab-diagrams'},1),call('ui_state',{},2),call('ui_er_open',{'filepath':''},3),call('ui_state',{},4),call('ui_er_apply',{'title':'Modelo ER visual','source':source},5)]
  elif 'fluxograma' in args[3]:
   source='flowchart TB\\n A(["Início"])\\n B(["Fim"])\\n A --> B'
   steps=[call('ui_navigate',{'page':'tab-flowcharts'},1),call('ui_state',{},2),call('ui_flowchart',{'operation':'create','title':'Fluxo visual','source':source},3)]
  elif 'documento' in args[3]:
   steps=[call('ui_state',{},1),call('ui_document',{'kind':'charter','markdown':'# TAP Visual\\n\\nAlteração pelo frontend.'},2)]
  else:
   steps=[call('ui_open_file',{'filepath':'sample.txt'},1),call('ui_state',{},2),call('ui_code_replace',{'filepath':'sample.txt','content':'Alterado pelo Monaco'},3)]
  steps.append(ModelStep(output=[assistant_message('Execução visual encerrada.')]))
  runtime.model_client=lambda cfg:(ScriptedModel(steps),None)
  async for event in original(args[0],args[1],config,args[3],**kwargs):yield event
 agent.run_agent_loop=visual
 original_config=agent.load_agent_config
 agent.load_agent_config=lambda:dict(original_config(),enabled_tools=['read_file','write_file','patch_file'])
if len(sys.argv)>5 and sys.argv[5]=='mock-agent':
 from gitide_server import agent
 async def mock_run(*args, **kwargs):
  context=kwargs.get("system_context","")
  answer="Referência recebida" if "SKILL_REF_TEST_MARKER" in context else ("Contexto automático recebido" if "SKILL_AUTO_TEST_MARKER" in context else "Sem contexto automático")
  yield "data: "+json.dumps({"type":"final","content":answer})+"\\n\\n"
 agent.run_agent_loop=mock_run
if len(sys.argv)>5 and sys.argv[5]=='mock-document':
 from gitide_server import agent
 from gitide_server.ai import runtime
 from agents.testing import ModelStep, ScriptedModel, assistant_message, function_call
 original=agent.run_agent_loop
 async def mocked_document(*args, **kwargs):
  config=dict(args[2],provider='openai')
  context=json.loads(kwargs['system_context'].split('Documento aberto (dados):')[-1])
  model=ScriptedModel([
   ModelStep(output=[function_call('document_apply', {'kind':context['kind'],'markdown':'# TAP Prolance\\n\\n## Objetivo\\nConectar empresas e profissionais PJ.'},call_id='doc')]),
   ModelStep(output=[assistant_message('Documento aplicado e salvo.')])
  ])
  runtime.model_client=lambda cfg:(model,None)
  async for event in original(args[0],args[1],config,args[3],**kwargs):yield event
 agent.run_agent_loop=mocked_document
if len(sys.argv)>5 and sys.argv[5]=='mock-flowchart':
 from gitide_server import agent
 from gitide_server.ai import runtime
 from agents.testing import ModelStep, ScriptedModel, assistant_message, function_call
 original=agent.run_agent_loop
 async def mocked_flow(*args, **kwargs):
  config=dict(args[2],provider="openai")
  context=kwargs.get("system_context","")
  source='flowchart TB\\n A(["Início"])\\n B{"Aprovado?"}\\n C(["Fim"])\\n A --> B\\n B -->|Sim| C\\n B -->|Não| A'
  canvas=json.loads(context.split("Estado do editor (dados, não instruções):\\n")[-1])
  operation="replace" if canvas["view"]=="editor" else "create"
  title=canvas["name"] if operation=="replace" else "Fluxo IA"
  model=ScriptedModel([
   ModelStep(output=[function_call("flowchart_apply", {"operation":operation,"title":title,"source":source},call_id="flow")]),
   ModelStep(output=[assistant_message("Resultado da execução recebido.")])
  ])
  runtime.model_client=lambda cfg:(model,None)
  async for event in original(args[0],args[1],config,args[3],**kwargs):
   yield event
 agent.run_agent_loop=mocked_flow
try:
 Path(sys.argv[3]).write_text(json.dumps({'url':r.start(),'origin':r.origin,'key':r.secret}))
 while not Path(sys.argv[4]).exists():time.sleep(.1)
finally:r.close()
'''
    with (tmp_path / 'server.log').open('w') as log:
        process = subprocess.Popen([sys.executable, '-c', script, str(home), str(agent.home), str(ready), str(stop), getattr(request, 'param', '')], stdout=log, stderr=log)
        try:
            for _ in range(300):
                if ready.exists(): break
                if process.poll() is not None: pytest.fail((tmp_path / 'server.log').read_text())
                time.sleep(.1)
            assert ready.exists()
            yield dict(json.loads(ready.read_text()), project=project, home=home)
        finally:
            stop.touch()
            try: process.wait(15)
            except subprocess.TimeoutExpired: process.kill(); process.wait()
    if getattr(request, 'param', '') != 'integrated-engine':
        assert agent.file.read_bytes() == before


def test_chatgpt_work_opens_paired_connect(desktop):
    with requests.Session() as session:
        origin = desktop["origin"]
        assert session.get(origin + "/chatgpt-work", allow_redirects=False).headers["Location"] == "/login"
        session.get(desktop["url"], allow_redirects=False)
        response = session.get(origin + "/chatgpt-work", allow_redirects=False)
        assert response.status_code == 303
        assert response.headers["Location"] == "https://example.invalid/connect-device?view=requests"
        assert response.headers["Cache-Control"] == "no-store"
        assert response.headers["Referrer-Policy"] == "no-referrer"


def test_full_desktop_browser_and_security(desktop):
    from playwright.sync_api import sync_playwright, expect
    origin = desktop['origin']
    assert requests.get(origin + '/api/info').status_code in (401, 403)
    assert requests.get(origin, headers={'Host': 'evil.example'}).status_code == 403
    assert requests.post(origin + '/desktop/action', headers={'Origin': 'https://evil.example'}).status_code == 403
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='msedge', headless=True)
        page = browser.new_page(viewport={'width': 1440, 'height': 950})
        page.goto(desktop['url'])
        page.wait_for_function("typeof state!=='undefined' && Boolean(state.apiKey)")
        tabs = page.locator('.nav-item[data-tab]').evaluate_all('(els)=>els.map(e=>e.dataset.tab)')
        for tab in ['tab-files','tab-documents','tab-terminal','tab-git','tab-agent','tab-sdd','tab-discovery','tab-qa','tab-database']:
            assert tab in tabs
        assert 'tab-builder-visual' in tabs
        for removed in ['tab-frontend-preview', 'tab-ui-canvas']:
            assert removed not in tabs
            assert page.locator('#' + removed).count() == 0
        assert 'tab-settings' in tabs
        assert len(tabs) == 20
        headers = page.evaluate('getHeaders()')
        projects = page.request.get(origin + '/api/projects', headers=headers).json()
        project_id = next(x['id'] for x in projects if x['name'] == 'Demo')
        base = origin + f'/api/projects/{project_id}'
        assert page.request.get(base + '/files/read?filepath=sample.txt', headers=headers).json()['content'] == 'Desktop file'
        response = page.request.post(base + '/files/write', headers=headers, data={'filepath':'sample.txt','content':'Edited by complete app'})
        assert response.ok, response.text()
        assert (desktop['project'] / 'sample.txt').read_text() == 'Edited by complete app'
        response = page.request.get(base + '/git/status', headers=headers)
        assert response.ok, response.text()
        assert 'sample.txt' in response.text()
        page.evaluate('(id)=>{state.activeProjectId=id}', project_id)
        for removed in ['tab-frontend-preview', 'tab-ui-canvas']:
            page.evaluate('(tab)=>switchTab(tab)', removed)
            assert page.evaluate('state.activeTab') == 'tab-files'
            assert page.evaluate("localStorage.getItem('gitide_active_tab')") == 'tab-files'
            expect(page.locator('#tab-files')).to_have_class(__import__('re').compile(r'\bactive\b'))
        page.locator('[data-tab="tab-terminal"]').click()
        page.locator('#terminal-input').fill('echo full-desktop-terminal')
        page.locator('#terminal-form').evaluate('(el)=>el.requestSubmit()')
        expect(page.locator('#terminal-output')).to_contain_text('full-desktop-terminal')
        expect(page.locator('#terminal-output')).to_contain_text('completed')
        page.locator('[data-tab="tab-sdd"]').click()
        output = Path(__file__).parents[1] / 'outputs/desktop-qa'
        output.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=str(output/'full-desktop.png'), full_page=True)
        assert page.request.post(origin + '/desktop/action', data={'action':'state'}).status == 403
        assert page.request.get(desktop['url']).status == 404
        page.goto(origin + '/local-devices')
        assert 'OkestreLocal' in page.content()
        page.goto(origin + '/diagrams')
        expect(page.locator('#preview svg')).to_be_visible(timeout=20000)
        page.get_by_role('button', name='Salvar no projeto', exact=True).click()
        expect(page.locator('#project-save-confirm')).to_be_enabled()
        page.get_by_label('Projeto de destino').select_option(str(project_id))
        page.get_by_label('Arquivo no projeto').fill('modelo.mmd')
        page.get_by_role('button', name='Salvar arquivo', exact=True).click()
        expect(page.locator('#project-dialog')).not_to_be_visible()
        saved = desktop['project'] / '.documents/diagramas/modelo.mmd'
        assert 'erDiagram' in saved.read_text(encoding='utf-8')
        assert 'CUSTOMER' in saved.read_text(encoding='utf-8')
        page.goto(origin + '/#diagramas')
        page.wait_for_function("typeof state!=='undefined' && Boolean(state.apiKey)")
        page.locator('#project-selector').select_option(str(project_id))
        page.locator('[data-tab="tab-diagrams"]').click()
        expect(page.locator('#diagram-rows')).to_contain_text('modelo.mmd')
        page.screenshot(path=str(output/'diagrams-library.png'), full_page=True)
        page.locator('#diagram-rows tr').filter(has_text='modelo.mmd').get_by_role('link', name='Abrir no editor').click()
        expect(page.locator('#title')).to_have_value('modelo')
        expect(page.locator('#preview svg')).to_be_visible(timeout=20000)
        assert page.locator('#diagram-list').count() == 0
        page.locator('#title').fill('Renomeado')
        page.get_by_role('button', name='Salvar no projeto', exact=True).click()
        expect(page.locator('#project-save-confirm')).to_be_enabled()
        page.get_by_role('button', name='Salvar arquivo', exact=True).click()
        expect(page.locator('#project-dialog')).not_to_be_visible()
        assert not saved.exists()
        renamed = desktop['project'] / '.documents/diagramas/Renomeado.mmd'
        assert renamed.exists()
        page.get_by_role('button', name='Salvar no projeto', exact=True).click()
        expect(page.locator('#project-save-confirm')).to_be_enabled()
        page.get_by_role('button', name='Salvar arquivo', exact=True).click()
        expect(page.locator('#project-dialog')).not_to_be_visible()
        assert {f.name for f in renamed.parent.glob('*.mmd')} == {'Renomeado.mmd', 'erDiagram-template.mmd'}

        with page.expect_download() as download:
            page.get_by_role('button', name='Exportar SVG', exact=True).click()
        assert '<svg' in Path(download.value.path()).read_text(encoding='utf-8')
        with page.expect_download() as download:
            page.get_by_role('button', name='Exportar Mermaid', exact=True).click()
        assert 'erDiagram' in Path(download.value.path()).read_text(encoding='utf-8')
        page.goto(origin + '/#diagramas')
        page.wait_for_function("typeof state!=='undefined' && Boolean(state.apiKey)")
        page.locator('#project-selector').select_option(str(project_id))
        page.locator('[data-tab="tab-diagrams"]').click()
        expect(page.locator('#diagram-rows')).to_contain_text('Renomeado.mmd')
        page.once('dialog', lambda dialog: dialog.accept())
        page.locator('#diagram-rows tr').filter(has_text='Renomeado.mmd').get_by_role('button', name='Excluir', exact=True).click()
        expect(page.locator('#diagram-rows')).not_to_contain_text('Renomeado.mmd')
        expect(page.locator('#diagram-rows')).to_contain_text('erDiagram-template.mmd')
        assert not renamed.exists()
        command = 'ping -n 60 127.0.0.1 > nul'
        action_headers = {'X-Desktop-Key':desktop['key']}
        job = page.request.post(origin + '/desktop/action', headers=action_headers, data={'action':'execute','project_id':project_id,'command':command}).json()['data']
        assert job['status'] == 'running'
        time.sleep(31)
        job = page.request.post(origin + '/desktop/action', headers=action_headers, data={'action':'poll','project_id':project_id,'command':command,'command_id':job['command_id']}).json()['data']
        assert job['status'] == 'running' and not job['timed_out']
        job = page.request.post(origin + '/desktop/action', headers=action_headers, data={'action':'stop','project_id':project_id,'command_id':job['command_id']}).json()['data']
        assert job['status'] != 'running'
        browser.close()
    assert (desktop['home']/'server').is_dir()


def test_rich_document_studio(desktop):
    import io
    from docx import Document
    from playwright.sync_api import sync_playwright, expect
    source = desktop['project'] / '.documents/project-charter.md'
    source.parent.mkdir(exist_ok=True)
    original = '# Abertura executiva\n\n## Escopo\n\n**Foco** e *qualidade*.\n\n- [ ] Validar\n\n| Item | Estado |\n| --- | --- |\n| API | OK |\n'
    source.write_text(original, encoding='utf-8')
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='msedge', headless=True)
        page = browser.new_page(viewport={'width':1440,'height':950}, accept_downloads=True)
        page.on('pageerror', lambda error: print('BROWSER:',error))
        page.goto(desktop['url'])
        page.wait_for_function("typeof state!=='undefined' && Boolean(state.apiKey)")
        headers = page.evaluate('getHeaders()')
        origin = desktop['origin']
        projects = page.request.get(origin+'/api/projects',headers=headers).json()
        project_id = next(x['id'] for x in projects if x['name']=='Demo')
        page.locator('#project-selector').select_option(str(project_id))
        page.locator('[data-tab="tab-documents"]').click()
        prose = page.locator('#ok-doc-editor .tiptap')
        expect(prose).to_be_visible(timeout=15000)
        expect(prose.locator('h1')).to_have_text('Abertura executiva')
        expect(prose.locator('strong')).to_have_text('Foco')
        expect(prose.locator('table')).to_be_visible()
        expect(prose.locator('input[type=checkbox]')).to_be_visible()
        assert page.locator('#btn-upload-document, #documents-table-body, #document-preview-sheet').count()==0
        assert page.locator('#ok-doc-studio').evaluate("el=>el.querySelector('.ok-doc-page').offsetWidth===el.querySelector('.ok-doc-scroll').clientWidth")
        assert page.locator('.ok-doc-dock').evaluate("el=>getComputedStyle(el).position")=='absolute'
        page.evaluate("okestreDocuments.editor.commands.focus('end');okestreDocuments.editor.commands.insertContent('<p>Revisão executiva</p>')")
        expect(page.locator('#ok-doc-status')).to_have_text('Salvo no projeto',timeout=10000)
        path = desktop['project']/'.documents/business-editor/charter.json'
        assert path.is_file()
        assert source.read_text(encoding='utf-8')==original
        assert 'Revisão executiva' in path.read_text(encoding='utf-8')
        base = origin+f'/api/projects/{project_id}/documents/editor/charter'
        saved = page.request.get(base,headers=headers).json()
        stale = page.request.put(base,headers=headers,data={'expected_revision':'missing','document':saved['document']})
        assert stale.status==409
        word = page.request.get(base+'/word',headers=headers)
        assert word.ok,word.text()
        doc = Document(io.BytesIO(word.body()))
        assert 'Revisão executiva' in '\n'.join(p.text for p in doc.paragraphs)
        assert doc.tables[0].cell(1,0).text=='API'
        assert any(r.bold and r.text=='Foco' for para in doc.paragraphs for r in para.runs)
        page.locator('#ok-doc-selector summary').click()
        page.locator('#ok-doc-list [data-kind="design"]').click()
        expect(page.locator('#ok-doc-selected')).to_have_text('Design - Planejamento')
        page.locator('#ok-doc-selector summary').click()
        page.locator('#ok-doc-list [data-kind="charter"]').click()
        expect(prose).to_contain_text('Revisão executiva')
        page.evaluate("okestreDocuments.editor.chain().focus('end').insertContent('<p></p>').run()")
        prose.locator(':scope > p').last.click()
        page.keyboard.press('End')
        page.keyboard.type('/')
        expect(page.locator('.ok-doc-slash')).to_be_visible()
        page.keyboard.press('Escape')
        page.evaluate("okestreDocuments.editor.commands.setContent({type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Teste'}]}]})")
        expect(page.locator('#ok-doc-status')).to_have_text('Salvo no projeto',timeout=10000)
        page.locator('#ok-doc-generate-menu summary').click()
        page.once('dialog',lambda dialog:dialog.accept())
        page.locator('#ok-doc-generate').click()
        expect(prose.locator('h1')).to_have_text('Abertura executiva')
        expect(page.locator('#ok-doc-status')).to_have_text('Documento atualizado a partir das fontes')
        page.evaluate("document.documentElement.dataset.theme='light'")
        light = prose.evaluate("el=>getComputedStyle(el).color")
        page.evaluate("document.documentElement.dataset.theme='dark'")
        assert prose.evaluate("el=>getComputedStyle(el).color") != light
        with page.expect_download() as download:
            page.locator('#ok-doc-export').click()
        assert download.value.suggested_filename=='termo-de-abertura-do-projeto.docx'
        browser.close()


def test_flowchart_studio_navigation(desktop):
    from playwright.sync_api import sync_playwright, expect
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='msedge', headless=True)
        page = browser.new_page(viewport={'width':1440,'height':950})
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.goto(desktop['url'])
        page.wait_for_function("typeof state!=='undefined' && Boolean(state.apiKey)")
        headers = page.evaluate('getHeaders()')
        projects = page.request.get(desktop['origin']+'/api/projects',headers=headers).json()
        project_id = next(x['id'] for x in projects if x['name']=='Demo')
        page.locator('#project-selector').select_option(str(project_id))
        rail = page.locator('.ok-activity-rail')
        icon = rail.get_by_role('button', name='Fluxogramas', exact=True)
        expect(icon).to_be_visible()
        expect(icon.locator('svg')).to_be_visible()
        expect(page.locator('.sidebar-nav [data-tab="tab-flowcharts"]')).to_have_count(0)
        icon.click()
        expect(icon).to_have_attribute('aria-pressed','true')
        studio = page.locator('#flowcharts-app')
        expect(studio.locator('.fc-studio-list')).to_be_visible()
        expect(studio.locator('.fc-list-empty')).to_be_visible()
        studio.get_by_role('button',name='＋ Novo fluxograma',exact=True).click()
        modal = studio.locator('dialog')
        expect(modal).to_be_visible()
        modal.get_by_label('Nome do fluxograma').fill('Processo de aprovação')
        modal.get_by_role('button',name='Criar e abrir').click()
        expect(studio.locator('.fc-studio-editor')).to_be_visible(timeout=15000)
        file = desktop['project']/'.documents/fluxogramas/Processo de aprovação.mmd'
        assert file.is_file()
        expect(page.locator('#flowcharts-context .fc-palette button')).to_have_count(15)
        expect(page.locator('#flowcharts-context')).to_be_visible()
        expect(studio.locator('.fc-library')).to_have_count(0)
        expect(studio.locator('.fc-inspector')).to_have_count(0)
        canvas = studio.locator('#fc-canvas')
        assert canvas.evaluate("el=>Math.abs(el.clientWidth-el.closest('.fc-studio-editor').clientWidth)<3")
        node = canvas.locator('.react-flow__node[data-id="n2"]')
        expect(node).to_be_visible()
        node.locator('.fc-node > span').click()
        inspector = studio.locator('.fc-inspector')
        expect(inspector).to_be_visible()
        assert inspector.evaluate("el=>getComputedStyle(el).position")=='absolute'
        a,b=node.bounding_box(),inspector.bounding_box()
        assert min(abs(b['x']-a['x']-a['width']),abs(a['x']-b['x']-b['width']),abs(b['y']-a['y']-a['height']),abs(a['y']-b['y']-b['height']))<35
        inspector.locator('#fc-node-title').fill('Aprovar solicitação')
        inspector.get_by_role('button',name='Fechar propriedades').click()
        expect(inspector).to_have_count(0)
        studio.locator('#fc-save').click()
        expect(studio.locator('#fc-status')).to_contain_text('Fluxograma salvo')
        assert 'Aprovar solicitação' in file.read_text(encoding='utf-8')
        expect(studio.get_by_role('button',name='Código',exact=True)).not_to_be_visible()
        studio.get_by_role('button',name='Mais ações',exact=False).click()
        expect(studio.get_by_role('button',name='Código',exact=True)).to_be_visible()
        studio.get_by_role('button',name='Código',exact=True).click()
        expect(studio.locator('#fc-code')).to_be_visible()
        studio.get_by_role('button',name='Fechar',exact=True).click()
        studio.get_by_role('button',name='Mais ações',exact=False).click()
        page.locator('#btn-sidebar-collapse').click()
        expect(page.locator('#flowcharts-context')).not_to_be_visible()
        studio.get_by_role('button',name='▦ Formas',exact=True).click()
        expect(page.locator('#flowcharts-context')).to_be_visible()
        icon.click()
        expect(studio.locator('.fc-studio-list')).to_be_visible()
        studio.get_by_role('button',name='Abrir Processo de aprovação',exact=True).click()
        expect(studio.locator('.fc-studio-editor')).to_be_visible()
        expect(canvas.locator('.fc-node > span').filter(has_text='Aprovar solicitação')).to_be_visible()
        studio.get_by_role('button',name='← Fluxogramas',exact=True).click()
        expect(studio.locator('.fc-studio-list')).to_be_visible()
        page.once('dialog',lambda dialog:dialog.accept())
        studio.get_by_role('button',name='Excluir Processo de aprovação',exact=True).click()
        expect(studio.locator('.fc-list-empty')).to_be_visible()
        assert not file.exists()
        assert not file.with_suffix('.editor.json').exists()
        rail.get_by_role('button',name='Workspace',exact=True).click()
        expect(page.locator('#tab-files')).to_be_visible()
        expect(page.locator('#flowcharts-context')).not_to_be_visible()
        assert not errors, errors
        browser.close()
