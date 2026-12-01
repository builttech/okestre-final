import {useRef,useState} from 'react';
import {useAtomValue} from 'jotai';
import {presetTokensAtom} from '@/code/stores/preset-store';
import {resolveTokenValue} from '@/code/project/preset-ops';
import PresetPicker from '@/editor/ui/PresetPicker';

type Sides=[string,string,string,string];
type Field='x'|'y'|number;
const sidesFor=(field:Field):number[]=>field==='x'?[1,3]:field==='y'?[0,2]:[field];
const names=['Superior','Direita','Inferior','Esquerda'];
function SideIcon({field}:{field:Field}) {
 const sides=sidesFor(field);
 return <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
  <rect x="1.5" y="1.5" width="13" height="13" rx="2" stroke="currentColor" opacity=".6"/>
  {sides.includes(0)&&<path d="M4 4h8" stroke="currentColor"/>}
  {sides.includes(1)&&<path d="M12 4v8" stroke="currentColor"/>}
  {sides.includes(2)&&<path d="M4 12h8" stroke="currentColor"/>}
  {sides.includes(3)&&<path d="M4 4v8" stroke="currentColor"/>}
 </svg>;
}
export default function PaddingEditor({values,onChangeSides}:{values:Sides;onChangeSides:(values:Sides)=>void}) {
 const tokens=useAtomValue(presetTokensAtom);
 const [individual,setIndividual]=useState<boolean|null>(null);
 const expanded=individual??(values[0]!==values[2]||values[1]!==values[3]);
 const [editing,setEditing]=useState<Field|null>(null);
 const [draft,setDraft]=useState('');
 const [target,setTarget]=useState<Field|null>(null);
 const anchor=useRef<HTMLElement|null>(null);
 const skipBlur=useRef(false);
 const resolve=(raw:string)=>{const seen=new Set<string>();while(!seen.has(raw)){seen.add(raw);const next=resolveTokenValue(raw,tokens);if(next===null)break;raw=next;}return raw;};
 const apply=(field:Field,value:string)=>{const next=[...values] as Sides;for(const side of sidesFor(field))next[side]=value;onChangeSides(next);};
 const commit=(field:Field)=>{
  if(editing!==field)return;
  setEditing(null);
  if(!draft.trim())return;
  const number=Number(draft);if(!Number.isFinite(number))return;
  const indices=sidesFor(field);
  if(indices.every(i=>parseFloat(resolve(values[i]))===number))return;
  apply(field,`${Math.min(999,Math.max(0,number))}px`);
 };
 const fields:Field[]=expanded?[3,0,1,2]:['x','y'];
 return <div className="okestre-padding" data-okestre-spacing="padding">
  <div className="okestre-padding-grid">
   {fields.map(field=>{
    const indices=sidesFor(field),raw=values[indices[0]];
    const mixed=indices.some(i=>values[i]!==raw);
    const label=typeof field==='number'?names[field]:field==='x'?'Horizontal':'Vertical';
    const bound=raw.includes('var(')&&!mixed;
    const shown=mixed?'':String(parseFloat(resolve(raw))||0);
    return <div className="okestre-padding-field" key={field}>
     <span title={label}><SideIcon field={field}/></span>
     <input aria-label={`Padding ${label}`} inputMode="decimal" value={editing===field?draft:shown} placeholder={mixed?'Misto':'0'}
      title={bound?raw:label} onFocus={()=>{setEditing(field);setDraft(shown);}}
      onChange={e=>setDraft(e.target.value)} onBlur={()=>{if(skipBlur.current){skipBlur.current=false;return;}commit(field);}}
      onKeyDown={e=>{if(e.key==='Enter'||e.key==='Escape'){e.preventDefault();e.stopPropagation();}if(e.key==='Enter'){commit(field);skipBlur.current=true;e.currentTarget.blur();}if(e.key==='Escape'){setEditing(null);skipBlur.current=true;e.currentTarget.blur();}}}/>
     <button type="button" className={bound?'is-bound':''} aria-label={`Aplicar preset ${label}`} title={bound?raw:'Aplicar preset'}
      onMouseDown={e=>e.preventDefault()} onClick={e=>{anchor.current=e.currentTarget;setTarget(field);}}>
      <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="m8 1 6 3.5v7L8 15l-6-3.5v-7L8 1Z" stroke="currentColor"/><path d="m2 4.5 6 3.5 6-3.5M8 8v7" stroke="currentColor"/></svg>
     </button>
    </div>;
   })}
  </div>
  <button type="button" className="okestre-padding-toggle" aria-label="Padding individual" aria-pressed={expanded} title={expanded?'Agrupar por eixos':'Editar cada lado'} onClick={()=>{setEditing(null);setIndividual(!expanded);}}>
   <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><rect x="2" y="2" width="12" height="12" rx="1" stroke="currentColor"/><path d="M5 3v2H3m8-2v2h2M5 13v-2H3m8 2v-2h2" stroke="currentColor"/></svg>
  </button>
  <PresetPicker property="padding" tokens={tokens.filter(t=>t.category==='spacing'&&/^\d*\.?\d+(px|rem|em|%)?$/.test(resolve(`var(--${t.name})`)))} anchorRef={anchor} isOpen={target!==null} onClose={()=>setTarget(null)} onSelect={name=>{if(target!==null){setEditing(null);apply(target,`var(--${name})`);}setTarget(null);}}/>
 </div>;
}
