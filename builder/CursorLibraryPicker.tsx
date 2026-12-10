import {useMemo,useState,useRef} from 'react';
import {useAtomValue} from 'jotai';
import {ControlActionRow,ControlLabel} from '../../controls';
import ToolPopup from '../../ui/ToolPopup';
import {ELEMENT_ICON_MAP} from '@/shared/insert-items/element-icons';
import {projectFS,listBuiltInCodeComponents,installBuiltInCodeComponent} from '@/code/project/project-fs';
import {activeFilePathAtom} from '@/code/project/active-file-store';
import {stableCodeAtom} from '@/code/stores/store';
import {modifyProjectFile} from '@/code/project/modify-file';
import {ensureLayoutFile} from '@/code/generation/metadata-gen';
import {buildLibraryCursorHost,CURSOR_LIBRARY_HOST,ensureLibraryCursorHostInLayout,isLibraryCursor,readLibraryCursor,setLibraryCursorInCode,readCursorSettings,writeCursorSettings} from '@/code/generation/cursor-library-gen';
import {expediteStableAtomSync} from '@/canvas/hooks/useStableAtomSync';
import {flushNow} from '@/code/mutation/mutation-queue';
import {toast} from 'sonner';
import {CursorLibraryCustomize} from './CursorLibraryCustomize';
import {activeComponentVariantAtom} from '@/code/stores/viewport-store';
import {parseVariantConfig} from '@/code/variants/variant-config';
import {readCursorPresets,cursorControls,CURSOR_PRESETS_FILE,type CursorSettings} from '@/code/generation/cursor-library-settings';

export function CursorLibraryPicker({nodeId,onClose,onApplied,anchorRef}:{nodeId:string;onClose:()=>void;onApplied?:()=>void;anchorRef:React.RefObject<HTMLDivElement|null>}){
 const file=useAtomValue(activeFilePathAtom);
 const code=useAtomValue(stableCodeAtom);
 const selected=useMemo(()=>readLibraryCursor(code,nodeId),[code,nodeId]);
 const [search,setSearch]=useState(''),[tab,setTab]=useState<'builtin'|'saved'>('builtin');
 const active=useAtomValue(activeComponentVariantAtom);
 const primary=parseVariantConfig(code).find(v=>v.isPrimary)?.name??'default';
 const variant=active&&active!==primary?active:null;
 const presets=useMemo(()=>readCursorPresets(projectFS.readFile(CURSOR_PRESETS_FILE)),[]);
 const items=useMemo(()=>listBuiltInCodeComponents().filter(c=>isLibraryCursor(c.tag)),[]);
 const filtered=items.filter(c=>c.label.toLowerCase().includes(search.trim().toLowerCase()));
 const apply=(tag:string,settings?:CursorSettings)=>{
  flushNow();
  const source=projectFS.readFile(file);
  if(!source||file==='app/layout.tsx'){toast.error('Select an editable canvas element.');return;}
  if(settings&&variant&&readLibraryCursor(source,nodeId)!==tag){toast.error('Select this cursor type on the primary variant before applying a custom preset here.');return;}
  const edit=(c:string)=>{
   const assigned=setLibraryCursorInCode(c,nodeId,tag);
   if(!settings)return assigned;
   const defaults=Object.fromEntries(Object.entries(cursorControls(tag)).map(([k,d])=>[k,d.default]));
   const values={...defaults,...settings};
   const base=variant?{...defaults,...readCursorSettings(assigned,nodeId,tag).base}:defaults;
   const diff=Object.fromEntries(Object.entries(values).filter(([k,v])=>v!==base[k])) as CursorSettings;
   return writeCursorSettings(assigned,nodeId,tag,variant,diff);
  };
  const next=edit(source);
  if(next===source){onClose();return;}
  const oldHost=projectFS.readFile(CURSOR_LIBRARY_HOST);
  const host=buildLibraryCursorHost(oldHost,tag);
  const oldLayout=projectFS.readFile('app/layout.tsx');
  const layout=ensureLibraryCursorHostInLayout(oldLayout??ensureLayoutFile());
  if(!host||!layout.includes('<OkestreCursorLibraryHost')){toast.error('Unable to prepare cursor library runtime.');return;}
  expediteStableAtomSync();
  if(installBuiltInCodeComponent(projectFS,tag)===null){toast.error('Cursor preset unavailable.');return;}
  if(oldHost!==host)projectFS.writeFile(CURSOR_LIBRARY_HOST,host);
  if(oldLayout!==layout){
   if(oldLayout==null)projectFS.writeFile('app/layout.tsx',layout);
   else if(modifyProjectFile('app/layout.tsx',()=>layout,{preserveImports:true})===null){toast.error('Unable to mount cursor library.');return;}
  }
  const updated=modifyProjectFile(file,edit,{preserveImports:true});
  if(updated===null){toast.error('Unable to apply cursor.');return;}
  onApplied?.();onClose();
 };
 return <ToolPopup isOpen={true} onClose={onClose} title="Cursor Library" anchorRef={anchorRef} width={300}>
  <div className="flex flex-col gap-2 p-2">
   <input aria-label="Search cursor library" placeholder="Search cursors..." value={search} onChange={e=>setSearch(e.target.value)} className="w-full h-8 px-2 text-xs bg-[var(--control-bg)] border border-[var(--border-light)] rounded text-[var(--text-primary)] outline-none" />
   <div className="flex gap-1 text-xs"><button type="button" aria-pressed={tab==='builtin'} className="flex-1 rounded border border-[var(--border-light)] p-1.5" onClick={()=>setTab('builtin')}>Built-in Presets</button><button type="button" aria-pressed={tab==='saved'} className="flex-1 rounded border border-[var(--border-light)] p-1.5" onClick={()=>setTab('saved')}>My Presets ({presets.length})</button></div>
   {tab==='builtin'?<div className="grid grid-cols-2 gap-1.5 max-h-[min(420px,55vh)] overflow-y-auto" role="group" aria-label="Cursor library presets">
    {filtered.map(c=>{const Icon=ELEMENT_ICON_MAP['effect'+c.tag];return <button key={c.tag} type="button" aria-label={c.label} aria-pressed={selected===c.tag} onClick={()=>apply(c.tag)} className={'flex flex-col items-center gap-1 p-2 rounded border text-xs text-[var(--text-primary)] bg-[var(--control-bg)] hover:bg-[var(--bg-hover)] '+(selected===c.tag?'border-[var(--accent)]':'border-[var(--border-light)]')}>
      <span className="w-full h-12 flex justify-center items-center overflow-hidden pointer-events-none">{Icon&&<Icon/>}</span><span>{c.label}</span>
    </button>;})}
    {!filtered.length&&<span className="col-span-2 text-xs text-[var(--text-secondary)]">No matching cursors</span>}
   </div>:<div role="group" aria-label="My cursor presets" className="grid grid-cols-2 gap-1.5 max-h-[min(420px,55vh)] overflow-y-auto">
   {presets.filter(p=>p.name.toLowerCase().includes(search.trim().toLowerCase())).map(p=>{const Icon=ELEMENT_ICON_MAP['effect'+p.tag];return <button key={p.id} type="button" aria-label={p.name} onClick={()=>apply(p.tag,p.settings)} className="flex flex-col gap-1 items-center p-2 rounded border border-[var(--border-light)] text-xs"><span className="h-12 w-full overflow-hidden pointer-events-none">{Icon&&<Icon/>}</span><span>{p.name}</span><span className="text-[10px] text-[var(--text-secondary)]">{items.find(c=>c.tag===p.tag)?.label}</span></button>;})}
   {!presets.filter(p=>p.name.toLowerCase().includes(search.trim().toLowerCase())).length&&<span className="col-span-2 text-xs text-[var(--text-secondary)]">No saved presets. Customize a cursor and save it as a preset.</span>}
   </div>}
  </div>
 </ToolPopup>;
}
export function CursorLibraryRow({nodeId,tag}:{nodeId:string;tag:string|null}){
 const file=useAtomValue(activeFilePathAtom);
 const anchor=useRef<HTMLDivElement>(null),[open,setOpen]=useState(false),[customize,setCustomize]=useState(false);
 const variant=useAtomValue(activeComponentVariantAtom);
 const label=useMemo(()=>listBuiltInCodeComponents().find(c=>c.tag===tag)?.label??tag,[tag]);
 return <><div ref={anchor} className="flex items-center justify-between gap-1 w-full">
  <ControlLabel label="Library" property="" plain/>
  <ControlActionRow onClick={()=>setOpen(true)}><span className="truncate flex-1">{label??'Choose cursor'}</span></ControlActionRow>
  {tag&&<button type="button" title="Customize cursor" aria-label="Customize cursor" className="shrink-0 px-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)]" onClick={()=>setCustomize(true)}><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="3" fill="var(--control-bg)"/><circle cx="15" cy="17" r="3" fill="var(--control-bg)"/></svg></button>}
  {tag&&<button type="button" title="Remove library cursor" aria-label="Remove library cursor" className="shrink-0 text-[var(--text-secondary)] hover:text-[var(--text-primary)] px-1" onClick={()=>{expediteStableAtomSync();modifyProjectFile(file,c=>setLibraryCursorInCode(c,nodeId,null),{preserveImports:true});}}>×</button>}
 </div>{open&&<CursorLibraryPicker nodeId={nodeId} anchorRef={anchor} onClose={()=>setOpen(false)}/>}{customize&&tag&&<CursorLibraryCustomize key={tag+':'+(variant??'base')} nodeId={nodeId} tag={tag} anchorRef={anchor} onClose={()=>setCustomize(false)}/>}</>;
}
