import {parse} from '@babel/parser';
import traverse from '@babel/traverse';
import generate from '@babel/generator';
import * as t from '@babel/types';

export type VariantValue=string|number|boolean;
export type CodeVariant={id:string;label:string;props:Record<string,VariantValue>};
export type CodeState={prop:string;label:string};
export type CodeCapabilities={version:1;variants:CodeVariant[];states?:CodeState[];legacyVariants?:CodeVariant[]};
const safeKey=(key:string)=>/^[A-Za-z][A-Za-z0-9_]{0,79}$/.test(key)&&!['constructor','prototype','style','children','ref','className','initialVariant'].includes(key)&&!/^on[A-Z]/.test(key);
export function readCodeCapabilities(source:string):CodeCapabilities|null{
 const blocks=[...source.matchAll(/\/\*\*\s*@codeCapabilities\s+([\s\S]*?)\*\//g)];
 if(!blocks.length)return null;
 if(blocks.length!==1)throw Error('Declare apenas um contrato @codeCapabilities.');
 const raw=JSON.parse(blocks[0][1]);
 if(raw?.version!==1||!Array.isArray(raw.variants)||!raw.variants.length||raw.variants.length>100)throw Error('Contrato de variantes inválido.');
 const ids=new Set<string>();let keys:string|undefined;
 const parseVariants=(rows:any[]):CodeVariant[]=>{keys=undefined;return rows.map((v:any)=>{
  if(typeof v?.id!=='string'||!/^[a-zA-Z][\w-]{0,79}$/.test(v.id)||ids.has(v.id)||['constructor','prototype'].includes(v.id)||typeof v.label!=='string'||!v.label.trim()||v.label.length>100||!v.props||typeof v.props!=='object'||Array.isArray(v.props))throw Error('Variante de código inválida.');
  ids.add(v.id);
  const entries=Object.entries(v.props);
  if(!entries.length||entries.some(([k,x])=>!safeKey(k)||!['string','boolean','number'].includes(typeof x)||typeof x==='number'&&!Number.isFinite(x)))throw Error('Propriedade de variante inválida.');
  const signature=entries.map(([k])=>k).sort().join(',');
  if(keys!==undefined&&keys!==signature)throw Error('Todas as variantes devem definir as mesmas propriedades para restaurar o estado.');
  keys=signature;
  return {id:v.id,label:v.label,props:Object.fromEntries(entries)} as CodeVariant;
 });};
 const variants=parseVariants(raw.variants);
 if(raw.legacyVariants!==undefined&&(!Array.isArray(raw.legacyVariants)||raw.legacyVariants.length>100))throw Error('Variantes legadas inválidas.');
 const legacyVariants=raw.legacyVariants===undefined?undefined:parseVariants(raw.legacyVariants);
 const stateKeys=new Set<string>();
 if(raw.states!==undefined&&(!Array.isArray(raw.states)||raw.states.length>40))throw Error('Estados de código inválidos.');
 const states=raw.states?.map((state:any)=>{
  if(typeof state?.prop!=='string'||!safeKey(state.prop)||stateKeys.has(state.prop)||typeof state.label!=='string'||!state.label.trim()||state.label.length>100)throw Error('Estado de código inválido.');
  stateKeys.add(state.prop);return {prop:state.prop,label:state.label} as CodeState;
 }) as CodeState[]|undefined;
 if(states?.some(state=>variants.some(v=>Object.prototype.hasOwnProperty.call(v.props,state.prop))))throw Error('Variantes visuais não devem sobrescrever estados independentes.');
 return {version:1,variants,...(states?{states}:{}),...(legacyVariants?{legacyVariants}:{})};
}
export function bindCodeCapabilities(source:string):string{
 const caps=readCodeCapabilities(source);if(!caps)return source;
 const ast=parse(source,{sourceType:'module',plugins:['typescript','jsx']});
 let count=0,changed=false;
 traverse(ast,{CallExpression(p){
  if(!t.isIdentifier(p.node.callee,{name:'useRevymeLogicProps'}))return;
  const allowed=p.node.arguments[0];
  if(!t.isArrayExpression(allowed))throw Error('Declare propriedades explícitas para conectar variantes de código.');
  const names=new Set(allowed.elements.flatMap(e=>t.isStringLiteral(e)?[e.value]:[]));
  for(const state of caps.states??[])if(!names.has(state.prop))throw Error('Estado de código não conectável: '+state.prop);
  const allVariants=[...caps.variants,...(caps.legacyVariants??[])];
  for(const v of allVariants)for(const key of Object.keys(v.props))if(!names.has(key))throw Error('Propriedade de variante não conectável: '+key);
  const mapping=t.valueToNode(allVariants.map(v=>({id:v.id,props:v.props}))) as t.Expression;
  if(p.node.arguments.length<2)p.node.arguments.push(t.identifier('undefined'));
  if(p.node.arguments[2]&&generate(p.node.arguments[2]).code===generate(mapping).code){count++;return;}
  p.node.arguments[2]=mapping;changed=true;count++;
 }});
 if(count!==1)throw Error('Não foi encontrada uma raiz única para as variantes de código.');
 return changed?generate(ast,{comments:true}).code:source;
}
export function codeVariantOptions(source:string,selected?:string):{value:string;label:string}[]|null{
 try{const caps=readCodeCapabilities(source);if(!caps)return null;const rows=caps.variants.map(v=>({value:v.id,label:v.label}));const legacy=caps.legacyVariants?.find(v=>v.id===selected);if(legacy)rows.push({value:legacy.id,label:legacy.label+' · legado'});return rows;}catch{return [];}
}
export function codeStateOptions(source:string):{value:string;label:string}[]{
 try{const caps=readCodeCapabilities(source);if(!caps)return [];if(caps.states)return caps.states.map(state=>({value:state.prop,label:state.label}));
 // Compatibility for already connected Button v1 masters: they already expose real boolean props.
 if(caps.variants.some(v=>v.id==='loading'&&v.props.loading===true&&v.props.logicTone==='inherit'))return [{value:'loading',label:'Loading'},{value:'disabled',label:'Disabled'}];
 return [];}catch{return [];}
}
export function validateCodeVariant(source:string,id:string):void{
 const caps=readCodeCapabilities(source);
 if(caps&&![...caps.variants,...(caps.legacyVariants??[])].some(v=>v.id===id))throw Error('Variante de código não encontrada: '+id);
}
