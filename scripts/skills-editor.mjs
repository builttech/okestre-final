import { Editor } from '@tiptap/core'
import { documentExtensions } from './document-extensions.mjs'

// Markdown is the canonical persisted format. The visual document is ephemeral:
// never rewrite a legacy instruction just because it was opened in Tiptap.
window.mountOkestreSkillEditor = function mountSkillEditor(container, source) {
  let editor=null, mode='visual', original='', richBaseline='', parseFailed=false, locked=false
  const toolbar=container.querySelector('[data-skill-toolbar]')
  const host=container.querySelector('[data-skill-rich]')
  const counter=container.querySelector('[data-skill-count]')
  const note=container.querySelector('[data-skill-editor-note]')
  const tabs=[...container.querySelectorAll('[data-skill-editor-mode]')]
  const limit=8000
  const buttons=[]
  function value(){
    if(mode==='visual'&&editor&&JSON.stringify(editor.getJSON())!==richBaseline)return editor.getMarkdown()
    return source.value
  }
  function refresh(){
    const chars=Array.from(value()).length
    counter.textContent=chars.toLocaleString('pt-BR')+' / '+limit.toLocaleString('pt-BR')+' caracteres'
    counter.dataset.invalid=String(chars>limit)
    for(const b of buttons){
      b.disabled=locked||mode!=='visual'||!editor||!b.available()
      if(b.mark)b.setAttribute('aria-pressed',String(!!editor&&editor.isActive(b.mark,b.attrs)))
    }
    tabs.forEach(b=>{b.disabled=locked;b.setAttribute('aria-pressed',String(b.dataset.skillEditorMode===mode))})
    container.dispatchEvent(new CustomEvent('skill-editor-change'))
  }
  function destroyEditor(){editor?.destroy();editor=null;host.replaceChildren()}
  function mount(markdown,editable){
    destroyEditor()
    editor=new Editor({element:host,extensions:documentExtensions('Escreva as instruções da skill…'),
      content:markdown,contentType:'markdown',editable,
      editorProps:{attributes:{class:'ok-skill-prose',spellcheck:'true','aria-label':'Instruções da skill (visual)'}},
      onUpdate:refresh,onSelectionUpdate:refresh,onTransaction:refresh})
    richBaseline=JSON.stringify(editor.getJSON())
    const normalized=editor.getMarkdown()
    // Keep exact source, including unsupported Markdown constructs, until
    // an explicit visual conversion. Raw source remains editable at any time.
    parseFailed=normalized.trim()!==markdown.trim()
    note.textContent=parseFailed?'A representação visual pode normalizar a sintaxe. O Markdown original é preservado até você editar visualmente.':''
  }
  function show(next,force=false){
    if(locked&&!force)return false
    if(next===mode&&!force)return true
    const current=value()
    source.value=current
    mode=next
    host.hidden=next==='markdown';source.hidden=next!=='markdown';toolbar.hidden=next!=='visual'
    if(next==='markdown'){destroyEditor();note.textContent='Markdown original — este conteúdo é utilizado diretamente pela IA.'}
    else{
      try{
        mount(current,next==='visual'&&!locked)
        if(next==='visual'&&parseFailed){
          // A lossy conversion is never automatic. Require acknowledgement
          // before editing unsupported syntax; preview itself is read-only.
          editor.setEditable(false,false)
          note.textContent='Este Markdown possui diferenças na representação visual. Edite no modo Markdown para preservar a sintaxe ou autorize a conversão visual.'
          const accept=document.createElement('button');accept.type='button';accept.className='btn btn-secondary';accept.textContent='Autorizar edição visual'
          accept.onclick=()=>{if(locked)return;parseFailed=false;editor.setEditable(true,false);note.textContent='Edição visual autorizada. Alterações podem normalizar o Markdown.';refresh();editor.commands.focus()}
          note.append(' ',accept)
        }
      }catch{
        destroyEditor();mode='markdown';host.hidden=true;source.hidden=false;toolbar.hidden=true
        note.textContent='Não foi possível interpretar o conteúdo visualmente. O Markdown original foi preservado.'
      }
    }
    refresh();return mode===next
  }
  function action(label,icon,run,mark,attrs,can){
    const b=document.createElement('button');b.type='button';b.title=label;b.setAttribute('aria-label',label)
    if(icon){const glyph=document.createElement('i');glyph.dataset.lucide=icon;glyph.setAttribute('aria-hidden','true');b.append(glyph)}
    else b.textContent=label
    b.mark=mark;b.attrs=attrs;b.available=()=>!!editor?.isEditable&&(!can||can(editor))
    b.onmousedown=e=>e.preventDefault()
    b.onclick=()=>{if(b.disabled)return;run(editor);refresh()}
    toolbar.append(b);buttons.push(b)
  }
  const chain=(cmd,arg)=>ed=>ed.chain().focus()[cmd](arg).run()
  action('Desfazer','undo-2',chain('undo'),null,null,e=>e.can().undo())
  action('Refazer','redo-2',chain('redo'),null,null,e=>e.can().redo())
  action('Parágrafo','pilcrow',chain('setParagraph'),'paragraph')
  for(const level of [1,2,3])action('Título '+level,'heading-'+level,chain('toggleHeading',{level}),'heading',{level})
  action('Negrito','bold',chain('toggleBold'),'bold')
  action('Itálico','italic',chain('toggleItalic'),'italic')
  action('Tachado','strikethrough',chain('toggleStrike'),'strike')
  action('Código inline','code',chain('toggleCode'),'code')
  action('Lista com marcadores','list',chain('toggleBulletList'),'bulletList')
  action('Lista numerada','list-ordered',chain('toggleOrderedList'),'orderedList')
  action('Checklist','list-checks',chain('toggleTaskList'),'taskList')
  action('Citação','quote',chain('toggleBlockquote'),'blockquote')
  action('Bloco de código','file-code',chain('toggleCodeBlock'),'codeBlock')
  action('Divisor','minus',chain('setHorizontalRule'))
  action('Inserir tabela','table',chain('insertTable',{rows:3,cols:3,withHeaderRow:true}))
  for(const [label,icon,command] of [['Adicionar linha','plus','addRowAfter'],['Adicionar coluna','columns-2','addColumnAfter'],['Excluir tabela','trash-2','deleteTable']])action(label,icon,chain(command),null,null,e=>e.isActive('table'))
  action('Link','link',ed=>{
    const href=window.prompt('Endereço do link (https://, http:// ou mailto:)',ed.getAttributes('link').href||'')
    if(href===null)return
    if(!href.trim()){ed.chain().focus().extendMarkRange('link').unsetLink().run();return}
    if(!/^(https?:\/\/|mailto:)/i.test(href.trim())){note.textContent='Endereço de link inválido.';return}
    ed.chain().focus().extendMarkRange('link').setLink({href:href.trim()}).run()
  },'link')
  tabs.forEach(b=>b.onclick=()=>show(b.dataset.skillEditorMode))
  source.addEventListener('input',refresh)
  window.refreshLucideIcons?.()
  return {
    reset(markdown=''){original=markdown;source.value=markdown;locked=false;mode='markdown';show('visual',true)},
    value,
    insertVariable(token){if(locked)return;if(mode==='visual'&&editor?.isEditable){editor.chain().focus().insertContent({type:'text',text:token}).run();return;}show('markdown');source.setRangeText(token,source.selectionStart,source.selectionEnd,'end');source.focus();refresh()},
    dirty:()=>value()!==original,
    setLocked(state){locked=state;source.readOnly=state;editor?.setEditable(!state&&mode==='visual'&&!parseFailed,false);refresh()},
    close(){destroyEditor();source.value='';original='';mode='markdown';refresh()},
  }
}
