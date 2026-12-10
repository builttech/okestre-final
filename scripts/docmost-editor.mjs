import Footnotes from '../vendor/docmost/packages/editor-ext/src/lib/footnotes/footnotes.ts'
import Footnote from '../vendor/docmost/packages/editor-ext/src/lib/footnotes/footnote.ts'
import FootnoteReference from '../vendor/docmost/packages/editor-ext/src/lib/footnotes/reference.ts'
import {Tabs} from '../vendor/docmost/packages/editor-ext/src/lib/tabs/tabs.ts'
import {Tab} from '../vendor/docmost/packages/editor-ext/src/lib/tabs/tab.ts'
import {TabLabel} from '../vendor/docmost/packages/editor-ext/src/lib/tabs/tab-label.ts'
import {TabPanel} from '../vendor/docmost/packages/editor-ext/src/lib/tabs/tab-panel.ts'
import {getShownTabIndex} from '../vendor/docmost/packages/editor-ext/src/lib/tabs/tabs-state.ts'
import {TiptapVideo} from '../vendor/docmost/packages/editor-ext/src/lib/video/video.ts'
import {TiptapAudio} from '../vendor/docmost/packages/editor-ext/src/lib/audio/audio.ts'
import {TiptapPdf} from '../vendor/docmost/packages/editor-ext/src/lib/pdf/pdf.ts'
import {bindDocumentUploads} from './docmost-uploads.ts'
import {mountOriginalToolbar,openWritingDialog} from './docmost-toolbar.tsx'
// Okestre adapter. The imported implementations remain verbatim Docmost source.
// See vendor/docmost/UPSTREAM.json and vendor/docmost/LICENSE (AGPL-3.0).
import { Callout } from '../vendor/docmost/packages/editor-ext/src/lib/callout/callout.ts'
import { Details } from '../vendor/docmost/packages/editor-ext/src/lib/details/details.ts'
import { DetailsContent } from '../vendor/docmost/packages/editor-ext/src/lib/details/details-content.ts'
import { DetailsSummary } from '../vendor/docmost/packages/editor-ext/src/lib/details/details-summary.ts'
import { Columns } from '../vendor/docmost/packages/editor-ext/src/lib/columns/columns.ts'
import { Column } from '../vendor/docmost/packages/editor-ext/src/lib/columns/column.ts'
import { SearchAndReplace } from '../vendor/docmost/packages/editor-ext/src/lib/search-and-replace/search-and-replace.ts'
import { PageBreak } from '../vendor/docmost/packages/editor-ext/src/lib/page-break/page-break.ts'
import { Indent } from '../vendor/docmost/packages/editor-ext/src/lib/indent.ts'
import { Status } from '../vendor/docmost/packages/editor-ext/src/lib/status.ts'
import { DateNode,formatDateLabel } from '../vendor/docmost/packages/editor-ext/src/lib/date.ts'
import { TiptapImage } from '../vendor/docmost/packages/editor-ext/src/lib/image/image.ts'
import { Attachment } from '../vendor/docmost/packages/editor-ext/src/lib/attachment/attachment.ts'
import { MathBlock } from '../vendor/docmost/packages/editor-ext/src/lib/math/math-block.ts'
import { MathInline } from '../vendor/docmost/packages/editor-ext/src/lib/math/math-inline.ts'
import { TableCell } from '../vendor/docmost/packages/editor-ext/src/lib/table/cell.ts'
import { TableHeader } from '../vendor/docmost/packages/editor-ext/src/lib/table/header.ts'
import { Color } from '../vendor/docmost/packages/editor-ext/src/lib/text-color.ts'
import { Highlight } from '../vendor/docmost/packages/editor-ext/src/lib/highlight.ts'
import TextAlign from '@tiptap/extension-text-align'
import { TextStyle } from '@tiptap/extension-text-style'
import Subscript from '@tiptap/extension-subscript'
import Superscript from '@tiptap/extension-superscript'
import Typography from '@tiptap/extension-typography'
import katex from 'katex'

// Docmost's React views depend on its workspace services. Native DOM views keep
// the original schemas/commands while using Okestre's existing editor lifecycle.
const staticView=ext=>ext.extend({addNodeView(){return null}})
const NativeImage=TiptapImage.extend({addNodeView(){
 const parent=this.parent?.()
 return props=>{
  const view=parent(props);let url='',blob='',abort
  const load=node=>{
   const src=node.attrs.src||'';if(src===url)return;url=src;abort?.abort();if(blob)URL.revokeObjectURL(blob);blob=''
   if(!src.startsWith('/api/projects/'))return
   const image=view.dom.querySelector('img');if(image)image.removeAttribute('src')
   abort=new AbortController()
   fetch(src,{headers:window.getHeaders?.()||{},signal:abort.signal}).then(r=>{if(!r.ok)throw Error('Imagem indisponível');return r.blob()}).then(data=>{if(url!==src)return;blob=URL.createObjectURL(data);if(image)image.src=blob}).catch(()=>{if(image)image.alt='Imagem indisponível — confira a conexão'})
  }
  view.dom.addEventListener('dblclick',()=>{if(props.editor.isEditable)openWritingDialog(props.editor,'image',props.getPos())});
  load(props.node);const update=view.update?.bind(view),destroy=view.destroy?.bind(view)
  view.update=(node,...rest)=>{const ok=update?update(node,...rest):node.type===props.node.type;if(ok){if(node.attrs.src===url&&blob){const img=view.dom.querySelector('img');if(img)img.src=blob}else load(node)}return ok};view.destroy=()=>{abort?.abort();if(blob)URL.revokeObjectURL(blob);destroy?.()};return view
 }
}})
const NativeAttachment=Attachment.extend({addNodeView(){return ({node})=>{
 const dom=document.createElement('div');dom.dataset.type='attachment';const a=document.createElement('a');dom.append(a)
 const draw=n=>{a.textContent=n.attrs.name||'Arquivo';a.href=n.attrs.url;a.rel='noopener noreferrer';a.target='_blank'};draw(node)
 a.onclick=async event=>{if(!node.attrs.url.startsWith('/api/projects/'))return;event.preventDefault();try{const r=await fetch(node.attrs.url,{headers:window.getHeaders?.()||{}});if(!r.ok)throw Error();const url=URL.createObjectURL(await r.blob());const link=document.createElement('a');link.href=url;link.download=node.attrs.name||'arquivo';link.click();setTimeout(()=>URL.revokeObjectURL(url),30000)}catch{a.textContent='Não foi possível baixar. Clique para tentar novamente.'}}
 return {dom,update(next){if(next.type!==node.type)return false;node=next;draw(node);return true}}
}}})
const mathView=ext=>ext.extend({addNodeView(){return ({node,getPos,editor})=>{
 const dom=document.createElement(node.type.name==='mathInline'?'span':'div');dom.dataset.type=node.type.name
 const draw=n=>katex.render(n.attrs.text||'\\text{Fórmula}',dom,{throwOnError:false,trust:false,displayMode:n.type.name==='mathBlock'})
 draw(node);dom.title='Duplo clique para editar a fórmula'
 dom.addEventListener('dblclick',()=>{if(editor.isEditable)openWritingDialog(editor,node.type.name,getPos())})
 return {dom,update(next){if(next.type!==node.type)return false;node=next;draw(node);return true}}
}}})

const NativeTabs=Tabs.extend({addNodeView(){return ({node,getPos,editor,innerDecorations})=>{
 const dom=document.createElement('div');dom.dataset.type='tabs';const strip=document.createElement('div');strip.dataset.tabStrip='';strip.contentEditable='false';strip.className='ok-document-tabs';const contentDOM=document.createElement('div');dom.append(strip,contentDOM);
 const draw=()=>{strip.replaceChildren();const active=getShownTabIndex(node,innerDecorations);node.forEach((tab,offset,index)=>{const b=document.createElement('button');b.type='button';b.textContent=tab.firstChild?.textContent||'Aba';b.setAttribute('aria-selected',String(active===index));b.onclick=()=>editor.commands.setActiveTab(index,getPos());b.ondblclick=()=>{if(!editor.isEditable)return;const input=document.createElement('input');input.value=tab.firstChild?.textContent||'';input.setAttribute('aria-label','Nome da aba');b.replaceWith(input);input.focus();const finish=()=>editor.commands.renameTab(index,input.value,getPos());input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();finish()}if(e.key==='Escape')draw()};input.onblur=finish};strip.append(b);if(editor.isEditable){const options=document.createElement('button');options.type='button';options.textContent='⌄';options.setAttribute('aria-label','Opções da aba '+(tab.firstChild?.textContent||String(index+1)));options.onclick=()=>openWritingDialog(editor,'tab',getPos(),index);strip.append(options)}});if(editor.isEditable){const add=document.createElement('button');add.type='button';add.textContent='+';add.setAttribute('aria-label','Adicionar aba');add.onclick=()=>editor.commands.addTab(getPos());strip.append(add)}};draw();
 return {dom,contentDOM,update(next,decs,inner){if(next.type!==node.type)return false;node=next;innerDecorations=inner;draw();return true},stopEvent:e=>strip.contains(e.target),ignoreMutation:m=>strip.contains(m.target)}
}}})

const nativeMedia=ext=>ext.extend({addNodeView(){return ({node})=>{
 const dom=document.createElement('div');dom.dataset.type=node.type.name;
 const media=document.createElement(node.type.name==='pdf'?'iframe':node.type.name);media.title=node.attrs.name||'Mídia';media.setAttribute('controls','');dom.append(media);
 let blob='',abort;const load=()=>{abort?.abort();if(blob)URL.revokeObjectURL(blob);const src=node.attrs.src||'';if(!src.startsWith('/api/projects/')){media.src=src;return}abort=new AbortController();fetch(src,{headers:window.getHeaders?.()||{},signal:abort.signal}).then(r=>{if(!r.ok)throw Error();return r.blob()}).then(data=>{blob=URL.createObjectURL(data);media.src=blob}).catch(()=>{media.title='Não foi possível carregar a mídia'})};load();
 return {dom,update(next){if(next.type!==node.type)return false;const changed=next.attrs.src!==node.attrs.src;node=next;if(changed)load();return true},destroy(){abort?.abort();if(blob)URL.revokeObjectURL(blob)}}
}}})

const editableInline=ext=>ext.extend({addNodeView(){return ({node,getPos,editor})=>{
 const dom=document.createElement('span');dom.dataset.type=node.type.name;dom.title='Duplo clique para editar';
 const draw=()=>{dom.textContent=node.type.name==='date'?formatDateLabel(node.attrs.date,'pt-BR'):node.attrs.text||'Status';dom.dataset.color=node.attrs.color||'gray'};draw();
 dom.ondblclick=()=>{if(editor.isEditable)openWritingDialog(editor,node.type.name,getPos())};
 return {dom,update(next){if(next.type!==node.type)return false;node=next;draw();return true}}
}}})

export function docmostExtensions(){return [
 Footnotes,Footnote,FootnoteReference,NativeTabs,Tab,TabLabel,TabPanel,staticView(Callout),Details,DetailsSummary,DetailsContent,Columns,Column,
 SearchAndReplace,PageBreak,Indent,editableInline(Status),editableInline(DateNode).configure({locale:()=> 'pt-BR'}),
 NativeImage.configure({resize:{enabled:true,directions:['bottom-right'],minWidth:80,minHeight:40,alwaysPreserveAspectRatio:true,className:{handle:'ok-media-resize',wrapper:'ok-media-wrapper'}}}),
 nativeMedia(TiptapVideo),nativeMedia(TiptapAudio),nativeMedia(TiptapPdf),NativeAttachment,mathView(MathBlock),mathView(MathInline),
 TextStyle,Color,TextAlign.configure({types:['heading','paragraph']}),Subscript,Superscript,Typography,
 Highlight.configure({multicolor:true})
]}
// Keep the existing table node names and Markdown parser; use Docmost cell attributes.
export const docmostTableCells=[TableCell.extend({content:'block+'}),TableHeader.extend({content:'block+'})]

export function docmostBlocks(){return [
 ['Informação','ⓘ','Bloco de destaque',c=>c.setCallout({type:'info'})],
 ['Aviso','!','Bloco de atenção',c=>c.setCallout({type:'warning'})],
 ['Sucesso','✓','Bloco de confirmação',c=>c.setCallout({type:'success'})],
 ['Recolhível','▸','Título com conteúdo expansível',c=>c.setDetails()],
 ['Duas colunas','▥','Conteúdo lado a lado',c=>c.insertColumns({layout:'two_equal'})],
 ['Três colunas','▥','Conteúdo em três colunas',c=>c.insertColumns({layout:'three_equal'})],
 ['Quebra de página','↵','Separar páginas na impressão',c=>c.setPageBreak()],
 ['Status','●','Etiqueta de situação',c=>c.command(({editor})=>{queueMicrotask(()=>openWritingDialog(editor,'status'));return true})],
 ['Data','◷','Inserir uma data',c=>c.command(({editor})=>{queueMicrotask(()=>openWritingDialog(editor,'date'));return true})],
 ['Fórmula','∑','Equação em LaTeX',c=>c.command(({editor})=>{queueMicrotask(()=>openWritingDialog(editor,'mathBlock'));return true})]
]}

export function mountDocmostTools(editor,host,button,{upload,report}){
 const tools=document.createElement('div');tools.className='ok-docmost-tools';
 bindDocumentUploads(editor,upload,report);mountOriginalToolbar(editor,tools);host.prepend(tools);return tools
}

// AI receives a readable projection; rich JSON remains the saved source of truth.
export function docmostContext(editor){
 const known=new Set(['callout','details','detailsSummary','detailsContent','columns','column','pageBreak','status','date','image','attachment','mathBlock','mathInline','video','audio','pdf','tabs','tab','tabLabel','tabPanel','footnotes','footnote','footnoteReference'])
 const plain=n=>n.type==='text'?n.text||'':n.type==='image'?`![${n.attrs?.alt||'Imagem'}](${n.attrs?.src||''})`:['video','audio','pdf'].includes(n.type)?`[${n.attrs?.name||n.type}](${n.attrs?.src||''})`:n.type==='attachment'?`[${n.attrs?.name||'Arquivo'}](${n.attrs?.url||''})`:['status','mathBlock','mathInline'].includes(n.type)?n.attrs?.text||'':n.type==='date'?n.attrs?.date||'':(n.content||[]).map(plain).join(n.type==='paragraph'||n.type==='heading'?'':'\n')
 const contains=n=>known.has(n.type)||(n.content||[]).some(contains)
 return contains(editor.getJSON())?plain(editor.getJSON()):editor.getMarkdown()
}
