import copy
from gitide_server.rich_documents import merge_source_document

def p(text): return {'type':'paragraph','content':[{'type':'text','text':text}]}
def doc(*texts): return {'type':'doc','content':[p(t) for t in texts]}

def test_disjoint_changes_keep_manual_and_new_source():
 assert merge_source_document(doc('A','B','C'),doc('A','Manual','C'),doc('Novo','B','C'))==doc('Novo','Manual','C')
 assert merge_source_document(doc('A'),doc('Manual'),doc('Fonte')) is None
 assert merge_source_document(None,doc('Legado manual'),doc('Fonte')) is None
 assert merge_source_document(doc('A'),doc('A','Manual'),doc('A'))==doc('A','Manual')
 assert merge_source_document(doc('A'),doc('A'),doc('Novo'))==doc('Novo')
from test_desktop import desktop

def test_sync_preserves_rich_manual_conflicts_and_revisions(desktop):
 import requests
 client=requests.Session();client.get(desktop['url']);base=desktop['origin']
 headers={'Authorization':'Bearer '+client.get(base+'/api/info').json()['api_key']}
 project=client.get(base+'/api/projects').json()[0]['id']
 api=base+f'/api/projects/{project}/documents'
 path='.documents/requirements/REQ-01.md';file=desktop['project']/path;file.parent.mkdir(parents=True,exist_ok=True)
 rich={'type':'doc','content':[{'type':'heading','attrs':{'level':1},'content':[{'type':'text','text':'Requisito'}]},{'type':'callout','attrs':{'type':'info'},'content':[p('Detalhe')]},p('Nota original')]}
 def source(document,markdown):
  file.write_text(markdown,encoding='utf-8')
  response=client.put(api+'/harness-rich',headers=headers,json={'key':'sdd-specify-editor:'+path,'markdown':markdown,'document':document});assert response.status_code==200,response.text
 def sync():
  sources=client.get(api+'/editor/specify/sources',headers=headers).json()
  part=next(item for item in sources['parts'] if item['path']==path)
  assert part['document']
  result=client.post(api+'/editor/specify/sync',headers=headers,json={'expected_revision':sources['revision'],'source_revision':sources['source_revision'],'document':part['document']})
  assert result.status_code==200,result.text
  return result.json()
 source(rich,'# Requisito\n\nDetalhe\n\nNota original')
 first=sync();assert first['document']==rich
 manual=copy.deepcopy(rich);manual['content'][2]=p('Edição do cliente')
 saved=client.put(api+'/editor/specify',headers=headers,json={'expected_revision':first['revision'],'document':manual});assert saved.status_code==200
 updated=copy.deepcopy(rich);updated['content'][0]['content'][0]['text']='Novo requisito'
 source(updated,'# Novo requisito\n\nDetalhe\n\nNota original')
 merged=sync();assert merged['sync_status']=='synced';assert merged['document']['content'][2]==p('Edição do cliente');assert merged['document']['content'][1]==rich['content'][1]
 conflict=copy.deepcopy(updated);conflict['content'][2]=p('Mudança do Harness')
 source(conflict,'# Novo requisito\n\nDetalhe\n\nMudança do Harness')
 pending=sync();assert pending['sync_status']=='conflict';assert pending['document']==merged['document']
 assert client.get(api+'/editor/specify/pending',headers=headers).json()['document']==conflict
 assert sync()['document']==merged['document']
 stale=client.post(api+'/editor/specify/sync',headers=headers,json={'expected_revision':'stale','source_revision':client.get(api+'/editor/specify/sources',headers=headers).json()['source_revision'],'document':conflict})
 assert stale.status_code==409
