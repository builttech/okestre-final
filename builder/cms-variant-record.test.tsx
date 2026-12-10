import React from 'react';
import * as jsxRuntime from 'react/jsx-runtime';
import {renderToStaticMarkup} from 'react-dom/server';
import ts from 'typescript';
import {describe,it,expect} from 'vitest';
import {parseJSXToNodes} from '../parsing/parser';
import {writeResponsiveListConfigInCode} from './cms-responsive-gen';
import {planQueryRecord,effectiveQueryFilter,effectiveQueryRecord,recordFromFilter} from './cms-variant-record';
import {generateConnectionCode} from '../variants/connection-config';
import {buildSourceExport} from '../project/source-export';

const rows=[{_id:'a',title:'Strategy',cover:'/a.png'},{_id:'b',title:'Product',cover:'/b.png'},{_id:'c',title:'Software',cover:'/c.png'}];
const source=`'use client';
import React,{useState,useEffect} from 'react';
import {motion} from 'framer-motion';
import records from '@/cms/services.json';
const variantConfig=[{name:'default',label:'Strategy',x:0,y:0,isPrimary:true},{name:'product',label:'Product',x:300,y:0},{name:'software',label:'Software',x:600,y:0}];
export default function Card({initialVariant='default'}){
 const [variant, setVariant] = useState(initialVariant);
 return <motion.div data-id="root" data-variant={variant}><div data-id="query">{records.filter(item => item._id === 'a').slice(0,1).map((item,idx)=><div data-id="row" key={idx}><p data-id="title">{item.title}</p><img data-id="cover" src={item.cover}/></div>)}</div><span data-id="stable">Static</span></motion.div>;
}`;
function render(code:string,variant='default',data=rows){
 const compiled=ts.transpileModule(code,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
 const mod={exports:{} as {default:React.ComponentType<any>}};
 new Function('require','module','exports',compiled)((id:string)=>{
  if(id==='react')return React;
  if(id==='react/jsx-runtime')return jsxRuntime;
  if(id==='framer-motion')return {motion:{div:'div'}};
  if(id==='@/cms/services.json')return data;
  if(id==='@revyme/runtime')return {localizeRows:(r:any[])=>r};
  throw Error('Unknown import '+id);
 },mod,mod.exports);
 return renderToStaticMarkup(React.createElement(mod.exports.default,{initialVariant:variant}));
}
const query=(code:string)=>parseJSXToNodes(code).get('query')!.collectionList!;
const edit=(code:string,variant:string|null,record:string,reset=false)=>writeResponsiveListConfigInCode(code,'query','services',planQueryRecord(query(code),variant,record,reset),{variantArg:'initialVariant',limit:1});
describe('CMS Single Record scoped to a component variant',()=>{
 it('isolates primary, secondary and third variant, preserving alias and live state',()=>{
  let code=edit(source,'product','b');
  expect(effectiveQueryRecord(query(code))).toBe('a');
  expect(effectiveQueryRecord(query(code),'product')).toBe('b');
  expect(render(code)).toContain('>Strategy<');
  expect(render(code,'product')).toContain('>Product<');
  expect(render(code,'product')).not.toContain('>Strategy<');
  expect(render(code,'product')).toContain('/b.png');
  expect(render(code,'software')).toContain('>Strategy<');
  code=edit(code,'software','c');
  expect(render(code,'software')).toContain('>Software<');
  expect(render(code,'product')).toContain('>Product<');
  code=edit(code,null,'c');
  expect(render(code)).toContain('>Software<');
  expect(render(code,'product')).toContain('>Product<');
  expect(render(code,'product',rows.filter(r=>r._id!=='b'))).not.toContain('>Strategy<');
 });
 it('explicit first matching record does not inherit the primary ID; reset restores inheritance',()=>{
  let code=edit(source,null,'c');
  code=edit(code,'product','');
  expect(query(code).variantConfigs?.product?.recordId).toBe('');
  expect(render(code,'product')).toContain('>Strategy<');
  expect(render(code)).toContain('>Software<');
  code=edit(code,'product','',true);
  expect(query(code).variantConfigs?.product).toBeUndefined();
  expect(render(code,'product')).toContain('>Software<');
 });
 it('preserves unrelated sort overrides and viewport filters',()=>{
  const cfg=planQueryRecord({filterGroup:{combinator:'and',filters:[{field:'_id',operator:'equals',value:'a'}]},variantConfigs:{product:{sort:[{field:'title',direction:'desc'}]},software:{filterGroup:{combinator:'and',filters:[{field:'_id',operator:'equals',value:'c'}]}}},responsive:{768:{sort:[{field:'title',direction:'asc'}]}}},'product','b');
  expect(cfg.variants.product.sort).toEqual([{field:'title',direction:'desc'}]);
  expect(cfg.variants.software.recordId).toBe('c');
  expect(cfg.viewport[768].sort).toEqual([{field:'title',direction:'asc'}]);
 });
 it('resetting a record override preserves custom filters and sort',()=>{
  const cfg=planQueryRecord({recordId:'a',filterGroup:null,variantConfigs:{product:{recordId:'b',filterGroup:{combinator:'or',filters:[{field:'title',operator:'contains',value:'Pro'}]},sort:[{field:'title',direction:'desc'}]}}},'product','',true);
  expect(cfg.variants.product.recordId).toBeUndefined();
  expect(cfg.variants.product.filterGroup?.combinator).toBe('or');
  expect(cfg.variants.product.filterGroup?.filters).toEqual([{field:'title',operator:'contains',value:'Pro'}]);
  expect(cfg.variants.product.sort).toEqual([{field:'title',direction:'desc'}]);
  expect(effectiveQueryRecord({recordId:'c',variantConfigs:cfg.variants},'product')).toBe('c');
 });
 it('works with no pre-existing interactions and retains the initialVariant discriminator',()=>{
  const code=edit(source.replace(' const [variant, setVariant] = useState(initialVariant);','').replace('data-variant={variant}','data-variant={initialVariant}'),'product','b');
  expect(render(code,'product')).toContain('>Product<');
  expect(code).toContain(', initialVariant, ');
 });
 it('retains localized source and parser context when upgrading and resetting',()=>{
  const localized=source.replace("import records from", "import {localizeRows} from '@revyme/runtime';\nimport records from").replace('records.filter','localizeRows(records, "pt").filter');
  const code=edit(localized,'product','b');
  expect(code).toContain('__applyListConfig(localizeRows(records, "pt"),');
  expect(query(code).source).toBe('services');
  expect(parseJSXToNodes(code).get('stable')?.isCollectionTemplate).toBeFalsy();
  expect(render(code,'product')).toContain('>Product<');
  expect(edit(code,'product','',true)).toContain('localizeRows(records, "pt")');
  expect(render(edit(code,'product','',true),'product')).toContain('>Strategy<');
 });
});
