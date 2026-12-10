import {describe,it,expect} from 'vitest';
import ts from 'typescript';
import {parseJSX} from '../parsing/ast-utils';
import {CURSOR_LIBRARY_TAGS,CURSOR_LIBRARY_HOST,readLibraryCursor,setLibraryCursorInCode,ensureLibraryCursorHostInLayout,buildLibraryCursorHost,readCursorSettings,writeCursorSettings} from './cursor-library-gen';
import {cursorControls,normalizeCursorSettings,readCursorPresets} from './cursor-library-settings';
import {ensureLayoutFile} from './metadata-gen';
import {getComponentCursorForNode} from '../parsing/cursor-parser';
import {InMemoryProjectFS,createEmptyProject,installBuiltInCodeComponent,listBuiltInCodeComponents} from '../project/project-fs';

const source=`'use client';
import React from 'react';
export default function Page(){return <div data-id="root"><button data-id="target" style={{cursor:'pointer'}} onClick={()=>{}}>Read more</button><div data-id="other"/><input data-id="input" /></div>;}
`;
describe('library cursor bindings',()=>{
 it('shares the registered catalog with Creative Cursors, including original presets',()=>{
  const catalog=listBuiltInCodeComponents();
  expect(CURSOR_LIBRARY_TAGS).toHaveLength(24);
  expect(new Set(CURSOR_LIBRARY_TAGS).size).toBe(24);
  const fs=new InMemoryProjectFS(createEmptyProject());
  for(const tag of CURSOR_LIBRARY_TAGS){
   expect(catalog.some(c=>c.tag===tag)).toBe(true);
   expect(installBuiltInCodeComponent(fs,tag)).not.toBeNull();
   expect(fs.readFile('components/'+tag+'.tsx')).toBeTruthy();
  }
 });
 it('adds, replaces and removes a cursor without touching CSS, handlers, children or siblings',()=>{
  const applied=setLibraryCursorInCode(source,'target','OkestreGlowCursor');
  expect(readLibraryCursor(applied,'target')).toBe('OkestreGlowCursor');
  expect(readLibraryCursor(applied,'other')).toBeNull();
  expect(applied).toContain("style={{cursor:'pointer'}}");
  expect(applied).toContain('onClick={()=>{}}>Read more');
  expect(parseJSX(applied)).not.toBeNull();
  expect(setLibraryCursorInCode(applied,'target','OkestreGlowCursor')).toBe(applied);
  const changed=setLibraryCursorInCode(applied,'target','OkestreNeonCursor');
  expect(readLibraryCursor(changed,'target')).toBe('OkestreNeonCursor');
  expect(changed).not.toContain('OkestreGlowCursor');
  expect(setLibraryCursorInCode(changed,'target',null)).toBe(source);
 });
 it('works on frames, self-closing elements and component instances; rejects unknown presets',()=>{
  for(const id of ['root','other','input']){
   const changed=setLibraryCursorInCode(source,id,'OkestreTrailCursor');
   expect(readLibraryCursor(changed,id)).toBe('OkestreTrailCursor');
   expect(parseJSX(changed)).not.toBeNull();
   expect(setLibraryCursorInCode(changed,id,null)).toBe(source);
  }
  const component=source.replace('<input data-id="input" />','<Custom data-id="input" />');
  expect(readLibraryCursor(setLibraryCursorInCode(component,'input','DesignCursor'),'input')).toBe('DesignCursor');
  expect(setLibraryCursorInCode(source,'missing','DesignCursor')).toBe(source);
  expect(setLibraryCursorInCode(source,'target','Unregistered')).toBe(source);
 });
 it('keeps a previously configured component cursor intact',()=>{
  const old=source.replace('style={{cursor:', '{...withCursor(MyCursor,{mode:"follow"})} style={{cursor:');
  const changed=setLibraryCursorInCode(old,'target','OkestreNeonCursor');
  const {callStart,callEnd,...before}=getComponentCursorForNode(old,'target')!;
  const {callStart:newStart,callEnd:newEnd,...after}=getComponentCursorForNode(changed,'target')!;
  expect(after).toEqual(before);
  expect(changed.slice(newStart,newEnd)).toBe(old.slice(callStart,callEnd));
  expect(setLibraryCursorInCode(changed,'target',null)).toBe(old);
 });
 it('mounts one shared host in layout without changing providers, metadata or CursorPortal',()=>{
  const old=ensureLayoutFile().replace('</body>','<CursorPortal /></body>');
  const next=ensureLibraryCursorHostInLayout(old);
  expect(next).toContain('<CursorPortal />');
  expect(next).toContain('<Providers>{children}</Providers>');
  expect(next).toContain('export const metadata');
  expect(next.match(/<OkestreCursorLibraryHost \/>/g)).toHaveLength(1);
  expect(next).toContain('@/lib/okestre-cursor-library');
  expect(parseJSX(next)).not.toBeNull();
  expect(ensureLibraryCursorHostInLayout(next)).toBe(next);
 });
 it('generates valid local runtime with all presets and preserves earlier imports',()=>{
  let host:string|null=null;
  for(const tag of CURSOR_LIBRARY_TAGS){
   host=buildLibraryCursorHost(host,tag);
   expect(host).not.toBeNull();
  }
  const code=host!;
  for(const tag of CURSOR_LIBRARY_TAGS)expect(code).toContain("from '@/components/"+tag+"'");
  expect(code).toContain("target?.closest('['+ATTR+']')");
  expect(code).toContain('pointerEvents');
  expect(code).toContain('prefers-reduced-motion');
  expect(code).toContain('removeEventListener');
  expect(ts.transpileModule(code,{fileName:CURSOR_LIBRARY_HOST,reportDiagnostics:true,compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).diagnostics?.filter(d=>d.category===ts.DiagnosticCategory.Error)).toEqual([]);
  expect(buildLibraryCursorHost(code,'DesignCursor')).toBe(code);
  expect(buildLibraryCursorHost('// custom source','DesignCursor')).toBeNull();
 });
});

describe('cursor customization',()=>{
 it('uses real metadata for every preset and validates values',()=>{
  for(const tag of CURSOR_LIBRARY_TAGS){
   const schema=cursorControls(tag);
   expect(Object.keys(schema).length).toBeGreaterThan(4);
   expect(schema.scope).toBeUndefined();
   expect(schema.targetSelector).toBeUndefined();
   const defaults=Object.fromEntries(Object.entries(schema).map(([k,v])=>[k,v.default]));
   expect(normalizeCursorSettings(tag,defaults)).toEqual(defaults);
  }
  expect(normalizeCursorSettings('OkestreNeonCursor',{size:10000,opacity:-1,color:'var(--color-text)',unknown:'bad',hideNative:true,scope:'page'})).toEqual({size:500,opacity:0,color:'var(--color-text)',hideNative:true});
  expect(normalizeCursorSettings('DesignCursor',{cursorColor:'red" onload="bad'})).toEqual({});
 });
 it('persists independently per element and discards settings when replacing or removing the cursor',()=>{
  let code=setLibraryCursorInCode(source,'target','OkestreNeonCursor');
  code=setLibraryCursorInCode(code,'other','OkestreNeonCursor');
  code=writeCursorSettings(code,'target','OkestreNeonCursor',null,{size:66,color:'#ff0000',glow:4});
  code=writeCursorSettings(code,'other','OkestreNeonCursor',null,{size:24,color:'#00ff00'});
  expect(readCursorSettings(code,'target','OkestreNeonCursor').base).toEqual({size:66,color:'#ff0000',glow:4});
  expect(readCursorSettings(code,'other','OkestreNeonCursor').base).toEqual({size:24,color:'#00ff00'});
  expect(parseJSX(code)).not.toBeNull();
  const replaced=setLibraryCursorInCode(code,'target','OkestreGlowCursor');
  expect(readCursorSettings(replaced,'target','OkestreGlowCursor').base).toEqual({});
  expect(readCursorSettings(replaced,'other','OkestreNeonCursor').base.size).toBe(24);
  expect(readCursorSettings(setLibraryCursorInCode(code,'target',null),'target','OkestreNeonCursor').base).toEqual({});
 });
 it('keeps sparse variant overrides with live discriminator and inherits base changes',()=>{
  let code=setLibraryCursorInCode(source.replace('function Page(){','function Page({initialVariant="default"}){ const variant=initialVariant;'),'target','OkestreNeonCursor');
  code=writeCursorSettings(code,'target','OkestreNeonCursor',null,{size:40,color:'#ff0000'});
  code=writeCursorSettings(code,'target','OkestreNeonCursor','open',{size:70});
  code=writeCursorSettings(code,'target','OkestreNeonCursor','hover',{glow:5});
  code=writeCursorSettings(code,'target','OkestreNeonCursor',null,{size:50,color:'#0000ff'});
  expect(code).toContain('variant === "open"');
  expect(readCursorSettings(code,'target','OkestreNeonCursor')).toEqual({base:{size:50,color:'#0000ff'},overrides:{open:{size:70},hover:{glow:5}}});
  code=writeCursorSettings(code,'target','OkestreNeonCursor','open',null);
  expect(readCursorSettings(code,'target','OkestreNeonCursor').overrides).toEqual({hover:{glow:5}});
  expect(parseJSX(code)).not.toBeNull();
 });
 it('validates named presets and upgrades managed runtime without dropping installed cursors',()=>{
  expect(readCursorPresets(JSON.stringify([{id:'a',name:'Brand',tag:'OkestreNeonCursor',settings:{color:'#ff0000',bogus:1}},{id:'b',name:'Unknown',tag:'Bogus',settings:{}}]))).toEqual([{id:'a',name:'Brand',tag:'OkestreNeonCursor',settings:{color:'#ff0000'}}]);
  const old="// @okestre-managed-cursor-library\nimport DesignCursor from '@/components/DesignCursor';";
  const host=buildLibraryCursorHost(old,'OkestreNeonCursor')!;
  expect(host).toContain('data-okestre-cursor-settings');
  expect(host).toContain('data-okestre-cursor-override');
  expect(host).toContain('componentProps(configured.settings)');
  expect(host).toContain('getComputedStyle(el).getPropertyValue');
  expect(host).toContain("import DesignCursor from '@/components/DesignCursor'");
  expect(parseJSX(host)).not.toBeNull();
 });
});
