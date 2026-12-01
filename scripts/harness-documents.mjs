import { Editor } from '@tiptap/core'
import { EditorState } from '@tiptap/pm/state'
import { documentExtensions } from './document-extensions.mjs'

const instances=new Map()
const value=Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')
for(const [id,label] of [['sdd-specify-editor','REQ'],['sdd-rf-editor','RF'],['sdd-design-editor','Design'],['sdd-dri-editor','DRI']]){
 const source=document.getElementById(id);if(!source)continue
 const shell=document.createElement('section');shell.className='harness-document';shell.dataset.document=id
 const toolbar=document.createElement('div');toolbar.className='harness-document-toolbar';toolbar.setAttribute('aria-label','Visualização de '+label)
 const root=document.createElement('div');root.className='harness-document-page'
 source.before(shell);shell.append(toolbar,root,source);source.classList.add('harness-document-source');source.hidden=true
 let syncing=false,raw=false,editing=false
 const editor=new Editor({element:root,editable:false,content:value.get.call(source),contentType:'markdown',
  extensions:documentExtensions("Escreva aqui…"),editorProps:{attributes:{class:'ok-doc-prose','aria-label':'Documento '+label,spellcheck:'true'}},
  onUpdate(){if(!syncing){value.set.call(source,editor.getMarkdown());source.dispatchEvent(new Event('input',{bubbles:true}))}}})
 function set(markdown){
  syncing=true
  try{
   editor.commands.setContent(String(markdown||''),{contentType:'markdown',emitUpdate:false})
   editor.view.updateState(EditorState.create({schema:editor.schema,doc:editor.state.doc,plugins:editor.state.plugins}))
  }finally{syncing=false}
 }
 // Keep the existing save, generation and project-switch contracts. Reading does
 // not reserialize Markdown; only an explicit edit changes the source value.
 Object.defineProperty(source,'value',{configurable:true,get(){return value.get.call(this)},set(markdown){value.set.call(this,markdown);set(value.get.call(this))}})
 source.addEventListener('input',()=>{if(raw)set(value.get.call(source))})
 const button=(text,action)=>{const b=document.createElement('button');b.type='button';b.textContent=text;b.onclick=action;toolbar.append(b);return b}
 const edit=button('Editar documento',()=>{editing=!editing;editor.setEditable(editing);render();if(editing)editor.commands.focus()})
 const mode=button('Markdown',()=>{raw=!raw;source.hidden=!raw;root.hidden=raw;render()})
 const formats=document.createElement('div');formats.className='harness-document-formats';toolbar.append(formats)
 for(const [text,title,command] of [
  ['B','Negrito',c=>c.toggleBold()],['I','Itálico',c=>c.toggleItalic()],
  ['H1','Título 1',c=>c.setHeading({level:1})],['H2','Título 2',c=>c.setHeading({level:2})],
  ['¶','Parágrafo',c=>c.setParagraph()],['•','Lista',c=>c.toggleBulletList()],
  ['1.','Lista numerada',c=>c.toggleOrderedList()],['▦','Inserir tabela',c=>c.insertTable({rows:3,cols:3,withHeaderRow:true})]
 ]){const b=document.createElement('button');b.type='button';b.textContent=text;b.title=title;b.setAttribute('aria-label',title);b.onmousedown=e=>e.preventDefault();b.onclick=()=>command(editor.chain().focus()).run();formats.append(b)}
 function render(){edit.hidden=raw;edit.textContent=editing?'Concluir edição':'Editar documento';edit.setAttribute('aria-pressed',String(editing));mode.textContent=raw?'Documento':'Markdown';mode.setAttribute('aria-pressed',String(raw));formats.hidden=raw||!editing;source.readOnly=false}
 render();instances.set(id,editor)
}
window.okestreHarnessDocuments={getEditor:id=>instances.get(id)}
