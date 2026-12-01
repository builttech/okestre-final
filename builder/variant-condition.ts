import type { ComponentProp } from '@/code/components/component-registry';
import { isStructuralProp } from '@/code/components/component-registry';

export type ConditionOperator = 'eq'|'neq'|'gt'|'gte'|'lt'|'lte'|'contains'|'notContains'|'empty'|'notEmpty'|'true'|'false';
export type ConditionType = 'boolean'|'number'|'string';
export interface VariantCondition {
  variable: string;
  operator: ConditionOperator;
  value: string|number|boolean;
  elseTo?: string;
  actions?: StateAction[];
  actionOnly?: boolean;
}
export type StateAction = {variable:string; kind:'toggle'} | {variable:string;kind:'set';value:string|number|boolean};
export const CURRENT_VARIANT='__okestreVariant';
export function ruleVariables(props:ComponentProp[]):ConditionVariable[]{
 return [...conditionVariables(props),{name:CURRENT_VARIANT,label:'Current variant',type:'string'}];
}
export function actionsValid(actions:StateAction[]|undefined,vars:ConditionVariable[]):boolean{
 return !actions || (Array.isArray(actions)&&actions.length<=8&&actions.every(a=>{
  const v=vars.find(v=>v.name===a.variable&&v.name!==CURRENT_VARIANT&&!v.name.startsWith('__')&&!['constructor','prototype'].includes(v.name));
  return !!v&&(a.kind==='toggle'?v.type==='boolean':a.kind==='set'&&typeof a.value===v.type&&(v.type!=='number'||Number.isFinite(a.value)));
 }));
}
export interface ConditionVariable {name:string;label:string;type:ConditionType}
export const CONDITIONAL_TRIGGERS = ['click','clickStart','mouseEnter','mouseLeave','focus','blur'] as const;
export function conditionVariables(props: ComponentProp[]): ConditionVariable[] {
  return props.flatMap(p=>{
    if(isStructuralProp(p.name)||!/^[$A-Z_a-z][$\w]*$/.test(p.name)||['variant','setVariant','event'].includes(p.name))return [];
    const def=p.defaultValue??'';
    const type:ConditionType|null = ['boolean','toggle'].includes(p.varType??'')||(!p.varType&&/^(true|false)$/.test(def))?'boolean':
      p.varType==='number'||(!p.varType&&def.trim()!==''&&Number.isFinite(Number(def)))?'number':
      ['string','text','plainText','option','enum'].includes(p.varType??'')||(!p.varType&&p.defaultValue!==null)?'string':null;
    return type?[{name:p.name,label:p.label||p.name,type}]:[];
  });
}
export const operatorOptions=(type:ConditionType):{value:ConditionOperator;label:string}[]=>{
  const all:{value:ConditionOperator;label:string}[]=[{value:'eq',label:'Equals'},{value:'neq',label:'Not equal'}];
  if(type==='boolean')return [{value:'true',label:'Is true'},{value:'false',label:'Is false'},...all];
  if(type==='number')return [...all,{value:'gt',label:'Greater than'},{value:'gte',label:'Greater or equal'},{value:'lt',label:'Less than'},{value:'lte',label:'Less or equal'}];
  return [...all,{value:'contains',label:'Contains'},{value:'notContains',label:'Does not contain'},{value:'empty',label:'Is empty'},{value:'notEmpty',label:'Is not empty'}];
};
export function conditionValid(c:VariantCondition,vars:ConditionVariable[],variants:string[]):boolean{
  const v=vars.find(v=>v.name===c.variable);
  return !!v&&operatorOptions(v.type).some(o=>o.value===c.operator)&&
    (['true','false','empty','notEmpty'].includes(c.operator)||(typeof c.value===v.type&&(v.type!=='number'||Number.isFinite(c.value))))&&
    (!c.elseTo||variants.includes(c.elseTo))&&actionsValid(c.actions,vars);
}
// Only allow identifiers + typed literals, never arbitrary source expressions.
export function conditionExpression(c:VariantCondition, resolve:(name:string)=>string=(name)=>name===CURRENT_VARIANT?'variant':name):string{
  if(!/^[$A-Z_a-z][$\w]*$/.test(c.variable)||['variant','setVariant','event'].includes(c.variable))throw Error('Invalid condition variable');
  const v=resolve(c.variable), literal=JSON.stringify(c.value);
  if(!['string','number','boolean'].includes(typeof c.value)||typeof c.value==='number'&&!Number.isFinite(c.value))throw Error('Invalid condition value');
  switch(c.operator){
    case 'eq': return v+' === '+literal;
    case 'neq': return v+' !== '+literal;
    case 'gt': return 'typeof '+v+' === "number" && '+v+' > '+literal;
    case 'gte': return 'typeof '+v+' === "number" && '+v+' >= '+literal;
    case 'lt': return 'typeof '+v+' === "number" && '+v+' < '+literal;
    case 'lte': return 'typeof '+v+' === "number" && '+v+' <= '+literal;
    case 'contains': return 'typeof '+v+' === "string" && '+v+'.includes('+literal+')';
    case 'notContains': return 'typeof '+v+' === "string" && !'+v+'.includes('+literal+')';
    case 'empty': return '('+v+' == null || '+v+' === "")';
    case 'notEmpty': return '('+v+' != null && '+v+' !== "")';
    case 'true': return v+' === true';
    case 'false': return v+' === false';
    default: throw Error('Unknown condition operator');
  }
}
export function conditionLabel(c:VariantCondition):string {
  if(c.actionOnly)return (c.actions??[]).map(a=>a.kind==='toggle'?'Toggle '+a.variable:'Set '+a.variable).join(' → ');
 const op=operatorOptions('boolean').concat(operatorOptions('number'),operatorOptions('string')).find(o=>o.value===c.operator)?.label??c.operator;
  return (c.variable===CURRENT_VARIANT?'Current variant':c.variable)+' '+op+(['true','false','empty','notEmpty'].includes(c.operator)?'':' '+JSON.stringify(c.value));
}

/** Generate a synchronous transaction: later actions and conditions see the
 * updated snapshot immediately, without waiting for a React rerender. */
export function statefulBranch(c:VariantCondition,to:string):string{
 const names=[...new Set((c.actions??[]).map(a=>a.variable))];
 for(const n of names)if(!/^[$A-Z_a-z][$\w]*$/.test(n)||n.startsWith('__')||['constructor','prototype','variant','setVariant','event'].includes(n))throw Error('Invalid state variable');
 const read=(n:string)=>n===CURRENT_VARIANT?'variant':names.includes(n)?'__next['+JSON.stringify(n)+']':n;
 const steps=(c.actions??[]).map(a=>a.kind==='toggle'?read(a.variable)+' = !'+read(a.variable)+';':read(a.variable)+' = '+JSON.stringify(a.value)+';').join(' ');
 return '{ const __next = {'+names.map(n=>JSON.stringify(n)+': '+n).join(', ')+'}; '+steps+
 ' const __target = '+conditionExpression(c,read)+' ? '+JSON.stringify(to)+' : '+(c.elseTo?JSON.stringify(c.elseTo):'null')+
 '; __okestreSetLocal(prev => ({...prev, ...__next})); if (__target && __target !== variant) setVariant(__target); return; }';
}
