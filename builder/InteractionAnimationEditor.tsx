import {useEffect,useRef,useState,useMemo} from 'react';
import {animate} from 'framer-motion';
import {ToolRow,ToolInput,ToolSelect} from '@/editor/controls';
import TransitionPanel from '@/editor/tools/AnimationTool/TransitionPanel';
import {EDGE_PRESETS,EDGE_EFFECTS,EDGE_OVERRIDE_FIELDS,EDGE_TEXT_PRESETS,selectEdgeTextPreset,CONTENT_TRANSITIONS,CONTENT_TARGETS,DIFF_TARGETS,defaultEdgeAnimation,edgePlayback,type EdgeAnimation,type EdgePreset,type EdgeTrack,type EdgeTargetMode,type EdgePlaybackMode,type LayerMatching,type ContentTransition,type EdgeTextSplit} from '@/code/variants/interaction-animation';

import {useAtomValue} from 'jotai';
import {activeFilePathAtom} from '@/code/project/active-file-store';
import {codeAtom} from '@/code/stores/store';
import {projectFS} from '@/code/project/project-fs';
import {makeEdgeTextUnits} from '@/code/variants/interaction-content-runtime';
import {parseConnections} from '@/code/variants/connection-config';
import {parseVariantConfig} from '@/code/variants/variant-config';
import {ANY_VARIANT,MULTI_PREFIX,multiFrom,fromIds,connectionKey,resolveConnectionAnimation} from '@/code/variants/interaction-reuse';
import {edgeLayers,type EdgeLayer} from '@/code/variants/interaction-animation-codegen';

const modes:[EdgeTargetMode,string][]=[['component','Entire Component'],['trigger','Trigger Element'],['element','Specific Element / Frame / Component'],['multiple','Multiple Elements'],['children','Children'],['descendants','All Descendants'],['changed-content','Changed Content'],['changed-elements','Changed Elements'],['changed-styles','Changed Styles'],['entering','Entering Elements'],['exiting','Exiting Content'],['shared','Shared Elements'],['unmatched','Unmatched Content']];
const playbackOptions:[EdgePlaybackMode,string][]=[['parallel','Parallel'],['sequence','Sequence'],['stagger','Stagger'],['reverse-stagger','Reverse Stagger'],['custom','Custom Timing']];
export function InteractionFromControl({value,onChange,variants,to}:{value:string;onChange:(v:string)=>void;variants:{value:string;label:string}[];to:string}){
 const multi=value.startsWith(MULTI_PREFIX),ids=fromIds(value);
 return <div className="flex flex-col gap-1 min-w-0 w-full"><ToolSelect ariaLabel="Interaction origin" value={multi?MULTI_PREFIX:value} onChange={v=>onChange(v===MULTI_PREFIX?multiFrom(variants.filter(x=>x.value!==to).map(x=>x.value)):v)} options={[...variants,{value:ANY_VARIANT,label:'Any Variant'},{value:MULTI_PREFIX,label:'Multiple Variants'}]}/>
 {multi&&<div className="max-h-28 overflow-auto flex flex-col gap-1">{variants.filter(v=>v.value!==to).map(v=><label key={v.value} className="flex gap-1 items-center text-xs"><input type="checkbox" checked={ids.includes(v.value)} onChange={()=>onChange(multiFrom(ids.includes(v.value)?ids.filter(id=>id!==v.value):[...ids,v.value]))}/>{v.label}</label>)}</div>}
 </div>;
}
export default function InteractionAnimationEditor({value:stored,onChange:save,excludeKey}:{value?:EdgeAnimation;onChange:(a:EdgeAnimation|undefined)=>void;excludeKey?:string}){
 const file=useAtomValue(activeFilePathAtom),liveCode=useAtomValue(codeAtom);
 const layers=useMemo(()=>edgeLayers(projectFS.readFile(file)??''),[file,liveCode]);
 const sourceCode=projectFS.readFile(file)??'';
 const all=parseConnections(sourceCode);
 const primary=parseVariantConfig(sourceCode).find(v=>v.isPrimary)?.name??'default';
 const sources=all.filter(c=>c.animation&&!c.animation.reuse&&connectionKey(c)!==excludeKey);
 const source=all.find(c=>connectionKey(c)===stored?.reuse&&c.animation&&!c.animation.reuse);
 const value=resolveConnectionAnimation(stored,all);
 const linked=!!stored?.reuse,overriding=!!stored?.override;
 const onChange=(next:EdgeAnimation|undefined)=>{
  if(!linked||!next){save(next);return;}
  const fields=new Set(stored?.overrideFields??[]);
  for(const key of EDGE_OVERRIDE_FIELDS)if(JSON.stringify((next as any)[key])!==JSON.stringify((value as any)?.[key]))fields.add(key);
  save({...next,reuse:stored!.reuse,override:true,overrideFields:[...fields]});
 };
 const choose=(key:string)=>{
  if(key==='custom'){save(value?{...value,reuse:undefined,override:undefined,overrideFields:undefined}:undefined);return;}
  const c=sources.find(c=>connectionKey(c)===key);if(c?.animation)save({...c.animation,reuse:key});
 };
 const [selected,setSelected]=useState(0);
 const tracks=value?[value,...(value.tracks??[])]:[];
 const current=Math.min(selected,Math.max(0,tracks.length-1));
 const update=(track:EdgeTrack|undefined)=>{
  if(!track){if(current===0)onChange(undefined);return;}
  if(!value){onChange(track);return;}
  if(current===0)onChange({...value,...track,target:track.target});
  else onChange({...value,tracks:(value.tracks??[]).map((t,i)=>i===current-1?track:t)});
 };
 const remove=()=>{
  if(!value||current===0)return;
  onChange({...value,tracks:(value.tracks??[]).filter((_,i)=>i!==current-1)});setSelected(current-1);
 };
 const add=()=>{
  if(!value||tracks.length>=16)return;
  const next:EdgeTrack={...defaultEdgeAnimation('fade'),target:layers[1]?{mode:'element',ids:[layers[1].id]}:{mode:'trigger'}};
  onChange({...value,tracks:[...(value.tracks??[]),next]});setSelected(tracks.length);
 };
 const label=(t:EdgeTrack)=>{const target=t.target;return EDGE_PRESETS.find(p=>p[0]===t.preset)?.[1]+' · '+(target?.ids?.map(id=>layers.find(l=>l.id===id)?.label??'Missing layer').join(', ')||modes.find(m=>m[0]===(target?.mode??'component'))?.[1]);};
 return <div className="flex flex-col gap-2" data-testid="interaction-animation-editor">
  <ToolRow label="Animation Source"><ToolSelect ariaLabel="Animation source" value={stored?.reuse??'custom'} options={[{value:'custom',label:'Custom'},...sources.map(c=>({value:connectionKey(c),label:(c.from===primary?'Inherit from Primary · ':'Reuse Interaction · ')+c.from+' → '+c.to+' · '+c.trigger})),...(linked&&!source?[{value:stored!.reuse!,label:'Missing source (saved fallback)'}]:[])]} onChange={choose}/></ToolRow>
  {linked&&<div className="flex flex-col gap-1 text-xs"><span className="text-[var(--text-secondary)]">{source?'Linked to original animation. Changes propagate automatically.':'Original animation missing; using saved fallback.'}</span><label className="flex gap-2 items-center"><input type="checkbox" aria-label="Override shared animation" checked={overriding} onChange={e=>{if(value)save({...value,reuse:stored!.reuse,override:e.target.checked,overrideFields:[]});}}/>Override settings</label>{overriding&&<button type="button" className="text-left text-xs" onClick={()=>{if(source?.animation)save({...source.animation,reuse:stored!.reuse,override:true,overrideFields:[]});}}>Reset overrides</button>}</div>}
  {(!linked||overriding)&&<>
  {value&&<div className="flex flex-col gap-2 border-t border-[var(--border-default)] pt-2">
    <div className="flex items-center justify-between"><span className="text-xs font-medium">Animations ({tracks.length})</span><button type="button" disabled={tracks.length>=16} className="text-xs text-[var(--accent-secondary)] disabled:opacity-40" onClick={add}>+ Add Animation</button></div>
    {tracks.length>1&&<><div className="flex flex-col gap-1 max-h-36 overflow-auto">{tracks.map((t,i)=><div key={i} className="flex gap-1"><button type="button" aria-pressed={current===i} aria-label={'Edit animation '+(i+1)} className={'flex-1 text-left text-xs truncate rounded px-2 py-1 '+(current===i?'bg-[var(--accent-secondary)] text-white':'bg-[var(--grid-line)]')} onClick={()=>setSelected(i)}>{i+1}. {label(t)}</button>{i===current&&i>0&&<button type="button" className="px-2" aria-label="Remove animation" onClick={remove}>×</button>}</div>)}</div>
    <ToolRow label="Playback"><ToolSelect ariaLabel="Animation playback" value={value.playback??'parallel'} options={playbackOptions.map(([value,label])=>({value,label}))} onChange={p=>onChange({...value,playback:p as EdgePlaybackMode})}/></ToolRow></>}
    {['stagger','reverse-stagger'].includes(value.playback??'')&&<ToolRow label="Stagger"><ToolInput ariaLabel="Animation stagger" value={String(value.stagger??.1)} onChange={v=>onChange({...value,stagger:Math.max(0,Math.min(5,Number(v)||0))})} step={.05} chevronLabel="s"/></ToolRow>}
  </div>}
  <TrackEditor key={current} value={tracks[current]} onChange={update} layers={layers} primary={current===0}/>
  {value&&tracks.length===1&&(['multiple','children','descendants'].includes(value.target?.mode??'')||DIFF_TARGETS.includes(value.target?.mode??'component'))&&<><ToolRow label="Playback"><ToolSelect ariaLabel="Animation playback" value={value.playback??'parallel'} options={playbackOptions.map(([value,label])=>({value,label}))} onChange={p=>onChange({...value,playback:p as EdgePlaybackMode})}/></ToolRow></>}
 </>}
 </div>;
}
function TrackEditor({value,onChange,layers,primary}:{value?:EdgeTrack;onChange:(a:EdgeTrack|undefined)=>void;layers:EdgeLayer[];primary:boolean}){
 const sample=useRef<HTMLDivElement>(null),stop=useRef<()=>void>(()=>{});
 const [add,setAdd]=useState('');
 const [search,setSearch]=useState('');
 const scope=value?.target?.mode??'component';
 const contentScope=CONTENT_TARGETS.includes(scope);
 const textScope=value?.preset==='text'||value?.contentTransition==='text-preset';
 const diffScope=DIFF_TARGETS.includes(scope);
 const selectedIds=value?.target?.ids??[];
 const children=layers.slice(1);
 const matching=children.filter(l=>l.label.toLowerCase().includes(search.toLowerCase())||l.id.toLowerCase().includes(search.toLowerCase()));
 const setScope=(mode:EdgeTargetMode)=>{if(!value)return;const local=mode!=='component';const content=CONTENT_TARGETS.includes(mode);const preset=content?'smart':textScope?'text':local&&['smart','instant'].includes(value.preset)?'fade':value.preset;onChange({...value,preset,contentTransition:content?(textScope?'text-preset':value.contentTransition??'crossfade'):undefined,target:local?{mode,...(['element','multiple'].includes(mode)?{ids:[children[0]?.id].filter(Boolean)}:{}),...((DIFF_TARGETS.includes(mode)||['element','multiple'].includes(mode))?{matching:value.target?.matching??'automatic'}:{})}:undefined});};
 useEffect(()=>()=>stop.current(),[]);
 const change=(patch:Partial<EdgeTrack>)=>{if(value)onChange({...value,...patch});};
 const play=()=>{
  stop.current();
  if(!value||!sample.current)return;
  const el=sample.current,p= edgePlayback(value);
  if(!p||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const animations:Animation[]=[];
  if(p.text){
   const units=makeEdgeTextUnits(el,p.text);if(!units)return;
   const players:{stop:()=>void}[]=[];let remaining=units.units.length;
   const cleanup=()=>{animations.forEach(a=>a.cancel());units.hide.cancel();units.host.remove();};
   stop.current=()=>{players.forEach(p=>p.stop());cleanup();};
   try{units.units.forEach((unit,i)=>{const a=unit.animate(p.text!.frames,{duration:1000,fill:'both'});a.pause();a.currentTime=0;animations.push(a);players.push(animate(0,1,{...p.timing,delay:Number(p.timing.delay??0)+(p.text!.split==='full'?0:i*p.text!.stagger),onUpdate:t=>{a.currentTime=Math.max(0,Math.min(1,t))*1000;},onComplete:()=>{if(--remaining===0)cleanup();}}));});}catch{stop.current();}
   return;
  }
  const frames=p.frames.length?p.frames:[{transform:'translateX(-32px) scale(.8)',filter:'opacity(.5)'},{transform:'translateX(0px) scale(1)',filter:'opacity(1)'}];
  if(value.preset==='instant'||value.transition.type==='instant'||(contentScope&&value.contentTransition==='instant'))return;
  const a=el.animate(frames,{duration:1000,fill:'both'});a.pause();a.currentTime=0;animations.push(a);
  const player=animate(0,1,{...p.timing,onUpdate:t=>{a.currentTime=Math.max(0,Math.min(1,t))*1000;},onComplete:()=>a.cancel()});
  stop.current=()=>{player.stop();animations.forEach(a=>a.cancel());};
 };
 return <div className="flex flex-col gap-2 border-t border-[var(--border-default)] pt-2">
  <ToolRow label="Animation"><ToolSelect ariaLabel="Interaction animation" value={value?.preset??'inherit'} options={EDGE_PRESETS.filter(([key])=>(primary||key!=='inherit')&&(contentScope?['smart','inherit'].includes(key):scope==='component'||!['smart','instant'].includes(key))).map(([value,label])=>({value,label}))} onChange={p=>{stop.current();const next={...(value??defaultEdgeAnimation()),preset:p as Exclude<EdgePreset,'inherit'>};onChange(p==='inherit'?undefined:p==='text'?selectEdgeTextPreset(next,value?.textPreset??'Editorial Wipe'):next);}}/></ToolRow>
  {value&&<>
   <ToolRow label="Target"><ToolSelect ariaLabel="Animation target" value={scope} options={modes.map(([value,label])=>({value,label,disabled:!children.length&&['element','multiple','children','descendants'].includes(value)}))} onChange={v=>setScope(v as EdgeTargetMode)}/></ToolRow>
   {['element','multiple'].includes(scope)&&<div className="flex flex-col gap-1 rounded border border-[var(--border-default)] p-2">
    <input aria-label="Search animation targets" placeholder="Search layers..." className="w-full bg-[var(--grid-line)] rounded px-2 py-1 text-xs" value={search} onChange={e=>setSearch(e.target.value)}/>
    <div className="max-h-40 overflow-auto flex flex-col gap-1" role="group" aria-label="Animation target layers">
     {matching.map(l=><label key={l.id} title={l.id} style={{paddingLeft:Math.min(36,Math.max(0,l.depth-1)*10)}} className="flex items-center gap-2 text-xs cursor-pointer"><input aria-label={'Target '+l.label} type={scope==='element'?'radio':'checkbox'} checked={selectedIds.includes(l.id)} onChange={()=>{const ids=scope==='element'?[l.id]:selectedIds.includes(l.id)?selectedIds.filter(id=>id!==l.id):[...selectedIds,l.id];if(ids.length)change({target:{...value.target,mode:scope,ids}});}}/><span className="truncate">{l.label}</span></label>)}
     {selectedIds.filter(id=>!children.some(l=>l.id===id)).map(id=><div key={id} className="text-xs text-amber-400">Missing layer: {id}</div>)}
     {!matching.length&&<span className="text-xs text-[var(--text-secondary)]">No matching layers</span>}
    </div>
   </div>}
   {(diffScope||['element','multiple'].includes(scope))&&<ToolRow label="Layer Matching"><ToolSelect ariaLabel="Layer matching" value={value.target?.matching??'automatic'} options={[{value:'automatic',label:'Automatic (ID + hierarchy)'},{value:'id',label:'Persistent ID'},{value:'name',label:'Name + hierarchy'}]} onChange={v=>change({target:{...value.target!,matching:v as LayerMatching}})}/></ToolRow>}
   {contentScope&&<div className="flex flex-col gap-2 rounded border border-[var(--border-default)] p-2">
    <span className="text-xs font-medium">Content Transition</span>
    <ToolRow label="Effect"><ToolSelect ariaLabel="Content transition" value={value.contentTransition??'crossfade'} options={CONTENT_TRANSITIONS.map(([value,label])=>({value,label}))} onChange={v=>{stop.current();if(v==='text-preset')onChange(selectEdgeTextPreset({...value,contentTransition:v as ContentTransition},value.textPreset??'Editorial Wipe'));else change({contentTransition:v as ContentTransition});}}/></ToolRow>
    <span className="text-[10px] text-[var(--text-secondary)]">Compares rendered text and images. Unchanged layers are preserved. Ambiguous names are not matched.</span>
   </div>}
   {textScope&&<div className="flex flex-col gap-2 rounded border border-[var(--border-default)] p-2">
    <span className="text-xs font-medium">Text Animation</span>
    <ToolRow label="Preset"><ToolSelect ariaLabel="Text animation preset" value={value.textPreset??'Editorial Wipe'} options={EDGE_TEXT_PRESETS.map(p=>({value:p.name,label:p.name}))} onChange={name=>{stop.current();onChange(selectEdgeTextPreset(value,name));}}/></ToolRow>
    <ToolRow label="Split"><ToolSelect ariaLabel="Text animation split" value={value.textSplit??'line'} options={[{value:'character',label:'Character'},{value:'word',label:'Word'},{value:'line',label:'Line'},{value:'full',label:'Full'}]} onChange={v=>change({textSplit:v as EdgeTextSplit})}/></ToolRow>
    <ToolRow label="Stagger"><ToolInput ariaLabel="Text animation stagger" value={String(value.textStagger??.13)} onChange={v=>change({textStagger:Math.max(0,Math.min(1,Number(v)||0))})} step={.01} chevronLabel="s"/></ToolRow>
    <ToolRow label="Mask"><ToolSelect ariaLabel="Text animation mask" value={(value.textMask??true)?'yes':'no'} options={[{value:'yes',label:'Yes'},{value:'no',label:'No'}]} onChange={v=>change({textMask:v==='yes'})}/></ToolRow>
    <span className="text-[10px] text-[var(--text-secondary)]">Native text presets · simple text layers; other layers retain their existing styles.</span>
   </div>}
   {scope!=='component'&&!contentScope&&<span className="text-[10px] text-[var(--text-secondary)]">Only selected layers receive entry effects. Text targets do not automatically include nested layers.</span>}
  </>}
  {value&&value.preset!=='instant'&&<>
   {(['slide','rotate','flip','wipe'].includes(value.preset)||(contentScope&&['slide-x','slide-y'].includes(value.contentTransition??'')))&&<ToolRow label="Direction"><ToolSelect ariaLabel="Animation direction" value={value.direction??'right'} options={['left','right','top','bottom'].map(value=>({value,label:value[0].toUpperCase()+value.slice(1)}))} onChange={d=>change({direction:d as EdgeAnimation['direction']})}/></ToolRow>}
   {(value.preset==='slide'||(contentScope&&['slide-x','slide-y'].includes(value.contentTransition??'')))&&<ToolRow label="Distance"><ToolInput ariaLabel="Animation distance" value={String(value.distance??48)} onChange={v=>change({distance:Number(v)||0})} step={1} chevronLabel="px"/></ToolRow>}
   <div className="rounded-md border border-[var(--border-default)] p-2">
    <span className="block text-xs font-medium pb-2">Transition</span>
    <TransitionPanel initialTransition={value.transition} onWrite={transition=>change({transition})}/>
   </div>
   {!contentScope&&!textScope&&<div className="flex flex-col gap-2">
    <span className="text-xs font-medium">Effects · start values</span>
    {EDGE_EFFECTS.filter(([key])=>value.effects?.[key]!==undefined).map(([key,label,min,max,step])=><div key={key} className="flex gap-1 items-center"><div className="flex-1 min-w-0"><ToolRow label={label}><ToolInput ariaLabel={'Effect '+label} value={String(value.effects?.[key])} onChange={v=>{const n=Number(v);if(Number.isFinite(n))change({effects:{...value.effects,[key]:Math.min(max,Math.max(min,n))}});}} step={step}/></ToolRow></div><button type="button" aria-label={'Remove '+label} className="text-xs px-1" onClick={()=>{const effects={...value.effects};delete effects[key];change({effects});}}>×</button></div>)}
    <ToolRow label="Add effect"><ToolSelect ariaLabel="Add interaction effect" value={add} options={[{value:'',label:'Select effect',disabled:true},...EDGE_EFFECTS.filter(([key])=>value.effects?.[key]===undefined).map(([value,label])=>({value,label}))]} onChange={k=>{const found=EDGE_EFFECTS.find(e=>e[0]===k);if(found)change({effects:{...value.effects,[found[0]]:found[5]}});setAdd('');}}/></ToolRow>
   </div>}
   <div className="flex flex-col gap-1">
    <div className="h-20 flex items-center justify-center overflow-hidden rounded-md bg-[var(--grid-line)]"><div ref={sample} className={textScope?"text-sm font-semibold text-center whitespace-pre-line":"w-12 h-12 rounded-lg bg-[var(--accent-secondary)]"}>{textScope?"Editorial Text\nCreative Motion":null}</div></div>
    <button type="button" className="h-7 rounded-md border border-[var(--border-default)] text-xs" onClick={play}>Play Animation</button>
    <span className="text-[10px] text-[var(--text-secondary)]">Sample preview · final styles come from the target variant.</span>
   </div>
  </>}
 </div>;
}
