import {Extension} from '@tiptap/core'
import Suggestion from '@tiptap/suggestion'
import {PluginKey} from '@tiptap/pm/state'
import {docmostBlocks} from './docmost-editor.mjs'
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
function button(label,action,title=label){
 const b=document.createElement('button');b.type='button';b.textContent=label;b.title=title;b.setAttribute('aria-label',title)
 b.addEventListener('mousedown',e=>e.preventDefault());b.addEventListener('click',action);return b
}
function blockButton(item,action){
 const b=button('',action,item[0]);const icon=document.createElement('span');icon.className='ok-doc-block-icon';icon.textContent=item[1]
 const text=document.createElement('span');text.className='ok-doc-block-text';text.textContent=item[0]
 const hint=document.createElement('small');hint.textContent=item[2];text.append(hint);b.append(icon,text);return b
}
export const SlashMenu=Extension.create({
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
