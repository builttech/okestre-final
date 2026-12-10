import { expect, it } from 'vitest';
import ts from 'typescript';
import { getToolbarItemConfig } from '@/canvas/drag/toolbar-item-config';
import { parseComponentControlsMeta } from '../components/controls-parser';
import { InMemoryProjectFS,createEmptyProject,installBuiltInCodeComponent,listBuiltInCodeComponents } from './project-fs';
import { OKESTRE_TEXT_EFFECTS } from './default-code-components/OkestreTextEffects';

it('registers twenty independent, compilable, configurable text effects without replacing custom components',()=>{
 expect(OKESTRE_TEXT_EFFECTS).toHaveLength(20);
 const registry=listBuiltInCodeComponents().map(c=>c.tag);
 const fs=new InMemoryProjectFS(createEmptyProject());
 for(const [path,source] of OKESTRE_TEXT_EFFECTS){
   const tag=path.slice('components/'.length,-4);
   expect(registry).toContain(tag);
   expect(getToolbarItemConfig('cs-okestre'+tag)?.elementType).toBe(tag);
   expect(installBuiltInCodeComponent(fs,tag)).toBe(true);
   expect(fs.readFile(path)).toBe(source);
   const controls=parseComponentControlsMeta(source)?.controls;
   expect(controls?.text.type).toBe('text');
   expect(controls?.fontSize.type).toBe('number');
   const result=ts.transpileModule(source,{fileName:path,reportDiagnostics:true,compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}});
   expect(result.diagnostics?.filter(d=>d.category===ts.DiagnosticCategory.Error)).toEqual([]);
 }
 expect(registry).toContain('MorphingText');
 expect(registry).toContain('TypingText');
 const [path]=OKESTRE_TEXT_EFFECTS[0];
 const customized='export default function Customized(){return null}';
 fs.writeFile(path,customized);
 installBuiltInCodeComponent(fs,'BlurText');
 expect(fs.readFile(path)).toBe(customized);
});
