import {SlashMenu} from './document-slash.mjs'
import DragHandle from '@tiptap/extension-drag-handle'
import { Editor } from '@tiptap/core'
import { EditorState } from '@tiptap/pm/state'
import {mountDocmostTools} from './docmost-editor.mjs'
import { documentExtensions } from './document-extensions.mjs'

const instances=new Map()
const value=Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')
for(const [id,label] of [['sdd-specify-editor','REQ'],['sdd-rf-editor','RF'],['sdd-architecture-editor','Arquitetura']]){
 const source=document.getElementById(id);if(!source)continue
 const shell=document.createElement('section');shell.className='harness-document';shell.dataset.document=id
 const toolbar=document.createElement('div');toolbar.className='harness-document-toolbar';toolbar.setAttribute('aria-label','Visualização de '+label)
 const root=document.createElement('div');root.className='harness-document-page'
 source.before(shell);shell.append(toolbar,root,source);source.classList.add('harness-document-source');source.hidden=true
 let syncing=false,raw=false,editing=true,pending=Promise.resolve()
 const editor=new Editor({element:root,editable:true,content:value.get.call(source),contentType:'markdown',
  extensions:[...documentExtensions(undefined,true),SlashMenu,DragHandle.configure({render:()=>{const el=document.createElement('div');el.className='ok-doc-drag';el.textContent='⠿';el.title='Arraste para mover o bloco';return el}})],editorProps:{attributes:{class:'ok-doc-prose','aria-label':'Documento '+label,spellcheck:'true'}},
  onUpdate(){if(!syncing){value.set.call(source,projection(editor));source.dispatchEvent(new Event('input',{bubbles:true}))}}})
 function set(markdown){
  syncing=true
  try{
   editor.commands.setContent(String(markdown||''),{contentType:'markdown',emitUpdate:false})
   editor.view.updateState(EditorState.create({schema:editor.schema,doc:editor.state.doc,plugins:editor.state.plugins}))
  }finally{syncing=false}
  pending=Promise.resolve().then(()=>hydrate(String(markdown||''))).catch(()=>{})
 }
 // Keep the existing save, generation and project-switch contracts. Reading does
 // not reserialize Markdown; only an explicit edit changes the source value.
 Object.defineProperty(source,'value',{configurable:true,get(){return value.get.call(this)},set(markdown){value.set.call(this,markdown);set(value.get.call(this))}})
 source.addEventListener('input',()=>{if(raw)set(value.get.call(source))})
 const button=(text,action)=>{const b=document.createElement('button');b.type='button';b.textContent=text;b.onclick=action;toolbar.append(b);return b}
 const edit=button('Editar documento',()=>{editing=!editing;editor.setEditable(editing);render();if(editing)editor.commands.focus()})
 const mode=button('Markdown',()=>{raw=!raw;source.hidden=!raw;root.hidden=raw;render()})
 const report=e=>window.gitideNotify?.({title:'Editor do Harness',message:e.message||String(e),variant:'danger'})
 const formats=mountDocmostTools(editor,shell,button,{report,upload:async(file,image)=>{
  const project=state.activeProjectId,context=key();if(file.size>8*1024*1024)throw Error('Arquivo excede 8 MiB.')
  const data=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result).split(',')[1]);r.onerror=reject;r.readAsDataURL(file)})
  const response=await fetch(`/api/projects/${project}/documents/assets`,{method:'POST',headers:getHeaders(),body:JSON.stringify({name:file.name,data,image:image===true})});const asset=await response.json();if(!response.ok)throw Error(asset.detail||'Falha ao anexar.')
  if(project!==state.activeProjectId||context!==key())throw Error('O documento mudou durante o envio.')
  if(image===true)editor.chain().focus().setImage({src:asset.url,alt:asset.name}).run()
  else if(['video','audio','pdf'].includes(image))editor.chain().focus().insertContent({type:image,attrs:{src:asset.url,name:asset.name,size:asset.size}}).run()
  else editor.chain().focus().setAttachment({url:asset.url,name:asset.name,size:asset.size}).run()
 }})
 function key(){return id+':'+(id==='sdd-architecture-editor'?source.dataset.architectureKey||'draft':sddState.activeFilepath||sddState.activeFilename||'draft')}
 async function hydrate(markdown){const project=state.activeProjectId,context=key(),doc=editor.state.doc;if(!project)return
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(context+'\0'+markdown));const digest=[...new Uint8Array(bytes)].map(b=>b.toString(16).padStart(2,'0')).join('')
  const r=await fetch(`/api/projects/${project}/documents/harness-rich/${digest}`,{headers:getHeaders()});if(!r.ok)return;const saved=await r.json()
  if(saved.document&&project===state.activeProjectId&&context===key()&&doc===editor.state.doc&&value.get.call(source)===markdown){syncing=true;try{editor.commands.setContent(saved.document,{emitUpdate:false});editor.view.updateState(EditorState.create({schema:editor.schema,doc:editor.state.doc,plugins:editor.state.plugins}))}finally{syncing=false}}
 }
 editor.harnessPersist=async()=>{const project=state.activeProjectId,context=key(),markdown=value.get.call(source);await pending;if(project!==state.activeProjectId||context!==key()||markdown!==value.get.call(source))throw Error('Projeto ou documento mudou.');const response=await fetch(`/api/projects/${project}/documents/harness-rich`,{method:'PUT',headers:getHeaders(),body:JSON.stringify({key:context,markdown,document:editor.getJSON()})});if(!response.ok)throw Error('Não foi possível preservar a formatação. Tente salvar novamente.')}
 function render(){edit.hidden=raw;edit.textContent=editing?'Ler documento':'Editar documento';edit.setAttribute('aria-pressed',String(editing));mode.textContent=raw?'Documento':'Markdown';mode.setAttribute('aria-pressed',String(raw));formats.hidden=raw||!editing;source.readOnly=!editing}
 render();instances.set(id,editor)
}
window.okestreHarnessDocuments={getEditor:id=>instances.get(id),persist:async id=>{await instances.get(id)?.harnessPersist?.()}}

function projection(editor){
 const doc=structuredClone(editor.getJSON())
 const normalize=node=>{
  if(['status','mathInline','date'].includes(node.type))return [{type:'text',text:node.attrs?.text||node.attrs?.date||' '}]
  if(['mathBlock','attachment','video','audio','pdf'].includes(node.type))return [{type:'paragraph',content:[{type:'text',text:node.attrs?.text||node.attrs?.name||node.attrs?.src||node.attrs?.url||' '}]}]
  if(node.type==='pageBreak')return [{type:'horizontalRule'}]
  const content=(node.content||[]).flatMap(normalize)
  if(['callout','details','detailsContent','columns','column','tabs','tab','tabPanel','footnotes','footnote'].includes(node.type))return content
  if(['tabLabel','detailsSummary'].includes(node.type))return [{type:'paragraph',content}]
  if(node.type==='footnoteReference')return [{type:'text',text:'[nota]'}]
  return [{...node,...(node.content?{content}:{})}]
 }
 return editor.markdown.serialize(normalize(doc)[0])
}
