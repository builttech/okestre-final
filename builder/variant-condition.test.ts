import { describe,it,expect } from 'vitest';
import { conditionExpression,conditionVariables,conditionValid,ruleVariables,CURRENT_VARIANT,statefulBranch } from './variant-condition';
import { parseConnections,serializeConnections,generateConnectionCode,removeConnectionsForVariantInCode,type Connection } from './connection-config';
import { parseJSX } from '@/code/parsing/ast-utils';
const source=`import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
const variantConfig=[{name:'default',x:0,y:0},{name:'selected',x:0,y:100},{name:'disabled',x:0,y:200}];
function Card({initialVariant='default',selected=false}) {
  return <motion.div data-id="root" variants={{default:{},selected:{},disabled:{}}} initial={initialVariant} animate={initialVariant}/>;
}
export default Card;
`;
const rule:Connection={from:'default',to:'selected',trigger:'click',condition:{variable:'selected',operator:'true',value:true,elseTo:'disabled'}};
describe('Conditional variant edges',()=>{
 it('preserves legacy edges and typed metadata including escaped punctuation',()=>{
   const other:Connection={from:'selected',to:'default',trigger:'click'};
   const text:Connection={...rule,condition:{variable:'message',operator:'eq',value:'a: b ]; "quote" \'test\'',elseTo:'disabled'}};
   expect(parseConnections(serializeConnections([other,text]))).toEqual([other,text]);
 });
 it('only offers compatible primitive variables and operators',()=>{
   const vars=conditionVariables([{name:'selected',defaultValue:'false',varType:'boolean'},{name:'count',defaultValue:'2',varType:'number'},{name:'message',defaultValue:'Hello',varType:'plainText'},{name:'initialVariant',defaultValue:'default'},{name:'event',defaultValue:null,varType:'event'}]);
   expect(vars.map(v=>v.type)).toEqual(['boolean','number','string']);
   expect(conditionValid(rule.condition!,vars,['default','disabled','selected'])).toBe(true);
   expect(conditionValid({...rule.condition!,operator:'gt'},vars,['disabled'])).toBe(false);
   expect(conditionValid({...rule.condition!,elseTo:'missing'},vars,['disabled'])).toBe(false);
   expect(()=>conditionExpression({...rule.condition!,variable:'window.alert()'})).toThrow();
 });
 it('generates executable true and false branches gated by current variant',()=>{
   const code=generateConnectionCode(source,[rule]);
   expect(parseJSX(code)).toBeTruthy();
   const handler=code.match(/onTap=\{(\(\) => \{ const _n = .*?; if \(_n\) setVariant\(_n\); \})\}/)?.[1];
   expect(handler).toBeTruthy();
   for(const [variant,selected,expected] of [['default',true,'selected'],['default',false,'disabled'],['selected',true,undefined]]){
     let next:string|undefined;
     new Function('variant','selected','setVariant','return '+handler)(variant,selected,(v:string)=>{next=v;})();
     expect(next).toBe(expected);
   }
 });
 it('false branch can remain in current variant and deleting false target removes rule',()=>{
   const code=generateConnectionCode(source,[{...rule,condition:{variable:'selected',operator:'true',value:true}}]);
   expect(code).toContain('selected === true ? "selected" : null');
   const full=generateConnectionCode(source.replace('function Card',serializeConnections([rule])+'\nfunction Card'),[rule]);
   const removed=removeConnectionsForVariantInCode(full,'disabled');
   expect(parseConnections(removed)).toEqual([]);
   expect(removed).not.toContain('onTap=');
 });
});

describe('State actions',()=>{
 const toggled:Connection={...rule,condition:{...rule.condition!,actions:[{kind:'toggle',variable:'selected'}]}};
 it('allows a current-variant condition without defining a prop',()=>{
  const vars=ruleVariables([]);
  expect(conditionValid({variable:CURRENT_VARIANT,operator:'eq',value:'default'},vars,['default'])).toBe(true);
  expect(conditionExpression({variable:CURRENT_VARIANT,operator:'eq',value:'default'})).toBe('variant === "default"');
 });
 it('roundtrips nested action arrays and escaped text safely',()=>{
  const edge:Connection={...rule,condition:{...rule.condition!,actions:[{kind:'set',variable:'message',value:'a ]; b'},{kind:'toggle',variable:'selected'}]}};
  const serialized=serializeConnections([edge]);
  expect(parseConnections(serialized)).toEqual([edge]);
  expect(parseJSX(serialized)).toBeTruthy();
 });
 it('applies actions in order and evaluates the new value synchronously',()=>{
  const condition={...rule.condition!,actions:[{kind:'set' as const,variable:'selected',value:false},{kind:'toggle' as const,variable:'selected'}]};
  const handler=new Function('variant','selected','__okestreSetLocal','setVariant',statefulBranch(condition,'selected'));
  let local={selected:false},next='';
  handler('default',false,(update:any)=>{local=update(local);},(v:string)=>{next=v;});
  expect(local.selected).toBe(true);expect(next).toBe('selected');
  handler('default',false,()=>{},()=>{});
 });
 it('uses an independent React state per instance and regenerates without duplicate hooks',()=>{
  const result=generateConnectionCode(source,[toggled]);
  expect(parseJSX(result)).toBeTruthy();
  expect(result).toContain('useState<Record<string, any>>({})');
  expect(result).toContain('selected = __okestreLocal["selected"]');
  expect(result).toContain('__next["selected"] = !__next["selected"]');
  expect(generateConnectionCode(result,[toggled]).match(/@okestre-local-state:start/g)).toHaveLength(1);
  const ordinary=generateConnectionCode(result,[rule]);
  expect(ordinary).not.toContain('@okestre-local-state:start');
  expect(ordinary).not.toContain('__okestreSetLocal');
  expect(parseJSX(ordinary)).toBeTruthy();
 });
 it('rejects incompatible actions and protects read-only current variant',()=>{
  const vars=ruleVariables([{name:'selected',defaultValue:'false',varType:'toggle'},{name:'count',defaultValue:'2',varType:'number'}]);
  expect(conditionValid(toggled.condition!,vars,['disabled'])).toBe(true);
  expect(conditionValid({...rule.condition!,actions:[{kind:'toggle',variable:'count'}]},vars,['disabled'])).toBe(false);
  expect(conditionValid({...rule.condition!,actions:[{kind:'set',variable:CURRENT_VARIANT,value:'default'}]},vars,['disabled'])).toBe(false);
 });
});
