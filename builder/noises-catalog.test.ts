import {expect,it} from 'vitest';
import ts from 'typescript';
import {getToolbarItemConfig} from '@/canvas/drag/toolbar-item-config';
import {CATEGORIES,CREATIVE_CATEGORIES} from '@/shared/insert-items/element-data';
import {parseComponentControlsMeta} from '../components/controls-parser';
import {InMemoryProjectFS,createEmptyProject,installBuiltInCodeComponent,listBuiltInCodeComponents} from './project-fs';
import {OKESTRE_NOISES} from './default-code-components/OkestreNoises';
it('moves the six original noises and registers twenty new native presets',()=>{
 const idx=CREATIVE_CATEGORIES.findIndex(c=>c.id==='creative-cursors');
 const category=CREATIVE_CATEGORIES[idx+1];
 expect(category.id).toBe('creative-noises');
 const items=category.sections.flatMap(s=>s.items);
 expect(items).toHaveLength(26);
 expect(new Set(items.map(i=>i.id)).size).toBe(26);
 expect(CATEGORIES.find(c=>c.id==='utility')?.sections.some(s=>s.id==='noises')).toBe(false);
 for(const id of ['cs-filmGrain','cs-staticNoise','cs-perlinNoise','cs-halftone','cs-scanlines','cs-chromaticNoise']){expect(items.some(i=>i.id===id)).toBe(true);expect(getToolbarItemConfig(id)).toBeTruthy();}
 expect(OKESTRE_NOISES).toHaveLength(20);
 const registry=listBuiltInCodeComponents().map(c=>c.tag);
 const fs=new InMemoryProjectFS(createEmptyProject());
 for(const [path,source] of OKESTRE_NOISES){
   const tag=path.slice(11,-4);
   expect(registry).toContain(tag);
   expect(getToolbarItemConfig('cs-okestre'+tag)?.elementType).toBe(tag);
   expect(installBuiltInCodeComponent(fs,tag)).toBe(true);
   expect(fs.readFile(path)).toBe(source);
   const controls=parseComponentControlsMeta(source)?.controls;
   expect(controls?.seed.type).toBe('number');
   expect(controls?.blendMode.type).toBe('select');
   expect(ts.transpileModule(source,{fileName:path,reportDiagnostics:true,compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).diagnostics?.filter(d=>d.category===ts.DiagnosticCategory.Error)).toEqual([]);
 }
 const [path]=OKESTRE_NOISES[0];fs.writeFile(path,'// customized');installBuiltInCodeComponent(fs,'OkestreSimplexNoise');expect(fs.readFile(path)).toBe('// customized');
});
