import {useState} from 'react';
import {ToolInput,ControlLabel} from '@/editor/controls';
import {CLIPPATH_PRESETS} from '@/shared/clippath-utils';
import {ellipseRing,roundedRing,fitRing,ringBox,validRings,defaultRing,MAX_RINGS, type CutRing,type RingBox} from '@/shared/okestre-clip-cutouts';

const button="rounded-sm border border-[var(--control-border)] px-2 py-1.5 text-xs hover:bg-[var(--choice-bg)] disabled:opacity-40";
export function ClipSubtractControls({rings,onChange}:{rings:CutRing[];onChange:(rings:CutRing[])=>void}){
  const [active,setActive]=useState(0);
  const [message,setMessage]=useState('');
  const [round,setRound]=useState(20);
  const [draft,setDraft]=useState<string|null>(null);
  const index=Math.min(active,rings.length-1);
  const ring=rings[index], box=ringBox(ring);
  const commit=(next:CutRing[])=>{
    if(!validRings(next)){setMessage('Recorte inválido ou sobreposição na área visível. Ajuste a forma ou a posição.');return false;}
    setMessage('');onChange(next);return true;
  };
  const replace=(next:CutRing)=>commit(rings.map((r,i)=>i===index?next:r));
  const choose=(shape:CutRing,b:RingBox=box)=>{setDraft(null);replace(fitRing(shape,b));};
  const numeric=(label:string,key:keyof RingBox)=><div className="flex items-center justify-between gap-2">
    <ControlLabel label={label} property="clipPath" plain/>
    <ToolInput ariaLabel={label} value={`${Math.round(box[key]*100)/100}%`} step={1} min={key==='x'||key==='y'?-10000:1} max={10000} onChange={v=>{const n=parseFloat(v);if(Number.isFinite(n))replace(fitRing(ring,{...box,[key]:n}));}}/>
  </div>;
  const add=()=>{const next=defaultRing(rings);if(next&&commit([...rings,next])){setActive(rings.length);setDraft(null);}else setMessage('Não há espaço livre para outro recorte.');};
  return <div className="flex flex-col gap-2 max-h-[65vh] overflow-y-auto" data-okestre-subtract-controls>
    <div className="flex items-center justify-between"><strong className="text-xs">Formas de recorte</strong><span className="text-[10px] text-[var(--text-secondary)]">{rings.length}/{MAX_RINGS}</span></div>
    <div className="flex flex-wrap gap-1" role="group" aria-label="Recortes">
      {rings.map((_,i)=><button type="button" key={i} aria-pressed={index===i} className={button+(index===i?' bg-[var(--choice-bg)]':'')} onClick={()=>{setActive(i);setDraft(null);setMessage('');}}>Recorte {i+1}</button>)}
      <button type="button" className={button} disabled={rings.length>=MAX_RINGS} onClick={add}>＋</button>
      <button type="button" className={button} disabled={rings.length===1} onClick={()=>{if(commit(rings.filter((_,i)=>i!==index))){setActive(0);setDraft(null);}}}>Remover</button>
    </div>
    <div className="grid grid-cols-6 gap-1">
      {CLIPPATH_PRESETS.map(p=><button type="button" key={p.name} title={p.name} aria-label={'Subtrair '+p.name} className={button+' h-7 p-1'} onClick={()=>choose(p.points)}>
        <span className="block w-full h-full bg-[var(--text-secondary)]" style={{clipPath:'polygon('+p.points.map(([x,y])=>x+'% '+y+'%').join(',')+')'}}/>
      </button>)}
    </div>
    <div className="grid grid-cols-2 gap-1">
      <button type="button" className={button} onClick={()=>choose(ellipseRing(),{...box,width:Math.min(box.width,box.height),height:Math.min(box.width,box.height)})}>Círculo</button>
      <button type="button" className={button} onClick={()=>choose(ellipseRing())}>Elipse</button>
      <button type="button" className={button} onClick={()=>choose(roundedRing(0))}>Retângulo</button>
      <button type="button" className={button} onClick={()=>choose(roundedRing(round))}>Arredondado</button>
    </div>
    <div className="flex items-center justify-between gap-2"><ControlLabel label="Raio relativo" property="clipPath" plain/><ToolInput value={round+'%'} step={1} onChange={v=>{const n=parseFloat(v);if(Number.isFinite(n)){setRound(Math.max(0,Math.min(50,n)));choose(roundedRing(n));}}}/></div>
    <div className="border-t border-[var(--control-border)] pt-2">
      <strong className="text-xs">Posição e tamanho</strong>
      <svg viewBox="-15 -15 130 130" className="w-full h-24 my-1" aria-label="Prévia da posição do recorte">
        <rect x="0" y="0" width="100" height="100" rx="2" fill="var(--choice-bg)" stroke="var(--text-secondary)" strokeWidth="1" />
        {rings.map((r,i)=><polygon key={i} points={r.map(p=>p.join(',')).join(' ')} fill={index===i?'#60a5fa':'var(--text-secondary)'} fillOpacity=".25" stroke={index===i?'#60a5fa':'var(--text-secondary)'} strokeWidth="1.2" strokeDasharray="3 2"/>)}
      </svg>
    </div>
    {numeric('X · horizontal','x')}{numeric('Y · vertical','y')}{numeric('Largura','width')}{numeric('Altura','height')}
    <p className="text-[10px] text-[var(--text-secondary)]">Origem no canto superior esquerdo. Valores negativos ou acima de 100% deslocam a forma para fora da camada. Só a parte que cruza a camada é recortada.</p>
    <button type="button" className={button} onClick={()=>setDraft(draft===null?ring.map(p=>p.join(' ')).join('\n'):null)}>Editar coordenadas livres</button>
    {draft!==null&&<><textarea aria-label="Pontos do recorte em porcentagem" className="min-h-24 bg-[var(--choice-bg)] border border-[var(--control-border)] p-1 text-xs" value={draft} onChange={e=>setDraft(e.target.value)} maxLength={4096}/><button type="button" className={button} onClick={()=>{const points=draft.trim().split(/\n+/).map(s=>s.trim().split(/\s+/).map(Number)) as CutRing;if(replace(points))setDraft(null);}}>Aplicar pontos</button></>}
    {message&&<p role="alert" className="text-xs text-red-400">{message}</p>}
    <p className="text-[10px] text-[var(--text-secondary)]">Recortes transparentes; até 12 por camada. O círculo usa dimensões relativas à camada. Não é possível sobrepor recortes na área visível.</p>
  </div>;
}
