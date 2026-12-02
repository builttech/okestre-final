import { Editor, Extension } from '@tiptap/core'
import { documentExtensions } from './document-extensions.mjs'
import './harness-documents.mjs'
import './skills-editor.mjs'
import DragHandle from '@tiptap/extension-drag-handle'
import BubbleMenu from '@tiptap/extension-bubble-menu'
import Suggestion from '@tiptap/suggestion'
import { PluginKey, EditorState } from '@tiptap/pm/state'

const $=id=>document.getElementById(id)
const studio=$('ok-doc-studio'), root=$('ok-doc-editor'), bubble=$('ok-doc-bubble'), list=$('ok-doc-list'), status=$('ok-doc-status')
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
function controls(){
  const locked=loading||!!saving
  $('ok-doc-save').disabled=!active||locked||(!dirty()&&revision!=='missing')
  $('ok-doc-refresh').disabled=locked||!project()
  for(const id of ['ok-doc-export','ok-doc-generate','ok-doc-generate-all'])$(id).disabled=!active||locked
  list.querySelectorAll('button').forEach(b=>b.disabled=locked)
  editor?.setEditable(!!active&&!loading,false)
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
 ['Tabela','▦','Tabela de 3 × 3',c=>c.insertTable({rows:3,cols:3,withHeaderRow:true})]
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
const SlashMenu=Extension.create({
 name:'okestreSlashMenu',
 addProseMirrorPlugins(){return [Suggestion({
  editor:this.editor,char:'/',allowSpaces:true,pluginKey:new PluginKey('okestreSlashMenu'),
  allow:({state})=>state.selection.$from.parent.type.name==='paragraph',
  items:({query})=>blocks.filter(item=>(item[0]+' '+item[2]).toLocaleLowerCase('pt-BR').includes(query.toLocaleLowerCase('pt-BR'))),
  command:({editor,range,props})=>props[3](editor.chain().focus().deleteRange(range)).run(),
  render:()=>{
   let menu,selected=0,props
   function draw(){
    menu.replaceChildren()
    const heading=document.createElement('div');heading.className='ok-doc-menu-label';heading.textContent='INSERIR BLOCO';menu.append(heading)
    props.items.forEach((item,index)=>{const b=blockButton(item,()=>props.command(item));b.setAttribute('role','option');b.setAttribute('aria-selected',String(index===selected));menu.append(b)})
    if(!props.items.length){const empty=document.createElement('p');empty.textContent='Nenhum bloco encontrado';menu.append(empty)}
    const rect=props.clientRect?.();if(!rect)return
    menu.style.left=Math.max(8,Math.min(rect.left,innerWidth-menu.offsetWidth-8))+'px'
    menu.style.top=(rect.bottom+menu.offsetHeight+8>innerHeight?Math.max(8,rect.top-menu.offsetHeight-6):rect.bottom+6)+'px'
    menu.querySelector('[aria-selected="true"]')?.scrollIntoView({block:'nearest'})
   }
   return{
    onStart(p){props=p;selected=0;menu=document.createElement('div');menu.className='ok-doc-slash';menu.setAttribute('role','listbox');document.body.append(menu);draw()},
    onUpdate(p){props=p;selected=0;draw()},
    onKeyDown({event}){if(event.key==='Escape'){menu?.remove();return true}if(!menu?.isConnected||!props.items.length)return false
      if(event.key==='ArrowDown'||event.key==='ArrowUp'){selected=(selected+(event.key==='ArrowDown'?1:-1)+props.items.length)%props.items.length;draw();return true}
      if(event.key==='Enter'){props.command(props.items[selected]);return true}return false},
    onExit(){menu?.remove()}
   }
  }
 })]}
})
function link(){
 const href=window.prompt('Endereço do link (https://, http:// ou mailto:)',editor.getAttributes('link').href||'')
 if(href===null)return
 if(!href.trim()){editor.chain().focus().extendMarkRange('link').unsetLink().run();return}
 if(!/^(https?:\/\/|mailto:)/i.test(href.trim())){say('Endereço de link inválido.',true);return}
 editor.chain().focus().extendMarkRange('link').setLink({href:href.trim()}).run()
}
function refreshBubble(){
 if(!editor)return
 bubble.querySelectorAll('[data-mark]').forEach(b=>b.setAttribute('aria-pressed',String(editor.isActive(b.dataset.mark))))
 studio.classList.toggle('is-table',editor.isActive('table'))
}
function mount(){
 if(editor)return
 editor=new Editor({element:root,editable:false,content:{type:'doc',content:[{type:'paragraph'}]},
 extensions:[...documentExtensions(),
 DragHandle.configure({render:()=>{const el=document.createElement('div');el.className='ok-doc-drag';el.textContent='⠿';el.title='Arraste para mover o bloco';return el}}),
 BubbleMenu.configure({element:bubble,shouldShow:({editor,state})=>editor.isEditable&&!state.selection.empty,options:{placement:'top',offset:8}}),SlashMenu],
 editorProps:{attributes:{class:'ok-doc-prose',spellcheck:'true','aria-label':'Conteúdo do documento'}},
 onUpdate:changed,onSelectionUpdate:refreshBubble,onTransaction:refreshBubble})
 const formats=[['B','Negrito','bold','toggleBold'],['I','Itálico','italic','toggleItalic'],['U','Sublinhado','underline','toggleUnderline'],['S','Tachado','strike','toggleStrike'],['<>','Código inline','code','toggleCode'],['▧','Realçar','highlight','toggleHighlight'],['↗','Link','link',null]]
 formats.forEach(([label,title,mark,command])=>{const b=button(label,command?()=>editor.chain().focus()[command]().run():link,title);b.dataset.mark=mark;bubble.append(b)})
 blocks.forEach(item=>$('ok-doc-blocks').append(blockButton(item,()=>{closeMenus();if(active&&!loading)item[3](editor.chain().focus()).run()})))
 const tableMenu=document.createElement('div');tableMenu.className='ok-doc-table-actions'
 for(const [label,cmd] of [['Adicionar linha','addRowAfter'],['Adicionar coluna','addColumnAfter'],['Excluir linha','deleteRow'],['Excluir coluna','deleteColumn'],['Excluir tabela','deleteTable']])tableMenu.append(button(label,()=>{closeMenus();if(editor.isActive('table'))editor.chain().focus()[cmd]().run()}))
 $('ok-doc-blocks').append(tableMenu)
 $('ok-doc-save').onclick=()=>save().catch(report)
 $('ok-doc-refresh').onclick=()=>refresh().catch(report)
 $('ok-doc-generate').onclick=()=>regenerate(false).catch(report)
 $('ok-doc-generate-all').onclick=()=>regenerate(true).catch(report)
 $('ok-doc-export').onclick=()=>exportWord().catch(report)
 studio.addEventListener('click',e=>{if(!e.target.closest('.ok-doc-dropdown'))closeMenus()})
 studio.querySelectorAll('details').forEach(d=>d.addEventListener('toggle',()=>{if(d.open)studio.querySelectorAll('details[open]').forEach(other=>{if(other!==d)other.open=false})}))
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
async function open(kind,force=false,discard=false){
 if(loading)return
 if(active?.kind===kind&&active.project===project()&&!force)return
 if(!discard)while(dirty()||saving)await save()
 const id=project(),doc=catalog.find(item=>item.kind===kind)
 if(!id||!doc)return
 const token=++seq;loading=true;controls();say('Carregando…')
 try{
  const result=await json(base(id,kind))
  if(token!==seq||id!==project())return
  setContent(result);active={project:id,kind,doc};root.hidden=false;$('ok-doc-empty').hidden=true
  $('ok-doc-selected').textContent=doc.title;$('ok-doc-source').textContent=doc.source
  $('ok-doc-source').title='Fonte Harness (não alterada pelo editor)'
  $('ok-doc-scroll').scrollTop=0;renderList()
  say(revision==='missing'?'Modelo das fontes · salve para criar a versão editável':'Salvo no projeto')
  localStorage.setItem('okestre_document_'+id,kind)
 }finally{if(token===seq){loading=false;controls()}}
}
async function load(){
 mount();const id=project()
 if(!id||loading||active?.project===id)return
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
 if(!window.confirm(all?'Reconstruir os seis documentos a partir das fontes Harness? As edições das versões executivas serão substituídas.':'Reconstruir este documento a partir das fontes Harness? As edições da versão executiva serão substituídas.'))return
 const ctx=active,token=++seq
 clearTimeout(timer);loading=true;controls();say('Gerando documentos…')
 let completed=0
 try{
  for(const doc of all?catalog:[ctx.doc]){
   const result=await json(base(ctx.project,doc.kind)+'?source=true')
   const document=editor.markdown.parse(result.markdown||'')
   const data=await json(base(ctx.project,doc.kind),{method:'PUT',body:JSON.stringify({expected_revision:result.revision,document})})
   completed++
   if(token!==seq||ctx.project!==project())return
   if(doc.kind===ctx.kind){setContent({document,revision:data.revision});$('ok-doc-scroll').scrollTop=0}
  }
  say(completed===1?'Documento atualizado a partir das fontes':completed+' documentos atualizados')
 }catch(e){say((completed?completed+' documento(s) atualizado(s). ':'')+e.message,true)}
 finally{if(token===seq){loading=false;controls()}}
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
async function aiSnapshot(){
 if(!active||loading)throw Error('Abra um documento antes de enviar a solicitação.')
 await save()
 if(!active||loading||saving)throw Error('Aguarde o documento terminar de salvar.')
 const markdown=editor.getMarkdown()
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
window.okestreDocuments={load:()=>load().catch(report),reset,canLeaveProject,aiSnapshot,aiApply,get editor(){return editor}}
