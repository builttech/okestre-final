import type { PresetToken } from '@/shared/types';
import { exitFillFlexPatch } from '@/editor/tools/size-helpers';
import { lockedDimensionWrite } from '@/editor/tools/aspect-lock';
export function dimensionValue(value: string): {num:number;unit:string}|null {
 const m=/^(\d+(?:\.\d+)?|\.\d+)\s*(px|%|vw|vh)$/.exec(value.trim());
 if(!m||!Number.isFinite(Number(m[1])))return null;
 return {num:Number(m[1]),unit:m[2]};
}
export function dimensionPresetPatch(axis:'width'|'height',ref:string,styles:Record<string,string>,mainAxis:boolean,locked:boolean){
 return {...(locked?lockedDimensionWrite(axis,ref,styles):{[axis]:ref}),...exitFillFlexPatch(mainAxis,styles.flex||''),...(!mainAxis&&styles.alignSelf==='stretch'?{alignSelf:''}:{})};
}
export function dimensionCategory(property:string){return /^(?:min|max)?width$/i.test(property)?'width':/^(?:min|max)?height$/i.test(property)?'height':null;}
export function matchingDimensionPresets(tokens:PresetToken[],property:string){return tokens.filter(t=>t.category===dimensionCategory(property)&&dimensionValue(t.value));}
