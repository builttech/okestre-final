import { Editor, Extension } from '@tiptap/core'
import { documentExtensions } from './document-extensions.mjs'
import {openWritingDialog} from './docmost-toolbar.tsx'
import {docmostBlocks,mountDocmostTools,docmostContext} from './docmost-editor.mjs'
import './harness-documents.mjs'
import './skills-editor.mjs'
import DragHandle from '@tiptap/extension-drag-handle'
import BubbleMenu from '@tiptap/extension-bubble-menu'
import {SlashMenu} from './document-slash.mjs'
import { PluginKey, EditorState } from '@tiptap/pm/state'

const $=id=>document.getElementById(id)
const studio=$('ok-doc-studio'), root=$('ok-doc-editor'), bubble=$('ok-doc-bubble'), list=$('ok-doc-list'), status=$('ok-doc-status')
let reading=false;
let editor, active=null, catalog=[], loading=false, saving=null, timer, seq=0, baseline='', revision='missing'
const project=()=>window.gitideAppState?.activeProjectId
const base=(id,kind)=>'/api/projects/'+encodeURIComponent(id)+'/documents/editor/'+encodeURIComponent(kind)
const say=(msg,error=false)=>{status.textContent=msg;status.dataset.error=String(error)}
const report=e=>say(e.message||String(e),true)
async function request(url,opts={}){
  const res=await fetch(url,{...opts,headers:{...getHeaders(),...(opts.headers||{})}})
  if(!res.ok){const data=await res.json().catch(()=>({}));throw Error(typeof data.detail==='string'?data.detail:'Falha na operação ('+res.status+')')}
  return res
}
const json=async(url,opts)=>(await request(url,opts)).json()
const snapshot=()=>editor?JSON.stringify(editor.getJSON()):''
const dirty=()=>!!active&&baseline!==snapshot()
async function uploadDocumentAsset(file,image){
 if(!active||loading)throw Error('Selecione um documento antes de anexar arquivos.')
 if(file.size>8*1024*1024)throw Error('Arquivo excede 8 MiB.')
 const ctx=active
 const data=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result).split(',')[1]);r.onerror=reject;r.readAsDataURL(file)})
 const asset=await json('/api/projects/'+ctx.project+'/documents/assets',{method:'POST',body:JSON.stringify({name:file.name,data,image:image===true})})
 if(active!==ctx)throw Error('O documento mudou durante o envio. Reabra o documento original para inserir o arquivo.')
 if(image===true)editor.chain().focus().setImage({src:asset.url,alt:asset.name}).run()
 else if(['video','audio','pdf'].includes(image))editor.chain().focus().insertContent({type:image,attrs:{src:asset.url,name:asset.name,size:asset.size}}).run()
 else editor.chain().focus().setAttachment({url:asset.url,name:asset.name,size:asset.size}).run()
}
function controls(){
  const locked=loading||!!saving
  $('ok-doc-save').disabled=!active||locked||(!dirty()&&revision!=='missing')
  $('ok-doc-refresh').disabled=locked||!project()
  for(const id of ['ok-doc-export','ok-doc-generate','ok-doc-generate-all'])$(id).disabled=!active||locked
  list.querySelectorAll('button').forEach(b=>b.disabled=locked)
  if(editor&&editor.isEditable!== (!!active&&!loading&&!reading)){editor.setEditable(!!active&&!loading&&!reading,false);editor.view.dispatch(editor.state.tr.setMeta('okestreEditability',true));if(reading)editor.commands.blur()}
}
function changed(){
  if(!active||loading)return
  clearTimeout(timer);say(dirty()?'Alterações não salvas':'Documento atualizado');controls()
  if(dirty())timer=setTimeout(()=>save().catch(report),1200)
}
const blocks=[
 ['Texto','Aa','Parágrafo',c=>c.setParagraph()],
 ['Título 1','H1','Título principal',c=>c.setHeading({level:1})],
 ['Título 2','H2','Seção',c=>c.setHeading({level:2})],
 ['Título 3','H3','Subseção',c=>c.setHeading({level:3})],
 ['Lista com marcadores','•','Lista não ordenada',c=>c.toggleBulletList()],
 ['Lista numerada','1.','Lista ordenada',c=>c.toggleOrderedList()],
 ['Checklist','☑','Lista de tarefas',c=>c.toggleTaskList()],
 ['Citação','❝','Bloco de citação',c=>c.toggleBlockquote()],
 ['Código','</>','Bloco de código',c=>c.toggleCodeBlock()],
 ['Divisor','―','Separador de seção',c=>c.setHorizontalRule()],
 ['Tabela','▦','Tabela de 3 × 3',c=>c.insertTable({rows:3,cols:3,withHeaderRow:true})],...docmostBlocks()
]
function closeMenus(){studio.querySelectorAll('details[open]').forEach(d=>d.open=false)}
function button(label,action,title=label){
 const b=document.createElement('button');b.type='button';b.textContent=label;b.title=title;b.setAttribute('aria-label',title)
 b.addEventListener('mousedown',e=>e.preventDefault());b.addEventListener('click',action);return b
}
function blockButton(item,action){
 const b=button('',action,item[0]);const icon=document.createElement('span');icon.className='ok-doc-block-icon';icon.textContent=item[1]
 const text=document.createElement('span');text.className='ok-doc-block-text';text.textContent=item[0]
 const hint=document.createElement('small');hint.textContent=item[2];text.append(hint);b.append(icon,text);return b
}
function link(){openWritingDialog(editor,'link')}
function refreshBubble(){
 if(!editor)return
 bubble.querySelectorAll('[data-mark]').forEach(b=>b.setAttribute('aria-pressed',String(editor.isActive(b.dataset.mark))))
 studio.classList.toggle('is-table',editor.isActive('table'))
}
function mount(){
 if(editor)return
 editor=new Editor({element:root,editable:false,content:{type:'doc',content:[{type:'paragraph'}]},
 extensions:[...documentExtensions(undefined,true),
 DragHandle.configure({render:()=>{const el=document.createElement('div');el.className='ok-doc-drag';el.textContent='⠿';el.title='Arraste para mover o bloco';return el}}),
 BubbleMenu.configure({element:bubble,shouldShow:({editor,state})=>editor.isEditable&&!state.selection.empty,options:{placement:'top',offset:8}}),SlashMenu],
 editorProps:{attributes:{class:'ok-doc-prose',spellcheck:'true','aria-label':'Conteúdo do documento'}},
 onUpdate:changed,onSelectionUpdate:refreshBubble,onTransaction:refreshBubble})
 bubble.style.visibility='hidden';editor.on('selectionUpdate',()=>{bubble.style.visibility=editor.state.selection.empty?'hidden':'visible'})
 const formats=[['B','Negrito','bold','toggleBold'],['I','Itálico','italic','toggleItalic'],['U','Sublinhado','underline','toggleUnderline'],['S','Tachado','strike','toggleStrike'],['<>','Código inline','code','toggleCode'],['▧','Realçar','highlight','toggleHighlight'],['↗','Link','link',null]]
 const formatIcons={bold:'<path d="M6 4h7a4 4 0 0 1 0 8H6zm0 8h8a4 4 0 0 1 0 8H6z"/>',italic:'<path d="M10 4h10M4 20h10M15 4 9 20"/>',underline:'<path d="M6 4v6a6 6 0 0 0 12 0V4M4 21h16"/>',strike:'<path d="M5 12h14M17 5a6 6 0 0 0-10 4M7 18a6 6 0 0 0 10-4"/>',code:'<path d="m8 7-5 5 5 5m8-10 5 5-5 5m-3-13-2 22"/>',highlight:'<path d="m9 11 7-7 4 4-7 7zm0 0-4 4 4 4 4-4M3 21h7"/>',link:'<path d="m10 13 4-4m-6 7-1 1a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0m2 2 1-1a4 4 0 0 1 6 6l-4 4a4 4 0 0 1-6 0"/>'}
 formats.forEach(([label,title,mark,command])=>{const b=button(label,command?()=>editor.chain().focus()[command]().run():link,title);b.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+formatIcons[mark]+'</svg>';b.dataset.mark=mark;bubble.append(b)})
 blocks.forEach(item=>$('ok-doc-blocks').append(blockButton(item,()=>{closeMenus();if(active&&!loading)item[3](editor.chain().focus()).run()})))
 mountDocmostTools(editor,studio,button,{report,upload:uploadDocumentAsset})
 const mode=button('Ler',()=>{reading=!reading;mode.textContent=reading?'Editar':'Ler';mode.setAttribute('aria-pressed',String(reading));studio.classList.toggle('is-reading',reading);controls()},'Alternar leitura e edição');
 $('ok-doc-save').before(mode);
 const review=button('Revisar atualização do Harness',()=>reviewHarness().catch(report));review.id='ok-doc-review-harness';review.hidden=true;$('ok-doc-save').before(review);
 const outline=document.createElement('details');outline.className='ok-doc-dropdown';const label=document.createElement('summary');label.textContent='Sumário';outline.append(label);const entries=document.createElement('div');entries.className='ok-doc-popover';outline.append(entries);studio.querySelector('.ok-doc-dock').append(outline);
 const drawOutline=()=>{entries.replaceChildren();editor.state.doc.descendants((node,pos)=>{if(node.type.name!=='heading')return;const b=button(node.textContent||'Sem título',()=>{const target=editor.view.nodeDOM(pos);target?.scrollIntoView({behavior:'smooth',block:'start'});outline.open=false});b.style.paddingLeft=(node.attrs.level*10)+'px';entries.append(b)});if(!entries.children.length)entries.textContent='Nenhum título neste documento.'};outline.addEventListener('toggle',()=>{if(outline.open)drawOutline()});

 const tableMenu=document.createElement('div');tableMenu.className='ok-doc-table-actions'
 for(const [label,cmd] of [['Adicionar linha','addRowAfter'],['Adicionar coluna','addColumnAfter'],['Mesclar células','mergeCells'],['Separar células','splitCell'],['Alternar cabeçalho','toggleHeaderRow'],['Excluir linha','deleteRow'],['Excluir coluna','deleteColumn'],['Excluir tabela','deleteTable']])tableMenu.append(button(label,()=>{closeMenus();if(editor.isActive('table'))editor.chain().focus()[cmd]().run()}))
 $('ok-doc-blocks').append(tableMenu)
 $('ok-doc-save').onclick=()=>save().catch(report)
 $('ok-doc-refresh').onclick=()=>refresh().catch(report)
 $('ok-doc-generate').onclick=()=>regenerate(false).catch(report)
 $('ok-doc-generate-all').onclick=()=>regenerate(true).catch(report)
 $('ok-doc-export').onclick=()=>exportWord().catch(report)
 studio.addEventListener('click',e=>{if(!e.target.closest('.ok-doc-dropdown'))closeMenus()})
 studio.querySelectorAll('details').forEach(d=>d.addEventListener('toggle',()=>{if(d.open)studio.querySelectorAll('details[open]').forEach(other=>{if(other!==d&&!other.contains(d)&&!d.contains(other))other.open=false})}))
 document.addEventListener('keydown',e=>{if(!document.getElementById('tab-documents')?.classList.contains('active'))return;if(e.key==='Escape')closeMenus();if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){e.preventDefault();save().catch(report)}})
 window.addEventListener('beforeunload',e=>{if(dirty()||saving){e.preventDefault();e.returnValue=''}})
}

function renderList(){
 list.replaceChildren()
 for(const doc of catalog){
  const b=button('',()=>{closeMenus();open(doc.kind).catch(report)},doc.title)
  b.dataset.kind=doc.kind;b.setAttribute('aria-current',String(active?.kind===doc.kind))
  const t=document.createElement('strong');t.textContent=doc.title;const s=document.createElement('small');s.textContent=doc.source
  b.append(t,s);list.append(b)
 }
}
function setContent(result){
 const content=result.document||editor.markdown.parse(result.markdown||'')
 editor.commands.setContent(content,{emitUpdate:false,errorOnInvalidContent:true})
 // Each document has an independent undo history; never undo into another document.
 editor.view.updateState(EditorState.create({schema:editor.schema,doc:editor.state.doc,plugins:editor.state.plugins}))
 revision=result.revision;baseline=snapshot()
}
async function save(){
 clearTimeout(timer)
 if(saving){await saving;if(dirty())return save();return}
 if(!active||loading||(!dirty()&&revision!=='missing'))return
 const ctx=active,value=snapshot(),expected=revision
 say('Salvando…')
 saving=(async()=>{
  const data=await json(base(ctx.project,ctx.kind),{method:'PUT',body:JSON.stringify({expected_revision:expected,document:JSON.parse(value)})})
  if(active===ctx){revision=data.revision;baseline=value;say(dirty()?'Alterações não salvas':'Salvo no projeto')}
 })()
 controls()
 try{await saving}finally{saving=null;controls()}
 if(dirty())timer=setTimeout(()=>save().catch(report),1200)
}
async function syncFromHarness(id,kind){
 const source=await json(base(id,kind)+'/sources')
 const content=[]
 for(const part of source.parts){
  if(content.length)content.push({type:'horizontalRule'})
  const doc=part.document||editor.markdown.parse(part.markdown||'')
  content.push(...(doc.content||[]))
 }
 return json(base(id,kind)+'/sync',{method:'POST',body:JSON.stringify({expected_revision:source.revision,source_revision:source.source_revision,document:{type:'doc',content:content.length?content:[{type:'paragraph'}]}})})
}
function syncNotice(result){
 const conflict=result.sync_status==='conflict'
 const review=$('ok-doc-review-harness');if(review)review.hidden=!conflict
 say(conflict?'Atualização do Harness pendente · suas edições foram preservadas':'Atualizado com o Harness · edições manuais preservadas')
}
async function syncHarness(kind){
 mount();const id=project();if(!id)return
 if(active?.project===id&&active.kind===kind&&(dirty()||saving)){while(dirty()||saving)await save()}
 const result=await syncFromHarness(id,kind)
 if(active?.project===id&&active.kind===kind&&!loading&&!dirty()&&!saving){setContent(result);syncNotice(result);controls()}
 return result
}
async function reviewHarness(){
 if(!active)return;const ctx=active,result=await json(base(ctx.project,ctx.kind)+'/pending');if(active!==ctx||!result.document)return
 const dialog=document.createElement('dialog');dialog.className='ok-harness-review';dialog.setAttribute('aria-label','Atualização pendente do Harness')
 const title=document.createElement('h3');title.textContent='Atualização pendente do Harness'
 const note=document.createElement('p');note.textContent='Sua versão consolidada foi preservada. Compare esta atualização e copie somente os trechos que deseja incorporar.'
 const close=button('Fechar',()=>dialog.close());const target=document.createElement('div');target.className='harness-document-page'
 dialog.append(title,note,close,target);document.body.append(dialog)
 const preview=new Editor({element:target,editable:false,extensions:documentExtensions(undefined,true),content:result.document,editorProps:{attributes:{class:'ok-doc-prose'}}})
 dialog.addEventListener('close',()=>{preview.destroy();dialog.remove()},{once:true});dialog.showModal()
}
async function open(kind,force=false,discard=false){
 if(loading)return
 if(active?.kind===kind&&active.project===project()&&!force)return
 if(!discard)while(dirty()||saving)await save()
 const id=project(),doc=catalog.find(item=>item.kind===kind)
 if(!id||!doc)return
 const token=++seq;loading=true;controls();say('Carregando…')
 try{
  await syncFromHarness(id,kind)
  const result=await json(base(id,kind))
  if(token!==seq||id!==project())return
  setContent(result);active={project:id,kind,doc};root.hidden=false;$('ok-doc-empty').hidden=true
  $('ok-doc-selected').textContent=doc.title;$('ok-doc-source').textContent=doc.source
  $('ok-doc-source').title='Fonte Harness (não alterada pelo editor)'
  $('ok-doc-scroll').scrollTop=0;renderList()
  syncNotice(result)
  localStorage.setItem('okestre_document_'+id,kind)
 }finally{if(token===seq){loading=false;controls()}}
}
async function load(){
 mount();const id=project()
 if(!id||loading)return
 if(active?.project===id){await open(active.kind,true);return}
 const token=++seq;loading=true;controls();say('Carregando documentos…')
 try{
  const data=await json('/api/projects/'+id+'/documents/business')
  if(token!==seq||id!==project())return
  catalog=data;renderList()
 }finally{if(token===seq){loading=false;controls()}}
 if(token!==seq||id!==project())return
 const previous=localStorage.getItem('okestre_document_'+id)
 await open(catalog.find(d=>d.kind===previous)?.kind||catalog[0]?.kind)
}
async function refresh(){
 closeMenus();if(!active)return load()
 if(dirty()&&!window.confirm('Descartar alterações não salvas e recarregar o documento?'))return
 if(saving)return
 clearTimeout(timer);await open(active.kind,true,true)
}
async function regenerate(all){
 closeMenus();if(!active||loading||saving)return
 const ctx=active
 if(dirty())await save()
 let conflicts=0
 for(const doc of all?catalog:[ctx.doc]){const result=await syncHarness(doc.kind);if(result?.sync_status==='conflict')conflicts++}
 if(conflicts)say(conflicts+' documento(s) com atualização pendente. Edições manuais preservadas.')
}
async function exportWord(){
 closeMenus();if(!active)return
 const ctx=active
 do {await save()} while(active===ctx&&dirty())
 if(active!==ctx)return
 const response=await request(base(ctx.project,ctx.kind)+'/word')
 const blob=await response.blob(),url=URL.createObjectURL(blob)
 const a=document.createElement('a');a.href=url;a.download=ctx.doc.filename;a.click()
 setTimeout(()=>URL.revokeObjectURL(url),30000);say('Documento Word exportado')
}
function canLeaveProject(){
 if(loading||saving){say('Conclua a operação atual antes de trocar de projeto.',true);return false}
 return !dirty()||window.confirm('Descartar alterações não salvas do documento?')
}
function reset(){
 clearTimeout(timer);seq++;active=null;catalog=[];loading=false;revision='missing';baseline=''
 if(!editor)return
 editor.commands.clearContent(false);editor.setEditable(false)
 root.hidden=true;$('ok-doc-empty').hidden=false;$('ok-doc-selected').textContent='Documentos';$('ok-doc-source').textContent=''
 renderList();controls();say('')
}
async function aiSnapshot(readOnly=false){
 if(!active||loading)throw Error('Abra um documento antes de enviar a solicitação.')
 if(readOnly){if(dirty()||saving)throw Error('Aguarde a conclusão do salvamento antes de consultar.')}
 else await save()
 if(!active||loading||saving)throw Error('Aguarde o documento terminar de salvar.')
 const markdown=docmostContext(editor)
 if(markdown.length>60000)throw Error('O documento excede o limite de edição por IA.')
 return {project:String(active.project),value:snapshot(),revision,context:{kind:active.kind,title:active.doc.title,markdown}}
}
async function aiApply(action,initial,signal){
 const valid=()=>!signal?.aborted&&active&&String(active.project)===initial.project&&String(project())===initial.project&&active.kind===initial.context.kind&&action.kind===active.kind&&!loading&&!saving&&snapshot()===initial.value&&revision===initial.revision&&document.getElementById('tab-documents')?.classList.contains('active')
 if(!valid())throw Error('O documento mudou ou foi fechado durante a geração. Envie novamente com o estado atualizado.')
 if(typeof action.markdown!=='string'||!action.markdown.trim()||action.markdown.length>60000)throw Error('Conteúdo de documento inválido.')
 const content=editor.markdown.parse(action.markdown)
 const previous=editor.getJSON(),previousBaseline=baseline,previousRevision=revision
 clearTimeout(timer)
 // Apply without starting autosave; this transaction is saved once with the captured revision.
 editor.commands.setContent(content,{emitUpdate:false,errorOnInvalidContent:true})
 const value=snapshot(),ctx=active
 loading=true;controls();say('Aplicando documento da IA…')
 try{
  const result=await json(base(ctx.project,ctx.kind),{method:'PUT',body:JSON.stringify({expected_revision:initial.revision,document:JSON.parse(value)})})
  revision=result.revision;baseline=value;say('Documento atualizado pela IA e salvo no projeto')
  return {ok:true,message:'Documento atualizado no editor e salvo no projeto.'}
 }catch(error){
  editor.commands.setContent(previous,{emitUpdate:false});baseline=previousBaseline;revision=previousRevision
  report(error);throw error
 }finally{loading=false;controls()}
}
window.okestreDocuments={load:()=>load().catch(report),reset,canLeaveProject,aiSnapshot,aiApply,syncHarness,get documentKey(){return active?active.project+':'+active.kind:null},get editor(){return editor}}
