import {describe,it,expect} from 'vitest';
import {removeTextVariableInCode} from './variable-ops';
import {detachTextVariableForVariantInCode} from '../generation/generator-crud';
import {parseJSXToNodes} from '../parsing/parser';
import {parseJSX} from '../parsing/ast-utils';
const source=(tag:string)=>`import React from 'react';
import {RevymeSplitText} from '@revyme/runtime';
const variantConfig=[{name:'default',label:'Default',x:0,y:0,isPrimary:true},{name:'open',label:'Open',x:200,y:0}];
export default function Card({initialVariant='default',content='Original text'}){
 return <div data-id="root"><h2 data-id="title" data-text-anim='{"animationType":"word","opacity":0}'><${tag} spec={{animationType:'word',opacity:0}}>{content}</${tag}></h2><p data-id="other">{content}</p></div>;
}`;
describe('disconnect animated text variables',()=>{
 for(const tag of ['RevymeSplitText','RevymeHoverSplitText','RevymeVerticalTextRoll']){
 it('unbinds '+tag+' without removing the effect or another binding',()=>{
  const result=removeTextVariableInCode(source(tag),'title','content','');
  const nodes=parseJSXToNodes(result);
  expect(nodes.get('title')?.textVariable).toBeUndefined();
  expect(nodes.get('title')?.textContent).toBe('Original text');
  expect(nodes.get('other')?.textVariable).toBe('content');
  expect(result).toContain('<'+tag);
  expect(result).toContain('data-text-anim');
  expect(parseJSX(result)).not.toBeNull();
 });
 it('detaches only the selected variant in '+tag,()=>{
  const result=detachTextVariableForVariantInCode(source(tag),'title','open','content','Open text');
  const node=parseJSXToNodes(result).get('title');
  expect(node?.conditionalText?.open).toBe('Open text');
  expect(node?.textVariable).toBe('content');
  expect(result).toContain('<'+tag);
 });
 }
 it('keeps literal markup and braces as text after unbinding',()=>{
  const result=removeTextVariableInCode(source('RevymeSplitText'),'title','content','A < B & {C}');
  expect(parseJSX(result)).not.toBeNull();
  expect(parseJSXToNodes(result).get('title')?.textContent).toBe('A < B & {C}');
 });
});
