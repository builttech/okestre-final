import { flushNow } from './code/mutation/mutation-queue';
import { flushSaveNow, hasUnsavedChanges } from './backend/autosave';
import { getProjectId } from './backend/project-id';
import { commitActiveTextEdit } from './canvas/text-edit-committer';
import { getDefaultStore } from 'jotai';
import { leftPanelAtom, codeEditorOpenAtom, type LeftPanelId } from './code/stores/left-panel-store';
import { isViewerMode } from './code/stores/viewer-mode-store';
import './okestre-chrome.css';
import { projectFS, MAIN_BRANCH_ID } from './code/project/project-fs';
import type { buildSourceExport } from './code/project/source-export';
import { createLatestSync } from './okestre-source-sync.mjs';

declare global { interface Window { __OKESTRE_BUILDER__: {parentOrigin:string;canvas:string;preview:string;projectName:string}; } }
const parentOrigin = window.__OKESTRE_BUILDER__.parentOrigin;
const store = getDefaultStore();
const panels = new Set(['vibe','insert','layers','pages-layers','library','presets','media','locale','cms','branches','code']);
const publishPanel = () => window.parent.postMessage({type:'okestre:builder-panel',panel:store.get(codeEditorOpenAtom)?'code':store.get(leftPanelAtom)},parentOrigin);
store.sub(leftPanelAtom,publishPanel);
store.sub(codeEditorOpenAtom,publishPanel);
// Host owns editor appearance; the project canvas has an independent preview mode.
const root = document.documentElement;
const shellTokens = ['--shell-bg','--shell-panel','--shell-hover','--shell-active','--shell-border','--shell-text','--shell-muted','--shell-font'] as const;
function applyHostTheme(theme: unknown, tokens?: unknown) {
  const mode = theme === 'light' ? 'light' : 'dark';
  root.dataset.okestreTheme = mode;
  root.classList.toggle('dark', mode === 'dark');
  if (tokens && typeof tokens === 'object') {
    const values = tokens as Record<string, unknown>;
    for (const name of shellTokens) {
      const value = values[name];
      if (typeof value === 'string' && value.length > 0 && value.length < 512) root.style.setProperty(name, value);
    }
    if (shellTokens.every(name => root.style.getPropertyValue(name))) root.dataset.okestrePalette = 'true';
  }
}
root.dataset.okestreCanvasTheme = root.classList.contains('dark') ? 'dark' : 'light';
applyHostTheme(new URLSearchParams(location.search).get('okestreTheme'));
// The embedded workspace opens directly; onboarding belongs to the host product.
localStorage.setItem('revyme-onboarding-completed','true');
let sourceTimer: ReturnType<typeof setTimeout>;
let exportWorker: Worker | null = null;
let exportId = 0;
function exportSource(files: Record<string,string>): Promise<Awaited<ReturnType<typeof buildSourceExport>>> {
  return new Promise((resolve,reject) => {
    const worker = exportWorker ??= new Worker(new URL('./okestre-source-export-worker.ts', import.meta.url), {type:'module'});
    const id = ++exportId;
    const clean = () => { clearTimeout(timer); worker.removeEventListener('message',receive); worker.removeEventListener('error',failed); };
    const failed = () => { clean(); worker.terminate(); exportWorker=null; reject(new Error('Falha ao preparar a sincronização. Suas alterações continuam no Builder.')); };
    const receive = (event: MessageEvent) => { if(event.data.id!==id)return; clean(); event.data.error ? reject(new Error(event.data.error)) : resolve(event.data.built); };
    const timer = setTimeout(failed,120000);
    worker.addEventListener('message',receive); worker.addEventListener('error',failed);
    worker.postMessage({id,files,name:window.__OKESTRE_BUILDER__.projectName,runtimeRange:typeof __REVYME_RUNTIME_RANGE__==='string'?__REVYME_RUNTIME_RANGE__:'latest'});
  });
}
let lastSynced: Map<string,string> | null = null;
const sourceRequests = new Map<string,{resolve:()=>void;reject:(error:Error)=>void;timer:ReturnType<typeof setTimeout>}>();
window.addEventListener('message',event=>{
  if(event.source!==window.parent||event.origin!==parentOrigin||event.data?.type!=='okestre:builder-source-result')return;
  const pending=sourceRequests.get(event.data.id);if(!pending)return;
  clearTimeout(pending.timer);sourceRequests.delete(event.data.id);
  event.data.ok?pending.resolve():pending.reject(new Error(event.data.error));
});
const sourceSync = createLatestSync(async()=>{
    const files=projectFS.readBranchFiles(MAIN_BRANCH_ID,{shared:true});
    if(!files?.size||getProjectId()==='local')return;
    const snapshot = new Map(files);
    if(lastSynced && snapshot.size===lastSynced.size && [...snapshot].every(([path,value])=>lastSynced!.get(path)===value))return;
    const built=await exportSource(Object.fromEntries(snapshot));
    if(built.failed.length)throw new Error('Não foi possível obter todos os componentes do front-end. Tente novamente.');
    const folderMetadata: unknown = JSON.parse(snapshot.get('_meta/page-folders.json') || '[]');
    if (!Array.isArray(folderMetadata) || folderMetadata.some(dir => typeof dir !== 'string' || !dir.startsWith('app/'))) {
      throw new Error('A estrutura de pastas do Builder é inválida.');
    }
    await new Promise<void>((resolve,reject)=>{
      const id=crypto.randomUUID();
      const timer=setTimeout(()=>{sourceRequests.delete(id);reject(new Error('O front-end não confirmou o salvamento.'));},20000);
      sourceRequests.set(id,{resolve,reject,timer});
      window.parent.postMessage({type:'okestre:builder-source',id,files:built.files,assets:built.assets,directories:folderMetadata},parentOrigin);
    });
    lastSynced=snapshot;
});
function syncSource() { clearTimeout(sourceTimer); return sourceSync.flush(); }
function scheduleSource() {
  clearTimeout(sourceTimer);
  sourceTimer=setTimeout(()=>syncSource().catch(error=>{
    window.parent.postMessage({type:'okestre:builder-save-status',ok:false,error:error.message},parentOrigin);
    sourceTimer=setTimeout(scheduleSource,5000);
  }),2500);
}
projectFS.subscribe(()=>{ sourceSync.changed(); scheduleSource(); });

async function save() {
  await commitActiveTextEdit();
  await flushNow();
  const result=await flushSaveNow();
  if(result.ok)await syncSource();
  return result;
}
window.addEventListener('keydown', async event => {
  if ((event.ctrlKey||event.metaKey) && event.altKey && event.key.toLowerCase()==='n') {
    event.preventDefault();event.stopImmediatePropagation();return;
  }
  if ((event.ctrlKey||event.metaKey) && event.key.toLowerCase()==='s') {
    event.preventDefault();event.stopImmediatePropagation();
    try {
      const result=await save();
      window.parent.postMessage({type:'okestre:builder-save-status',...result},parentOrigin);
    } catch { window.parent.postMessage({type:'okestre:builder-save-status',ok:false,error:'Não foi possível salvar o projeto.'},parentOrigin); }
  }
},true);
window.addEventListener('message', async event => {
  if (event.source !== window.parent || event.origin !== parentOrigin || event.data?.type !== 'okestre:builder-command') return;
  const {id, action} = event.data;
  if (typeof id !== 'string' || !['save','status','panel','theme'].includes(action)) return;
  try {
    if (action==='panel') {
      const panel=event.data.panel;
      if(!panels.has(panel))throw new Error('Invalid panel');
      if(isViewerMode()&&!['layers','pages-layers','library','code'].includes(panel))throw new Error('Read only');
      await commitActiveTextEdit();
      if(panel==='code')store.set(codeEditorOpenAtom,true);
      else {store.set(codeEditorOpenAtom,false);store.set(leftPanelAtom,panel as LeftPanelId);}
      publishPanel();
    }
    if(action==='theme')applyHostTheme(event.data.theme,event.data.tokens);
    let saved = {ok:true} as {ok:boolean;error?:string};
    if (action === 'save' && getProjectId() !== 'local') {
      saved = await save();
    }
    window.parent.postMessage({type:'okestre:builder-result',id,...saved,dirty:hasUnsavedChanges()||sourceSync.dirty()},parentOrigin);
  } catch (error) {
    window.parent.postMessage({type:'okestre:builder-result',id,ok:false,error:error instanceof Error?error.message:'Não foi possível salvar.'},parentOrigin);
  }
});
window.parent.postMessage({type:'okestre:builder-ready'},parentOrigin);
publishPanel();
