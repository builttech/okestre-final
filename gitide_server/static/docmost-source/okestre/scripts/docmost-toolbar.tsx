import {CalloutMenu} from '../vendor/docmost/apps/client/src/features/editor/components/callout/callout-menu';
import {ColumnsMenu} from '../vendor/docmost/apps/client/src/features/editor/components/columns/columns-menu';
import {MediaGroup} from '../vendor/docmost/apps/client/src/features/editor/components/fixed-toolbar/groups/media-group';
import {TableMenu} from '../vendor/docmost/apps/client/src/features/editor/components/table/table-menu';
import {IconColumns2,IconTable,IconMoodSmile,IconChevronDown,IconLink,IconSearch,IconInfoCircle,IconCalendar,IconTag,IconMath,IconCaretRight,IconFileText} from '@tabler/icons-react';
import {useEditorState} from '@tiptap/react';
import React,{useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {MantineProvider,ActionIcon,Menu,Tooltip,Modal,TextInput,Textarea,Select,Button,Group,Popover} from '@mantine/core';
import '@mantine/core/styles.css';
import {I18nextProvider} from 'react-i18next';
import i18next from 'i18next';
import {BlockTypeGroup} from '../vendor/docmost/apps/client/src/features/editor/components/fixed-toolbar/groups/block-type-group';
import {InlineMarksGroup} from '../vendor/docmost/apps/client/src/features/editor/components/fixed-toolbar/groups/inline-marks-group';
import {ListsGroup} from '../vendor/docmost/apps/client/src/features/editor/components/fixed-toolbar/groups/lists-group';
import {ColorGroup} from '../vendor/docmost/apps/client/src/features/editor/components/fixed-toolbar/groups/color-group';
import {AlignmentGroup} from '../vendor/docmost/apps/client/src/features/editor/components/fixed-toolbar/groups/alignment-group';
import {HistoryGroup} from '../vendor/docmost/apps/client/src/features/editor/components/fixed-toolbar/groups/history-group';
import {useToolbarState} from '../vendor/docmost/apps/client/src/features/editor/components/fixed-toolbar/use-toolbar-state';
import classes from '../vendor/docmost/apps/client/src/features/editor/components/fixed-toolbar/fixed-toolbar.module.css';
const language=i18next.createInstance();
language.init({lng:'pt',fallbackLng:'pt',initImmediate:false,resources:{pt:{translation:{'Normal text':'Texto','Text':'Texto','Heading 1':'Título 1','Heading 2':'Título 2','Heading 3':'Título 3','Quote':'Citação','Code block':'Bloco de código','Divider':'Divisor','Page break':'Quebra de página','Bold':'Negrito','Underline':'Sublinhado','Italic':'Itálico','More inline formatting':'Mais formatação','Strikethrough':'Tachado','Inline code':'Código inline','Subscript':'Subscrito','Superscript':'Sobrescrito','Increase indent':'Aumentar recuo','Decrease indent':'Reduzir recuo','Clear formatting':'Remover formatação','Bullet List':'Lista com marcadores','Numbered List':'Lista numerada','To-do List':'Checklist','Undo':'Desfazer','Redo':'Refazer','Text color':'Cor do texto','Highlight color':'Cor do realce','Remove color':'Remover cor','Text align':'Alinhamento','Align left':'Alinhar à esquerda','Align center':'Centralizar','Align right':'Alinhar à direita','Justify':'Justificar','Default':'Padrão','Blue':'Azul','Green':'Verde','Purple':'Roxo','Red':'Vermelho','Yellow':'Amarelo','Orange':'Laranja','Pink':'Rosa','Gray':'Cinza','Brown':'Marrom'}}}});
export const openWritingDialog=(editor,kind,pos,index)=>window.dispatchEvent(new CustomEvent('okestre-writing-dialog',{detail:{editor,kind,pos,index}}));
function Controls({editor}){const state=useToolbarState(editor);return <div className={classes.inner} onMouseDown={e=>{if(e.target.closest('button')&&!e.target.closest('[role=dialog]'))e.preventDefault()}}><BlockTypeGroup editor={editor}/><div className={classes.divider}/><InlineMarksGroup editor={editor} state={state}/><div className={classes.divider}/><ColorGroup editor={editor} state={state}/><div className={classes.divider}/><ListsGroup editor={editor} state={state}/><div className={classes.divider}/><AlignmentGroup editor={editor} state={state}/><div className={classes.divider}/><MediaGroup editor={editor}/><InsertControls editor={editor}/><div className={classes.divider}/><HistoryGroup editor={editor} state={state}/><WritingDialogs editor={editor}/></div>}
function App({editor}){const read=()=>document.documentElement.dataset.theme==='light'?'light':'dark';const [theme,setTheme]=useState(read);useEffect(()=>{const o=new MutationObserver(()=>setTheme(read()));o.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});return ()=>o.disconnect()},[]);return <MantineProvider forceColorScheme={theme} theme={{fontFamily:'var(--shell-font)',primaryColor:'gray',components:{Menu:{defaultProps:{width:244,offset:6,withinPortal:true,classNames:{dropdown:'ok-writing-menu',item:'ok-writing-menu-item',label:'ok-writing-menu-label'}}},Popover:{defaultProps:{offset:6,classNames:{dropdown:'ok-writing-popover'}}},Tooltip:{defaultProps:{openDelay:350,closeDelay:50}}}}}><I18nextProvider i18n={language}><Controls editor={editor}/><TableMenu editor={editor}/><CalloutMenu editor={editor}/><ColumnsMenu editor={editor}/></I18nextProvider></MantineProvider>}
language.addResourceBundle('pt','translation',{'Insert media':'Inserir mídia','Image':'Imagem','Video':'Vídeo','Audio':'Áudio','File attachment':'Anexar arquivo','Add left column':'Inserir coluna à esquerda','Add right column':'Inserir coluna à direita','Delete column':'Excluir coluna','Add row above':'Inserir linha acima','Add row below':'Inserir linha abaixo','Delete row':'Excluir linha','Toggle header row':'Alternar linha de cabeçalho','Toggle header column':'Alternar coluna de cabeçalho','Delete table':'Excluir tabela','Info':'Informação','Note':'Nota','Success':'Sucesso','Warning':'Aviso','Danger':'Atenção','Copy':'Copiar','Copied':'Copiado','Delete':'Excluir','Columns':'Colunas','Column count':'Quantidade de colunas','Equal columns':'Colunas iguais','Left sidebar':'Lateral esquerda','Right sidebar':'Lateral direita','Wide center':'Centro largo','Left wide':'Esquerda larga','Right wide':'Direita larga'},true,true);
export function mountOriginalToolbar(editor,host){const node=document.createElement('div');node.className='ok-docmost-original';node.dataset.fixedToolbar='true';node.setAttribute('role','toolbar');node.setAttribute('aria-label','Editor Docmost');host.prepend(node);createRoot(node).render(<App editor={editor}/>)}
function InsertControls({editor}){
 const state=useToolbarState(editor);
 const action=(label,Icon,fn,disabled=false)=><Tooltip label={label} withArrow><ActionIcon aria-label={label} variant="subtle" color="dark" {...(fn?{onClick:fn}:{})} disabled={disabled}><Icon size={16}/></ActionIcon></Tooltip>;
 return <>
 {action('Link',IconLink,()=>openWritingDialog(editor,'link'))}
 <Popover position="bottom" withArrow><Popover.Target>{action('Emoji',IconMoodSmile,null)}</Popover.Target><Popover.Dropdown><Group maw={240} gap={4}>{['😀','😊','👍','✅','⚠️','💡','🎯','🚀','📌','❤️','📄','🔍'].map(e=><ActionIcon key={e} variant="subtle" aria-label={'Inserir '+e} onClick={()=>editor.chain().focus().insertContent(e).run()}>{e}</ActionIcon>)}</Group></Popover.Dropdown></Popover>
 <Menu position="bottom-start"><Menu.Target>{action('Colunas',IconColumns2,null,!state?.canColumns)}</Menu.Target><Menu.Dropdown>{[2,3,4,5].map((n)=><Menu.Item key={n} onClick={()=>editor.chain().focus().insertColumns({layout:['two_equal','three_equal','four_equal','five_equal'][n-2]}).run()}>{n} colunas</Menu.Item>)}</Menu.Dropdown></Menu>
 {action('Tabela',IconTable,()=>editor.chain().focus().insertTable({rows:3,cols:3,withHeaderRow:true}).run(),!state?.canTable)}
 <Menu position="bottom-start"><Menu.Target>{action('Inserir bloco',IconChevronDown,null)}</Menu.Target><Menu.Dropdown>
 <Menu.Label>Blocos</Menu.Label>
 {['info','note','success','warning','danger'].map((type,i)=><Menu.Item key={type} leftSection={<IconInfoCircle size={16}/>} onClick={()=>editor.chain().focus().setCallout({type}).run()}>{['Informação','Nota','Sucesso','Aviso','Atenção'][i]}</Menu.Item>)}
 <Menu.Item leftSection={<IconCaretRight size={16}/>} onClick={()=>editor.chain().focus().setDetails().run()}>Recolhível</Menu.Item>
 <Menu.Item onClick={()=>editor.chain().focus().insertTabs().run()}>Abas</Menu.Item>
 <Menu.Item leftSection={<IconTag size={16}/>} onClick={()=>openWritingDialog(editor,'status')}>Status</Menu.Item>
 <Menu.Item leftSection={<IconCalendar size={16}/>} onClick={()=>openWritingDialog(editor,'date')}>Data</Menu.Item>
 <Menu.Item leftSection={<IconMath size={16}/>} onClick={()=>openWritingDialog(editor,'mathBlock')}>Fórmula em bloco</Menu.Item>
 <Menu.Item leftSection={<IconMath size={16}/>} onClick={()=>openWritingDialog(editor,'mathInline')}>Fórmula inline</Menu.Item>
 <Menu.Item onClick={()=>editor.chain().focus().addFootnote().run()}>Nota de rodapé</Menu.Item>
 <Menu.Divider/><Menu.Item leftSection={<IconSearch size={16}/>} onClick={()=>openWritingDialog(editor,'search')}>Buscar e substituir</Menu.Item>
 <Menu.Item component="a" href="/static/docmost-source/index.html" target="_blank" leftSection={<IconFileText size={16}/>}>Sobre o editor Docmost</Menu.Item>
 </Menu.Dropdown></Menu>
 </>
}
function WritingDialogs({editor}){
 const [form,setForm]=useState(null);const [error,setError]=useState('');
 const update=(key,value)=>setForm(f=>({...f,[key]:value}));
 useEffect(()=>{const open=e=>{if(e.detail.editor!==editor||!editor.isEditable)return;const {kind,pos,index}=e.detail;const node=typeof pos==='number'?editor.state.doc.nodeAt(pos):null;setError('');setForm({kind,pos,index,doc:editor.state.doc,context:window.okestreDocuments?.documentKey,from:editor.state.selection.from,to:editor.state.selection.to,text:kind==='tab'?node?.child(index)?.firstChild?.textContent||'':node?.attrs.text||'',alt:node?.attrs.alt||'',width:node?.attrs.width||'',color:node?.attrs.color||'blue',date:node?.attrs.date||new Date().toLocaleDateString('en-CA'),url:editor.getAttributes('link').href||'',find:'',replace:''})};window.addEventListener('okestre-writing-dialog',open);return ()=>window.removeEventListener('okestre-writing-dialog',open)},[editor]);
 const close=()=>{editor.commands.setSearchTerms([]);setForm(null)};
 const apply=()=>{
  if(!editor.isEditable||window.okestreDocuments?.documentKey!==form.context||editor.state.doc!==form.doc){setError('O documento mudou. Feche e reabra esta edição.');return}
  if(form.kind==='tab'){editor.commands.renameTab(form.index,form.text,form.pos);close();return}
  if(form.kind==='link'){
   const href=form.url.trim();if(href&&!/^(https?:\/\/|mailto:)/i.test(href)){setError('Use um endereço https://, http:// ou mailto:.');return}
   const c=editor.chain().focus().setTextSelection({from:form.from,to:form.to}).extendMarkRange('link');(href?c.setLink({href}):c.unsetLink()).run();close();return
  }
  const attrs=form.kind==='image'?{alt:form.alt,...(Number(form.width)>0?{width:Number(form.width),height:null}:{})}:form.kind==='date'?{date:form.date}:form.kind==='status'?{text:form.text,color:form.color}:{text:form.text};
  if(form.kind==='date'&&!/^\d{4}-\d{2}-\d{2}$/.test(form.date)){setError('Informe uma data válida.');return}
  if(typeof form.pos==='number')editor.view.dispatch(editor.state.tr.setNodeMarkup(form.pos,undefined,{...editor.state.doc.nodeAt(form.pos).attrs,...attrs}));
  else editor.chain().focus().setTextSelection({from:form.from,to:form.to}).insertContent({type:form.kind,attrs}).run();close();
 };
 const labels={tab:'Editar aba',image:'Editar imagem',status:'Status',date:'Data',mathBlock:'Fórmula em bloco',mathInline:'Fórmula inline',link:'Editar link',search:'Buscar e substituir'};
 return <Modal closeButtonProps={{'aria-label':'Fechar'}} opened={!!form} onClose={close} title={labels[form?.kind]||'Editar'} centered zIndex={11000}>
 {form?.kind==='search'?<><TextInput label="Buscar no documento" value={form.find} onChange={e=>{update('find',e.target.value);editor.commands.setSearchTerms(e.target.value?[e.target.value]:[])}}/><TextInput label="Substituir por" value={form.replace} onChange={e=>{update('replace',e.target.value);editor.commands.setReplaceTerm(e.target.value)}}/><Group mt="md"><Button onClick={()=>editor.commands.nextSearchResult()}>Próximo</Button><Button onClick={()=>editor.commands.replace()}>Substituir</Button><Button onClick={()=>editor.commands.replaceAll()}>Substituir todos</Button></Group></>:
 <>{form?.kind==='image'?<><TextInput label="Texto alternativo" value={form.alt} onChange={e=>update('alt',e.target.value)}/><TextInput type="number" min={80} max={3000} label="Largura da imagem" value={form.width} onChange={e=>update('width',e.target.value)}/></>:form?.kind==='date'?<TextInput type="date" label="Data" value={form.date} onChange={e=>update('date',e.target.value)}/>:form?.kind==='link'?<TextInput label="Endereço do link" value={form.url} onChange={e=>update('url',e.target.value)}/>:<Textarea label={form?.kind==='tab'?'Nome da aba':form?.kind==='status'?'Texto do status':'Fórmula LaTeX'} value={form?.text||''} onChange={e=>update('text',e.target.value)}/>}
 {form?.kind==='status'&&<Select label="Cor do status" value={form.color} onChange={v=>update('color',v)} data={['gray','blue','green','yellow','red','purple'].map((value,i)=>({value,label:['Cinza','Azul','Verde','Amarelo','Vermelho','Roxo'][i]}))}/>}
 {form?.kind==='tab'&&<Group mt="md">{[['Duplicar aba','duplicateTab'],['Excluir aba','deleteTab']].map(([label,cmd])=><Button key={cmd} variant="subtle" onClick={()=>{if(window.okestreDocuments?.documentKey!==form.context||editor.state.doc!==form.doc){setError('O documento mudou. Reabra a edição.');return}editor.commands[cmd](form.index,form.pos);close()}}>{label}</Button>)}</Group>}
 {error&&<p role="alert">{error}</p>}<Group justify="end" mt="md"><Button variant="subtle" onClick={close}>Cancelar</Button><Button onClick={apply}>Aplicar</Button></Group></>}
 </Modal>
}
