import {ToolInput, ControlLabel} from '@/editor/controls';
import {CUTOUT_EDGES, normalizeCutout, type Cutout} from '@/shared/okestre-clip-cutouts';

const edges = {bottom:'Inferior',left:'Esquerda',top:'Superior',right:'Direita'};
const styles = {step:'Degrau',bevel:'Diagonal',smooth:'Curva'};
type Props = {value:Cutout; onChange:(value:Cutout)=>void; onFreeform:()=>void};
export function ClipCutoutControls({value,onChange,onFreeform}:Props) {
  const change=(patch:Partial<Cutout>)=>onChange(normalizeCutout({...value,...patch}));
  const numeric=(label:string,key:'offset'|'width'|'depth'|'transition'|'radius')=>(
    <div className="flex items-center justify-between gap-2">
      <ControlLabel label={label} property="clipPath" plain />
      <ToolInput ariaLabel={label} value={`${Math.round((value[key] ?? 0)*10)/10}%`} step={1} min={key==='radius'?0:undefined} max={key==='radius'?100:undefined}
        onChange={v=>{const n=parseFloat(v);if(Number.isFinite(n))change({[key]:n});}} />
    </div>
  );
  const buttonClass="min-w-0 rounded-sm border px-1 py-1.5 text-[11px] border-[var(--control-border)] hover:bg-[var(--choice-bg)]";
  return <div className="flex flex-col gap-2" data-okestre-cutout-controls>
    <div className="flex items-center justify-between gap-2">
      <span className="text-xs font-medium text-[var(--text-primary)]">Recorte localizado</span>
      <button type="button" className="text-[11px] underline text-[var(--text-secondary)]" onClick={onFreeform}>Editar pontos</button>
    </div>
    <div className="grid grid-cols-2 gap-1" role="group" aria-label="Borda do recorte">
      {CUTOUT_EDGES.map(edge=><button key={edge} type="button" aria-pressed={value.edge===edge}
        className={buttonClass+(value.edge===edge?' bg-[var(--choice-bg)] font-semibold':'')}
        onClick={()=>change({edge})}>{edges[edge]}</button>)}
    </div>
    <div className="grid grid-cols-3 gap-1" role="group" aria-label="Posição do recorte">
      {([0,50,100] as const).map((offset,i)=><button key={offset} type="button"
        className={buttonClass} aria-pressed={Math.abs(value.offset-offset)<.05}
        onClick={()=>change({offset})}>{['Início','Centro','Fim'][i]}</button>)}
    </div>
    <div className="grid grid-cols-3 gap-1" role="group" aria-label="Formato do recorte">
      {(Object.keys(styles) as Cutout['style'][]).map(style=><button key={style} type="button"
        className={buttonClass+(value.style===style?' bg-[var(--choice-bg)] font-semibold':'')}
        aria-pressed={value.style===style} onClick={()=>change({style})}>{styles[style]}</button>)}
    </div>
    {numeric('Posição','offset')}
    {numeric('Largura','width')}
    {numeric('Profundidade','depth')}
    {value.style!=='step'&&numeric('Transição','transition')}
    {numeric('Raio','radius')}
    <p className="text-[10px] leading-relaxed text-[var(--text-secondary)]">Raio relativo à profundidade do recorte. Arredonda os encontros do corte, inclusive a ponta junto à lateral. 0% mantém os cantos retos.</p>
    <p className="text-[10px] leading-relaxed text-[var(--text-secondary)]">0% e 100% posicionam o corte nos cantos; entre eles, na borda. O recorte é transparente e acompanha o tamanho da camada.</p>
  </div>;
}
