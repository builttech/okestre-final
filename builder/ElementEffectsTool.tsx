import {useEffect,useState} from 'react';
import {useAtomValue} from 'jotai';
import {ToolSection} from '@/editor/controls';
import {useControl} from '@/editor/controls/ControlProvider';
import {codeAtom} from '@/code/stores/store';
import {queueMutation,flushNow} from '@/code/mutation/mutation-queue';
import {projectFS} from '@/code/project/project-fs';
import {modifyProjectFile} from '@/code/project/modify-file';
import {activeFilePathAtom} from '@/code/project/active-file-store';
import runtimeSource from './element-effects-runtime.js?raw';
import {defaults,normalizeEffects,FX_ATTRIBUTE} from './element-effects-runtime.js';

const runtimePath='app/okestre-element-effects.tsx';
const marker='// Okestre element effects v1';
export function ensureElementEffects(host:string){
  const code=projectFS.readFile(host);
  if(!code||!/["']use client["']/.test(code))throw Error('Abra uma página ou componente client para ativar os efeitos.');
  const previous=projectFS.readFile(runtimePath);
  if(previous&&!previous.includes(marker))throw Error('Já existe um arquivo personalizado com o nome do runtime. Ele foi preservado.');
  if(!previous)projectFS.writeFile(runtimePath,'// @ts-nocheck\n"use client";\n'+runtimeSource+'\nif(typeof document!=="undefined") queueMicrotask(()=>startElementEffects(document));\n');
  if(!code.includes("import '@/app/okestre-element-effects'"))modifyProjectFile(host,current=>current.replace(/(["']use client["'];?)/,"$1\nimport '@/app/okestre-element-effects';"));
}
export default function ElementEffectsTool(){
  const {node,nodeId}=useControl();useAtomValue(codeAtom);
  const activeFile=useAtomValue(activeFilePathAtom);
  const stored=node?.attrs?.[FX_ATTRIBUTE];
  const [draft,setDraft]=useState<any>(()=>normalizeEffects(stored)||{...defaults,enabled:false});
  const [error,setError]=useState('');
  useEffect(()=>{setDraft(normalizeEffects(stored)||{...defaults,enabled:false});setError('');},[nodeId,stored]);
  if(!node||!nodeId)return null;
  // Custom instances must forward attributes; author on their native root instead.
  const unsupported=!!node.componentFile||['svg','path','g','circle','rect'].includes(node.type);
  const write=(next:any)=>{
    try{setError('');flushNow();if(next.enabled)ensureElementEffects(activeFile);queueMutation({type:'updateHtmlAttrs',nodeId,attrs:{[FX_ATTRIBUTE]:JSON.stringify(next)}});flushNow();setDraft(next);}
    catch(e){setError(e instanceof Error?e.message:'Não foi possível aplicar o efeito.');}
  };
  const change=(key:string,value:any)=>write({...draft,[key]:value});
  const style={width:'100%',minWidth:0,background:'var(--color-surface, transparent)',color:'inherit',border:'1px solid var(--color-border, #555)',borderRadius:6,padding:'5px 7px'};
  const number=(key:string,label:string,min:number,max:number,step=1)=><label style={{display:'grid',gap:4}}>{label}<input aria-label={label} type="number" style={style} min={min} max={max} step={step} value={draft[key]} onChange={e=>{const value=e.target.valueAsNumber;if(Number.isFinite(value))setDraft({...draft,[key]:Math.max(min,Math.min(max,value))});}} onBlur={()=>write(draft)} onKeyDown={e=>{if(e.key==='Enter'){e.currentTarget.blur();}}}/></label>;
  return <ToolSection title="Movimento e superfícies" collapsible hasContent={true}>
    <div data-testid="element-effects-panel" style={{display:'grid',gap:10,fontSize:11,padding:'4px 0'}}>
      {unsupported?<p>Abra o componente e selecione seu container raiz para configurar os efeitos. Em SVG, aplique ao container externo.</p>:<>
      <label style={{display:'flex',gap:8,alignItems:'center'}}><input type="checkbox" aria-label="Ativar movimento e superfícies" checked={draft.enabled} onChange={e=>change('enabled',e.target.checked)}/>Ativar neste elemento</label>
      {draft.enabled&&<>
        <label>Preset<select aria-label="Preset de interação" style={style} value="" onChange={e=>{const preset:Record<string,any>={soft:{magnet:0,tilt:0,press:.97,stiffness:220,damping:26,mass:1},elastic:{press:.93,stiffness:280,damping:14,mass:1},magnetic:{magnet:12,tilt:0,drag:'none'},tilt:{tilt:9,magnet:0,drag:'none'},glass:{surface:'glass',intensity:.3},waves:{surface:'waves',intensity:.4}};if(preset[e.target.value])write({...draft,...preset[e.target.value]});}}><option value="">Personalizado / escolher…</option><option value="soft">Pressão suave</option><option value="elastic">Pressão elástica</option><option value="magnetic">Magnético</option><option value="tilt">Inclinação</option><option value="glass">Vidro</option><option value="waves">Ondas · shader</option></select></label>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8}}>{number('magnet','Magnetismo (px)',0,40)}{number('tilt','Inclinação (°)',0,20)}{number('press','Escala ao pressionar',.8,1,.01)}</div>
        <details><summary style={{cursor:'pointer'}}>Mola · ajustes físicos</summary><div style={{display:'grid',gap:8,marginTop:8}}>{number('stiffness','Rigidez',20,600)}{number('damping','Amortecimento',4,80)}{number('mass','Massa',.2,5,.1)}</div></details>
        <label>Arrasto<select aria-label="Eixo de arrasto" style={style} value={draft.drag} onChange={e=>change('drag',e.target.value)}><option value="none">Desativado</option><option value="x">Horizontal</option><option value="y">Vertical</option><option value="both">Livre</option></select></label>
        {draft.drag!=='none'&&<>{number('limit','Limite de arrasto (px)',0,300)}<label><input type="checkbox" aria-label="Inércia no arrasto" checked={draft.inertia} onChange={e=>change('inertia',e.target.checked)}/> Inércia ao soltar</label><p>Arraste pela área livre do container. Controles internos continuam interativos.</p></>}
        <label>Superfície<select aria-label="Efeito de superfície" style={style} value={draft.surface} onChange={e=>change('surface',e.target.value)}><option value="none">Nenhuma</option><option value="glow">Brilho reativo</option><option value="glass">Vidro</option><option value="waves">Ondas · shader GPU</option></select></label>
        {draft.surface!=='none'&&<>{number('intensity','Intensidade da superfície',0,1,.05)}<label>Cor do efeito<input style={style} aria-label="Cor do efeito" type="color" value={draft.color} onChange={e=>change('color',e.target.value)}/></label><p>Superfícies usam containers ou textos. Para imagens e campos de formulário, aplique ao container externo.</p></>}
        <p>Teste no Preview. Na edição, selecionar e mover continuam normais. Movimento reduzido é respeitado automaticamente. Hover, entrada, saída e rolagem continuam em Animation.</p>
        <button type="button" style={style} onClick={()=>write({...defaults,enabled:false})}>Desativar e limpar configuração</button>
      </>}
      </>}
      {error&&<p role="alert">{error}</p>}
    </div>
  </ToolSection>;
}

