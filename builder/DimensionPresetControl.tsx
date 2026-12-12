import {dimensionValue} from './dimension-presets';
import ToolInput from '@/editor/controls/ToolInput';
import ToolSelect from '@/editor/controls/ToolSelect';

export function DimensionPresetEditor({value,onChange}:{value:string;onChange:(v:string)=>void}){
 const parsed=dimensionValue(value);
 return <div className="flex flex-col gap-2"><div className="flex gap-1"><ToolInput value={String(parsed?.num??0)} onChange={v=>{const n=Number(v);if(v.trim()&&Number.isFinite(n)&&n>=0)onChange(`${n}${parsed?.unit||'px'}`);}}/><ToolSelect value={parsed?.unit||'px'} options={['px','%','vw','vh'].map(value=>({value,label:value}))} onChange={unit=>onChange(`${parsed?.num??0}${unit}`)}/></div><small className="text-[var(--text-secondary)]">Tamanho reutilizável. Auto e Fill dependem do layout e são configurados no elemento.</small></div>;
}
