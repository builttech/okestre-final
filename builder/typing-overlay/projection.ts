import {parse} from '@babel/parser';
import traverse from '@babel/traverse';
import * as t from '@babel/types';
import {stateVarName} from '../generation/overlay-runtime-effects';
import {typingSource} from './typing-source';

export function projectTyping(source:string){
 if(!source.includes('data-overlay-trigger')||!source.includes('typing')||source.includes('function __okTyping('))return source;
 const ast=parse(source,{sourceType:'module',plugins:['typescript','jsx']});
 const targets=new Map<string,{id:string;target:string;settings:string}>();
 traverse(ast,{JSXOpeningElement(p){
  let id='',config='';
  for(const a of p.node.attributes){
   if(!t.isJSXAttribute(a)||!t.isStringLiteral(a.value))continue;
   if(a.name.name==='data-id')id=a.value.value;
   if(a.name.name==='data-overlay-trigger')config=a.value.value;
  }
  if(!id||!config.includes('typing'))return;
  const value=JSON.parse(config);
  if(value.trigger!=='typing')return;
  const settings=JSON.parse(decodeURIComponent(value.typing||'%7B%7D'));
  targets.set(stateVarName(value.targetId),{id,target:value.targetId,settings:JSON.stringify({
    chars:String(settings.chars??'/@')
  })});
 }});
 const edits:{start:number;end:number;body:string}[]=[];
 traverse(ast,{CallExpression(p){
  const {callee,arguments:args,start,end}=p.node;
  if(!t.isIdentifier(callee)||!['useEffect','useLayoutEffect'].includes(callee.name)||start==null||end==null)return;
  const deps=args[1];
  if(!t.isArrayExpression(deps)||deps.elements.length!==1||!t.isIdentifier(deps.elements[0]))return;
  const name=deps.elements[0].name;
  const item=targets.get(name);
  if(!item||!source.slice(start,end).includes('data-overlay'))return;
  const setter='set'+name[0].toUpperCase()+name.slice(1);
  const lookup=p.scope.hasBinding('ovFind')?'ovFind':'(id:string)=>document.querySelector(\'[data-id="\'+CSS.escape(id)+\'"]\')';
  const body=callee.name+'(()=>__okTyping('+lookup+','+JSON.stringify(item.id)+','+JSON.stringify(item.target)+','+setter+','+item.settings+'),[])';
  // Retain the standard positioner, top layer, dismiss and scroll behavior.
  const original=source.slice(start,end).replace('(focusables()[0] || dialog).focus();','');
  edits.push({start,end,body:body+';\n'+original});
 }});
 if(!edits.length)return source;
 for(const {start,end,body} of edits.sort((a,b)=>b.start-a.start))source=source.slice(0,start)+body+source.slice(end);
 return source+'\n'+typingSource;
}
