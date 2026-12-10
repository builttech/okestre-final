import type { FilterGroup, SortConfig } from '@/shared/types';
import type { ResponsiveListConfig } from './cms-responsive-gen';
type Dims=ResponsiveListConfig['base'];
type Query = {recordId?:string;filterGroup?:FilterGroup|null;sort?:SortConfig|SortConfig[]|null;responsive?:ResponsiveListConfig['viewport']|null;variantConfigs?:ResponsiveListConfig['variants']|null};
export function effectiveQueryFilter(query:Query,variant?:string|null):FilterGroup|null{
 const override=variant?query.variantConfigs?.[variant]:undefined;
 return (override && 'filterGroup' in override ? override.filterGroup : query.filterGroup)??null;
}
export function recordFromFilter(filter:FilterGroup|null):string{
 return String(filter?.filters.find(f=>f.field==='_id'&&f.operator==='equals')?.value??'');
}
export function effectiveQueryRecord(query:Query,variant?:string|null):string{
 const override=variant?query.variantConfigs?.[variant]:undefined;
 if(override?.recordId!==undefined)return override.recordId;
 if(query.recordId!==undefined)return query.recordId;
 return recordFromFilter(effectiveQueryFilter(query,variant));
}
export function hasRecordOverride(query:Query,variant:string|null):boolean{
 const override=variant?query.variantConfigs?.[variant]:undefined;
 return !!override&&(override.recordId!==undefined||(query.recordId===undefined&&'filterGroup' in override));
}
function withoutRecord(fg:FilterGroup|null|undefined):FilterGroup|null{
 if(!fg)return null;
 const filters=fg.filters.filter(f=>!(f.field==='_id'&&f.operator==='equals'));
 return filters.length?{...fg,filters}:null;
}
// Upgrade legacy ID filters only when per-variant Record is used. Record selection
// is a separate dimension, so Reset never deletes unrelated filters or sorting.
function migrateDims(d:Dims,base=false):Dims{
 const next={...d};
 if(next.recordId===undefined&&(base||next.filterGroup!==undefined)){
  next.recordId=recordFromFilter(next.filterGroup??null);
  const fg=withoutRecord(next.filterGroup);
  if(fg)next.filterGroup=fg;
  else if(base)next.filterGroup=null;
  else delete next.filterGroup;
 }
 return next;
}
export function planQueryRecord(query:Query,variant:string|null,record:string,reset=false,single=true):ResponsiveListConfig{
 let base:Dims={filterGroup:query.filterGroup??null,sort:query.sort?(Array.isArray(query.sort)?query.sort:[query.sort]):[],...(query.recordId!==undefined?{recordId:query.recordId}:{})};
 let variants={...query.variantConfigs},viewport={...query.responsive};
 const dedicated=!!variant||query.recordId!==undefined||Object.values(variants).some(v=>v.recordId!==undefined)||Object.values(viewport).some(v=>v.recordId!==undefined);
 if(dedicated){
  if(base.recordId===undefined){
   base=migrateDims(base,true);
   variants=Object.fromEntries(Object.entries(variants).map(([k,v])=>[k,migrateDims(v)]));
   viewport=Object.fromEntries(Object.entries(viewport).map(([k,v])=>[k,migrateDims(v)]));
  }
  if(!single){
   delete base.recordId;
   for(const map of [variants,viewport])for(const key of Object.keys(map)){const v={...map[key]};delete v.recordId;if(Object.keys(v).length)map[key]=v;else delete map[key];}
  }else if(variant){
   const next={...variants[variant]};
   if(reset)delete next.recordId;else next.recordId=record;
   if(Object.keys(next).length)variants[variant]=next;else delete variants[variant];
  }else base.recordId=record;
 }else{
  const filters=(base.filterGroup?.filters??[]).filter(f=>f.field!=='_id');
  if(single&&record)filters.push({field:'_id',operator:'equals',value:record});
  base.filterGroup=filters.length?{combinator:single&&record?'and':base.filterGroup?.combinator??'and',filters}:null;
 }
 return {base,viewport,variants};
}
