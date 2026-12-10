from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from test_desktop import desktop

def test_harness_full_editor(desktop):
 with sync_playwright() as pw:
  browser=pw.chromium.launch(channel='msedge',headless=True)
  page=browser.new_page(viewport={'width':1600,'height':1000})
  errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  home=Path('outputs/harness-editor-review');home.mkdir(parents=True,exist_ok=True)
  try:
   page.goto(desktop['url'])
   page.wait_for_function("typeof state !== 'undefined' && state.apiKey && window.okestreHarnessDocuments")
   project=page.evaluate("async path => (await fetch('/api/projects',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'Native AI proof',path})})).json()",str(desktop['project']))
   page.evaluate("async id=>{await loadProjects();selectProject(id);switchTab('tab-sdd');await sddEnsureProjectStructure();}",project['project']['id'])
   sample='# Documento de teste\n\n## Contexto\n\nTexto **importante** e acentuação.\n\n- Primeiro item\n- Segundo item\n\n| Campo | Valor |\n| --- | --- |\n| Status | Ativo |\n'
   paths={'sdd-specify-editor':'.documents/requirements/REQ-02-document-test.md','sdd-rf-editor':'.documents/functional-requirements/RF-02-01-document-test.md'}
   for path in paths.values():
    page.evaluate("async data=>{const r=await fetch(`/api/projects/${state.activeProjectId}/files/write`,{method:'POST',headers:{...getHeaders(),'Content-Type':'application/json'},body:JSON.stringify(data)});if(!r.ok)throw Error(await r.text())}",{'filepath':path,'content':sample})
   page.evaluate("async()=>{await sddLoadSpecs();await sddSelectSpec(sddState.specs.find(s=>s.filename==='REQ-02-document-test.md').filename)}")
   assert page.locator('#sdd-tab-tests').count()==0
   assert page.locator('[data-sdd-tab="sdd-tab-tests"]').count()==0
   assert page.locator('#tab-sdd').get_by_text('Assistente IA',exact=True).count()==0
   assert page.locator('#tab-sdd [data-sdd-aside-toggle]').count()==0
   mapping={'sdd-specify-editor':'sdd-tab-preview','sdd-rf-editor':'sdd-tab-rfs'}
   assert page.locator('[data-sdd-tab="sdd-tab-edit"],[data-sdd-tab="sdd-tab-dri"]').count()==0
   for id,tab in mapping.items():
    if id=='sdd-rf-editor':
     page.evaluate("async()=>await sddSelectSpec(sddState.specs.find(s=>s.filename==='RF-02-01-document-test.md').filename)")
    else:page.locator(f'[data-sdd-tab="{tab}"]').click()
    doc=page.locator(f'[data-document="{id}"]')
    expect(doc.locator('h1')).to_have_text('Documento de teste')
    expect(doc.locator('table')).to_be_visible()
    assert doc.bounding_box()['width']>900
    expect(doc.locator('strong')).to_have_text('importante')
    expect(page.locator('#'+id)).to_be_hidden()
    assert page.locator('#'+id).input_value()==sample
    assert doc.locator('.ok-doc-prose').get_attribute('contenteditable')=='true'
    expect(doc.get_by_role('toolbar',name='Editor Docmost',exact=True)).to_be_visible()
   page.evaluate("async()=>await sddSelectSpec(sddState.specs.find(s=>s.filename==='REQ-02-document-test.md').filename)")
   doc=page.locator('[data-document="sdd-specify-editor"]')
   expect(doc.locator('h1')).to_have_text('Documento de teste')
   page.evaluate("window.okestreHarnessDocuments.getEditor('sdd-specify-editor').commands.insertContentAt(1,'Edição persistida: ')")
   page.evaluate("window.okestreHarnessDocuments.getEditor('sdd-specify-editor').chain().focus('end').insertTabs().run()")
   page.locator('#btn-sdd-save-specify').click()
   page.wait_for_timeout(500)
   page.evaluate("async()=>await sddSelectSpec(sddState.specs.find(s=>s.filename==='REQ-02-document-test.md').filename)")
   expect(doc.locator('h1')).to_contain_text('Edição persistida:')
   page.wait_for_function("window.okestreHarnessDocuments.getEditor('sdd-specify-editor').getJSON().content.some(n=>n.type==='tabs')")
   doc.get_by_role('button',name='Markdown',exact=True).click()
   expect(page.locator('#sdd-specify-editor')).to_be_visible()
   assert 'Edição persistida:' in page.locator('#sdd-specify-editor').input_value()
   doc.get_by_role('button',name='Documento',exact=True).click()
   page.screenshot(path=str(home/'documents-dark.png'))
   page.evaluate("document.documentElement.dataset.theme='light'")
   page.wait_for_timeout(350)
   page.screenshot(path=str(home/'documents-light.png'))
   page.set_viewport_size({'width':1000,'height':800})
   assert doc.bounding_box()['width']>350
   assert doc.bounding_box()['x']+doc.bounding_box()['width']<=1000
   page.screenshot(path=str(home/'documents-narrow.png'))
   page.wait_for_function("""async()=>{const r=await fetch(`/api/projects/${state.activeProjectId}/documents/editor/specify`,{headers:getHeaders()});const d=await r.json();return d.document?.content.some(n=>n.type==='tabs')}""")
   page.evaluate("()=>{localStorage.setItem('okestre_document_'+state.activeProjectId,'specify');window.okestreDocuments.reset();switchTab('tab-documents')}")
   expect(page.locator('#ok-doc-editor .ok-doc-prose')).to_be_visible(timeout=15000)
   page.wait_for_function("window.okestreDocuments.documentKey?.endsWith(':specify') && window.okestreDocuments.editor?.isEditable")
   page.evaluate("async()=>{const e=window.okestreDocuments.editor;let at;e.state.doc.descendants((n,p)=>{if(at===undefined&&n.type.name==='heading'&&n.textContent.includes('Edição persistida'))at=p+1});e.commands.insertContentAt(at,'Cliente: ');await window.okestreDocuments.aiSnapshot()}")
   page.evaluate("()=>{switchTab('tab-sdd');window.okestreHarnessDocuments.getEditor('sdd-specify-editor').commands.insertContentAt(1,'Analista: ')}")
   page.locator('#btn-sdd-save-specify').click()
   page.wait_for_function("""async()=>{const r=await fetch(`/api/projects/${state.activeProjectId}/documents/editor/specify`,{headers:getHeaders()});return (await r.json()).sync_status==='conflict'}""")
   page.evaluate("switchTab('tab-documents')")
   expect(page.locator('#ok-doc-status')).to_contain_text('preservadas')
   expect(page.locator('#ok-doc-editor h1').filter(has_text='Cliente:').first).to_contain_text('Cliente:')
   page.wait_for_timeout(700)
   page.screenshot(path=str(home/'sync-review.png'))
   page.get_by_role('button',name='Revisar atualização do Harness',exact=True).click(timeout=3000)
   expect(page.get_by_role('dialog',name='Atualização pendente do Harness')).to_be_visible()
   expect(page.get_by_role('dialog').locator('h1').filter(has_text='Analista:').first).to_contain_text('Analista:')
   page.get_by_role('dialog').get_by_role('button',name='Fechar',exact=True).click()
   assert not errors,errors
  finally:browser.close()

def test_harness_rich_storage_is_scoped_and_preserves_source(desktop):
 import requests,hashlib
 client=requests.Session();client.get(desktop['url'])
 base=desktop['origin'];headers={'Authorization':'Bearer '+client.get(desktop['origin']+'/api/info').json()['api_key']}
 projects=client.get(base+'/api/projects',headers=headers).json()
 rows=projects if isinstance(projects,list) else projects['projects']
 project=rows[0]['id'];url=base+f'/api/projects/{project}/documents/harness-rich'
 payload={'key':'sdd-specify-editor:.documents/requirements/REQ-01.md','markdown':'# Original','document':{'type':'doc','content':[{'type':'paragraph','content':[{'type':'text','text':'Original'}]}]}}
 source=desktop['project']/'.documents/requirements/REQ-01.md';source.parent.mkdir(parents=True,exist_ok=True);source.write_text('# Original',encoding='utf-8')
 saved=client.put(url,headers=headers,json=payload);assert saved.status_code==200,saved.text
 digest=saved.json()['digest'];assert client.get(url+'/'+digest,headers=headers).json()['document']==payload['document']
 assert source.read_text(encoding='utf-8')=='# Original'
 changed=hashlib.sha256((payload['key']+'\0# Changed externally').encode()).hexdigest()
 assert client.get(url+'/'+changed,headers=headers).json()['document'] is None
 invalid={**payload,'document':{'type':'invalid'}}
 assert client.put(url,headers=headers,json=invalid).status_code==422
 assert requests.get(url+'/'+digest).status_code in (401,403)
