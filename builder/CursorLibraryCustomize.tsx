import React,{useEffect,useMemo,useRef,useState} from 'react';
import {useAtomValue} from 'jotai';
import ToolPopup from '../../ui/ToolPopup';
import {compileCodeComponent} from '@/canvas/code-component-runtime';
import {activeFilePathAtom} from '@/code/project/active-file-store';
import {stableCodeAtom} from '@/code/stores/store';
import {activeComponentVariantAtom} from '@/code/stores/viewport-store';
import {parseVariantConfig} from '@/code/variants/variant-config';
import {projectFS} from '@/code/project/project-fs';
import {modifyProjectFile} from '@/code/project/modify-file';
import {expediteStableAtomSync} from '@/canvas/hooks/useStableAtomSync';
import {flushNow} from '@/code/mutation/mutation-queue';
import {toast} from 'sonner';
import {buildLibraryCursorHost,CURSOR_LIBRARY_HOST,readCursorSettings,writeCursorSettings} from '@/code/generation/cursor-library-gen';
import {cursorControls,cursorTemplates,normalizeCursorSettings,readCursorPresets,CURSOR_PRESETS_FILE,type CursorSettings,type SavedCursorPreset} from '@/code/generation/cursor-library-settings';
import type {ComponentControlDef} from '@/code/components/controls-parser';

const inputClass='w-full min-w-0 h-7 rounded border border-[var(--border-light)] bg-[var(--control-bg)] px-2 text-xs text-[var(--text-primary)]';
const buttonClass='rounded border border-[var(--border-light)] px-2 py-1.5 text-xs hover:bg-[var(--bg-hover)]';
function Control({name,def,value,onChange}:{name:string;def:ComponentControlDef;value:unknown;onChange:(v:string|number|boolean)=>void}){
 const label=def.label||name;
 return <label className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] gap-2 items-center text-xs">
  <span className="truncate" title={label}>{label}</span>
  {def.type==='toggle'?<input type="checkbox" aria-label={label} checked={value===true} onChange={e=>onChange(e.target.checked)}/>
   :def.type==='select'?<select className={inputClass} aria-label={label} value={String(value??'')} onChange={e=>onChange(e.target.value)}>{def.options?.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select>
   :['number','slider'].includes(def.type)?<div className="flex items-center gap-1 min-w-0"><input className={inputClass} type="number" aria-label={label} min={def.min} max={def.max} step={def.step??1} value={String(value??'')} onChange={e=>{const n=e.target.valueAsNumber;if(Number.isFinite(n))onChange(n);}}/>{def.unit&&<span>{def.unit}</span>}</div>
   :def.type==='color'?<div className="flex items-center gap-1 min-w-0"><input type="color" aria-label={label+' picker'} className="w-6 h-7 shrink-0" value={/^#[0-9a-f]{6}$/i.test(String(value))?String(value):'#888888'} onChange={e=>onChange(e.target.value)}/><input className={inputClass} aria-label={label} value={String(value??'')} onChange={e=>onChange(e.target.value)} placeholder="#hex or var(--token)"/></div>
   :<input className={inputClass} aria-label={label} value={String(value??'')} onChange={e=>onChange(e.target.value)} placeholder={def.type==='upload'?'Image URL':def.placeholder}/>}
 </label>;
}
function LiveSample({tag,settings}:{tag:string;settings:CursorSettings}){
 const ref=useRef<HTMLDivElement>(null);
 const [run,setRun]=useState(false);
 const [props,setProps]=useState<CursorSettings>({});
 const compiled=useMemo(()=>{
  if(!run)return null;
  // Canvas compilation deliberately strips global pointer listeners. This opt-in
  // sample uses only the immutable built-in templates (never project-authored
  // code) and only runs while the explicit Test cursor button is enabled.
  try{
   const source=cursorTemplates[tag].replace(/\b(window|document)\.(addEventListener|removeEventListener)\(/g,'$1["$2"](');
   return compileCodeComponent(source,tag,{previewMode:true});
  }catch{return null;}
 },[tag,run]);
 useEffect(()=>{
  const result=normalizeCursorSettings(tag,settings);
  delete result.bindingScope;
  for(const [k,v] of Object.entries(result)){
   if(typeof v==='string'&&v.startsWith('var(--')&&v.endsWith(')')){
    const resolved=ref.current?getComputedStyle(ref.current).getPropertyValue(v.slice(4,-1)).trim():'';
    if(resolved&&CSS.supports('color',resolved)&&!/[<>;"'&]/.test(resolved))result[k]=resolved;else delete result[k];
   }
  }
  if(tag==='DesignCursor'&&typeof result.labelText==='string')result.labelText=result.labelText.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  setProps(result);
 },[tag,settings]);
 const Sample=compiled;
 return <div className="flex flex-col gap-1">
  <div ref={ref} className="relative h-24 rounded border border-[var(--border-light)] bg-[var(--control-bg)] overflow-hidden flex items-center justify-center" data-testid="cursor-customize-preview">
   {run&&Sample&&settings.enabled!==false?<Sample {...props} {...(tag.startsWith('Okestre')?{scope:'region',hideNative:false}:{})} style={{position:'absolute',inset:0,width:'100%',height:'100%'}}/>:<span className="text-xs text-[var(--text-secondary)]">{run&&!Sample?'Preview unavailable':settings.enabled===false?'Cursor disabled':'Interactive preview'}</span>}
  </div>
  <button className={buttonClass} type="button" onClick={()=>setRun(v=>!v)}>{run?'Stop preview':'Test cursor'}</button>
 </div>;
}
export function CursorLibraryCustomize({nodeId,tag,onClose,anchorRef}:{nodeId:string;tag:string;onClose:()=>void;anchorRef:React.RefObject<HTMLDivElement|null>}){
 const file=useAtomValue(activeFilePathAtom),code=useAtomValue(stableCodeAtom);
 const active=useAtomValue(activeComponentVariantAtom);
 const primary=parseVariantConfig(code).find(v=>v.isPrimary)?.name??'default';
 const variant=active&&active!==primary?active:null;
 const schema=useMemo(()=>cursorControls(tag),[tag]);
 const defaults=useMemo(()=>Object.fromEntries(Object.entries(schema).filter(([,d])=>['string','number','boolean'].includes(typeof d.default)).map(([k,d])=>[k,d.default])) as CursorSettings,[schema]);
 const persisted=useMemo(()=>readCursorSettings(code,nodeId,tag),[code,nodeId,tag]);
 const inherited=useMemo(()=>({...defaults,...persisted.base}),[defaults,persisted]);
 const [draft,setDraft]=useState<CursorSettings>(()=>({...inherited,...(variant?persisted.overrides[variant]:{})}));
 const [presets,setPresets]=useState(()=>readCursorPresets(projectFS.readFile(CURSOR_PRESETS_FILE)));
 const [presetId,setPresetId]=useState(''),[name,setName]=useState('');
 const hasOverride=!!variant&&Object.hasOwn(persisted.overrides,variant);
 const selected=presets.find(p=>p.id===presetId);
 const writePresets=(items:SavedCursorPreset[])=>{projectFS.writeFile(CURSOR_PRESETS_FILE,JSON.stringify(items,null,2));setPresets(items);};
 const cleaned=useMemo(()=>normalizeCursorSettings(tag,draft),[tag,draft]);
 const validate=()=>Object.keys(cleaned).length===Object.keys(draft).length;
 const apply=(reset=false)=>{
  flushNow();
  const source=projectFS.readFile(file);
  if(!source){toast.error('Element is no longer available.');return;}
  if(!reset&&!validate()){toast.error('Check invalid colors or property values.');return;}
  const latest=readCursorSettings(source,nodeId,tag);
  const base={...defaults,...latest.base};
  const diff=Object.fromEntries(Object.entries(cleaned).filter(([k,v])=>v!==(variant?base[k]:defaults[k])));
  const next=writeCursorSettings(source,nodeId,tag,variant,reset?null:diff);
  if(next===source&&!reset&&variant&&Object.keys(diff).length&&!Object.hasOwn(latest.overrides,variant)){toast.error('No active variant binding found for this element.');return;}
  const oldHost=projectFS.readFile(CURSOR_LIBRARY_HOST),host=buildLibraryCursorHost(oldHost,tag);
  if(!host||!oldHost){toast.error('Cursor runtime is missing. Reapply the library cursor.');return;}
  if(host!==oldHost)projectFS.writeFile(CURSOR_LIBRARY_HOST,host);
  expediteStableAtomSync();
  if(next!==source&&modifyProjectFile(file,c=>writeCursorSettings(c,nodeId,tag,variant,reset?null:diff),{preserveImports:true})===null){toast.error('Unable to save cursor settings.');return;}
  onClose();
 };
 const savePreset=(update=false)=>{
  if(!name.trim()||!validate()){toast.error('Enter a preset name and valid settings.');return;}
  if(!update&&presets.length>=200){toast.error('Preset limit reached.');return;}
  const item={id:update&&selected?selected.id:crypto.randomUUID(),name:name.trim().slice(0,80),tag,settings:cleaned};
  writePresets(update&&selected?presets.map(p=>p.id===item.id?item:p):[...presets,item]);setPresetId(item.id);toast.success('Cursor preset saved');
 };
 const sections=Object.entries(schema).reduce<Record<string,[string,ComponentControlDef][]>>((out,p)=>{
  const [k,d]=p;
  const group=['enabled','hideNative','bindingScope','zIndex'].includes(k)?'Behavior':d.type==='color'||/size|stroke|opacity|blur|glow|thickness|radius|color/i.test(k)?'Appearance':/speed|follow|stiffness|damping|mass|tension|wave|decay|dissipation|force/i.test(k)?'Motion':'Preset properties';
  (out[group]??=[]).push(p);return out;
 },{});
 return <ToolPopup isOpen={true} onClose={onClose} title="Customize Cursor" anchorRef={anchorRef} width={340}>
  <div className="flex flex-col gap-2 p-2 max-h-[min(650px,75vh)] overflow-y-auto text-[var(--text-primary)]" data-testid="cursor-customize-panel">
   <span className="text-xs font-medium">{tag.replace(/^Okestre/,'').replace(/([a-z])([A-Z])/g,'$1 $2')}</span>
   <span className="text-[11px] text-[var(--text-secondary)]">{variant?(hasOverride?'Variant Override · '+variant:'Inherit from Primary · '+variant):'Base configuration'}</span>
   <LiveSample tag={tag} settings={cleaned}/>
   <div className="text-[11px] text-[var(--text-secondary)]">Colors accept CSS theme tokens, e.g. var(--color-text).</div>
   {['Appearance','Motion','Preset properties','Behavior'].map(group=>sections[group]?.length?<section key={group} className="flex flex-col gap-2 border-t border-[var(--border-light)] pt-2"><span className="text-xs font-medium">{group}</span>{sections[group].map(([k,d])=><Control key={k} name={k} def={d} value={draft[k]??d.default} onChange={v=>setDraft(s=>({...s,[k]:v}))}/>)}</section>:null)}
   <section className="border-t border-[var(--border-light)] pt-2 flex flex-col gap-2">
    <span className="text-xs font-medium">My Presets</span>
    <select className={inputClass} aria-label="Saved cursor preset" value={presetId} onChange={e=>{const p=presets.find(p=>p.id===e.target.value);setPresetId(e.target.value);if(p){setDraft({...defaults,...p.settings});setName(p.name);}else setName('');}}>
     <option value="">Choose a saved preset</option>{presets.filter(p=>p.tag===tag).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
    </select>
    <input className={inputClass} aria-label="Cursor preset name" value={name} maxLength={80} onChange={e=>setName(e.target.value)} placeholder="Preset name"/>
    <div className="flex flex-wrap gap-1"><button className={buttonClass} onClick={()=>savePreset()} type="button">{selected?'Duplicate preset':'Save as preset'}</button>{selected&&<><button className={buttonClass} onClick={()=>savePreset(true)} type="button">Update preset</button><button className={buttonClass} type="button" onClick={()=>{writePresets(presets.filter(p=>p.id!==selected.id));setPresetId('');setName('');}}>Remove preset</button></>}</div>
   </section>
   <div className="flex flex-wrap gap-1 border-t border-[var(--border-light)] pt-2">
    <button className={buttonClass} type="button" onClick={()=>setDraft({...defaults})}>Reset to default</button>
    {variant&&<button className={buttonClass} type="button" onClick={()=>apply(true)}>Reset override</button>}
    <button type="button" className={buttonClass+' ml-auto bg-[var(--accent)] text-[var(--accent-fg)]'} onClick={()=>apply()}>Apply</button>
   </div>
  </div>
 </ToolPopup>;
}
