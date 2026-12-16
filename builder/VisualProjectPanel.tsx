import {useState} from 'react';
import {useAtomValue} from 'jotai';
import Modal from '@/design-system/Modal';
import Button from '@/design-system/Button';
import DomainContractsTool from '@/editor/tools/DomainContractsTool';
import {projectFS,projectVersionAtom} from '@/code/project/project-fs';
import {saveStatusAtom} from '@/backend/save-store';
import {flushSaveNow} from '@/backend/autosave';
import {flushPendingEditorEdits} from '@/editor/flush-pending-edits';
import {commitActiveTextEdit} from '@/canvas/text-edit-committer';
import {flushNow} from '@/code/mutation/mutation-queue';
import {undo,redo} from '@/code/mutation/history';
import {parseVisualConfig,inspectVisualProject,VISUAL_ACTIONS_PATH,type VisualAction,type ConfigurationIssue} from '@/code/project/visual-project';
import {saveVisualConfig} from '@/code/project/visual-project-store';

export default function VisualProjectPanel(){
 const [open,setOpen]=useState(false),[draft,setDraft]=useState<VisualAction|null>(null),[base,setBase]=useState<string|null>(null);
 const [editingId,setEditingId]=useState<string|null>(null);
 const [error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[issues,setIssues]=useState<ConfigurationIssue[]|null>(null);
 useAtomValue(projectVersionAtom);const status=useAtomValue(saveStatusAtom);
 const raw=projectFS.readFile(VISUAL_ACTIONS_PATH);let actions:VisualAction[]=[];let configError='';
 try{actions=parseVisualConfig(raw).actions;}catch(e){configError=(e as Error).message;}
 const run=async(work:()=>void|Promise<void>)=>{if(busy)return;setBusy(true);setError('');setNotice('');try{await work();}catch(e){setError((e as Error).message);}finally{setBusy(false);}};
 const persist=async()=>{await commitActiveTextEdit();flushPendingEditorEdits();flushNow();const outcome=await flushSaveNow();if(!outcome.ok)throw Error(outcome.error);};
 const commit=()=>run(async()=>{
  if(!draft)return;
  const existing=parseVisualConfig(base).actions;
  if(existing.some(a=>a.id===draft.id&&a.id!==editingId))throw Error('Este nome já existe. Exclua a ação anterior ou escolha outro nome.');
  saveVisualConfig({version:1,actions:editingId?existing.map(a=>a.id===editingId?draft:a):[...existing,draft]},base);setDraft(null);await persist();setNotice('Ação salva no projeto.');setIssues(null);
 });
 const close=()=>{if(busy)return;if(draft&&!window.confirm('Descartar a ação ainda não salva?'))return;setOpen(false);setDraft(null);};
 const inputClass='w-full rounded border border-[var(--border-light)] bg-[var(--bg-primary)] p-2';
 return <>
  <Button size="sm" onClick={()=>{setOpen(true);setError('');setNotice('');}}>Configurar projeto</Button>
  <Modal isOpen={open} onClose={close} title="Configurar projeto" width={650}>
   <div className="p-4 flex flex-col gap-3 text-xs max-h-[75vh] overflow-auto" data-visual-project-panel>
    <div className="flex gap-2 items-center"><span role="status">{{saved:'Salvo',saving:'Salvando…',unsaved:'Alterações pendentes',error:'Falha ao salvar',conflict:'Conflito de versões'}[status]}</span>
     <button type="button" disabled={busy} onClick={()=>run(async()=>{await persist();setNotice('Projeto salvo.');})}>Salvar projeto</button>
     <button type="button" disabled={busy||!!draft} onClick={()=>run(()=>{flushPendingEditorEdits();flushNow();undo();setIssues(null);})}>Desfazer</button>
     <button type="button" disabled={busy||!!draft} onClick={()=>run(()=>{flushPendingEditorEdits();flushNow();redo();setIssues(null);})}>Refazer</button>
    </div>
    <DomainContractsTool />
    <h3 className="font-semibold">Ações HTTP</h3>
    <p>Configure a ação aqui e selecione-a em Ação do sistema no elemento. Os endpoints usam a API indicada por NEXT_PUBLIC_API_BASE_URL na implantação, ou a mesma origem quando não definida. Credenciais privadas não pertencem ao frontend.</p>
    {configError&&<p role="alert">{configError}</p>}
    {actions.map(action=><div key={action.id} className="flex justify-between gap-2"><span>{action.id} · {action.method} {action.path}</span><button type="button" disabled={busy||!!draft} aria-label={'Editar ação '+action.id} onClick={()=>{setBase(raw);setEditingId(action.id);setDraft({...action});setError('');}}>Editar</button><button type="button" disabled={busy||!!draft} aria-label={'Excluir ação '+action.id} onClick={()=>run(async()=>{if(!window.confirm('Excluir esta ação? Elementos vinculados precisarão de outra ação.'))return;saveVisualConfig({version:1,actions:actions.filter(a=>a.id!==action.id)},raw);await persist();setIssues(null);})}>Excluir</button></div>)}
    {!draft?<button type="button" disabled={!!configError||busy} onClick={()=>{setBase(raw);setEditingId(null);setDraft({id:'',method:'POST',path:'',body:'json'});setError('');}}>Criar ação HTTP</button>:<fieldset disabled={busy} className="flex flex-col gap-2">
     <label>Nome da ação<input aria-label="Nome da ação" disabled={!!editingId} className={inputClass} value={draft.id} onChange={e=>setDraft({...draft,id:e.target.value})}/></label>
     <label>Método<select aria-label="Método da ação" className={inputClass} value={draft.method} onChange={e=>setDraft({...draft,method:e.target.value as VisualAction['method'],body:e.target.value==='GET'?'none':draft.body})}>{['GET','POST','PUT','PATCH','DELETE'].map(v=><option key={v}>{v}</option>)}</select></label>
     <label>Endpoint<input aria-label="Endpoint da ação" className={inputClass} placeholder="/customers" value={draft.path} onChange={e=>setDraft({...draft,path:e.target.value})}/></label>
     <label>Enviar<select aria-label="Dados da ação" className={inputClass} value={draft.body} onChange={e=>setDraft({...draft,body:e.target.value as VisualAction['body']})}><option value="none">Sem corpo</option>{draft.method!=='GET'&&<><option value="json">Campos JSON</option><option value="form">Arquivos e campos</option></>}</select></label>
     <div className="flex gap-3"><button type="button" onClick={commit}>Salvar ação</button><button type="button" onClick={()=>setDraft(null)}>Cancelar ação</button></div>
    </fieldset>}
    <button type="button" disabled={busy} onClick={()=>run(async()=>{await commitActiveTextEdit();flushPendingEditorEdits();flushNow();setIssues(inspectVisualProject(Object.fromEntries(projectFS.getSnapshot())));})}>Verificar configurações</button>
    {issues&&<section aria-label="Diagnósticos de configuração">{issues.length?issues.map((issue,i)=><div key={i} role="alert" className="border-t py-2"><strong>{issue.message}</strong><p>{issue.path} · Corrigir em: {issue.tool}</p></div>):<p role="status">Nenhuma pendência detectada nas configurações verificadas. A validação de produção é uma etapa separada.</p>}</section>}
    {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
   </div>
  </Modal>
 </>;
}
