const states=['hover','pressed','active','focus','disabled','focus-within','focus-visible','selected','checked','open','expanded','filled','invalid','read-only'] as const;
type State=typeof states[number];
export type InteractionType=State | `${State}-and-${State}`;
export const stateLabel=(type:string)=>type.split('-and-').map(part=>part.split('-').map(word=>word[0].toUpperCase()+word.slice(1)).join(' ')).join(' + ');
export function stateOptions(configs:readonly {parentVariant?:string;interactionType?:InteractionType}[],parent:string){
 const used=new Set(configs.filter(v=>v.parentVariant===parent).map(v=>v.interactionType));
 const types:InteractionType[]=states.filter(s=>!used.has(s));
 const created=states.filter(s=>used.has(s));
 for(const [i,a] of created.entries())for(const b of created.slice(i+1)){
   const pair:InteractionType=`${a}-and-${b}`;
   if(!used.has(pair))types.push(pair);
 }
 return types.map(type=>({type,label:stateLabel(type)}));
}
