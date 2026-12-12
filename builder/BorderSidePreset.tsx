import {type ReactNode} from 'react';
import {useAtomValue} from 'jotai';
import {presetTokensAtom} from '@/code/stores/preset-store';
import {resolveTokenValue} from '@/code/project/preset-ops';
import ControlLabel from '@/editor/controls/ControlLabel';
import {groupBorderTokens,getBorderTokenValue,getBorderTokenVar} from '@/editor/ui/border-preset-utils';
import type {BorderSide} from '@/editor/ui/border-utils';
export function BorderSidePreset({label,side,onChange,children}:{label:string;side:BorderSide;onChange:(patch:Partial<BorderSide>)=>void;children:ReactNode}) {
 const tokens=useAtomValue(presetTokensAtom);
 const groups=groupBorderTokens(tokens).filter(g=>g.flavor==='solid' && ['width','style','color'].every(s=>g.tokens.some(t=>t.name===`border-${g.name}-${s}`)));
 const active=groups.find(g=>side.widthRef===getBorderTokenVar(g.name,'width') && side.style===getBorderTokenVar(g.name,'style') && side.color===getBorderTokenVar(g.name,'color'));
 const clear=()=>onChange({width:parseFloat(resolveTokenValue(side.widthRef||`${side.width}px`,tokens))||0,widthRef:undefined,style:resolveTokenValue(side.style,tokens)||'solid',color:resolveTokenValue(side.color,tokens)||'#000000'});
 return <><div className="w-10 shrink-0"><ControlLabel cell label={label} property={`border${label}`} hidePresets hideCreateVariable hideVariableMenu hideCopyPasteStyle hideResetStyle hideLocalize hideCmsBinding extraMenuItems={[{label:'Presets',show:true,onClick:()=>{},submenuItems:groups.map(g=>({label:g.label,show:true,onClick:()=>onChange({width:parseFloat(getBorderTokenValue(g,'width'))||0,widthRef:getBorderTokenVar(g.name,'width'),style:getBorderTokenVar(g.name,'style'),color:getBorderTokenVar(g.name,'color')})}))}]}/></div>
 {active ? <button data-border-side-preset={label} className="w-full h-8 flex items-center justify-between px-2 bg-[var(--accent)] cut-corners text-xs font-medium text-[var(--accent-fg)] cursor-pointer hover:opacity-90 truncate" aria-label={`Desvincular preset da borda ${label}`} title={`Preset: ${active.label}`} onClick={clear}><span className="truncate">{active.label}</span><span className="ml-1 text-sm">×</span></button> : children}</>;
}
