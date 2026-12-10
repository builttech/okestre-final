import {expect,it} from 'vitest';
import ts from 'typescript';
import {getToolbarItemConfig} from '@/canvas/drag/toolbar-item-config';
import {parseComponentControlsMeta} from '../components/controls-parser';
import {InMemoryProjectFS,createEmptyProject,installBuiltInCodeComponent,listBuiltInCodeComponents} from './project-fs';
import {OKESTRE_CURSORS} from './default-code-components/OkestreCursors';
it('registers 20 configurable cursor templates and preserves the original four',()=>{
 expect(OKESTRE_CURSORS).toHaveLength(20);
 const registry=listBuiltInCodeComponents().map(c=>c.tag);
 const fs=new InMemoryProjectFS(createEmptyProject());
 for(const tag of ['DesignCursor','BlobCursor','RibbonCursor','SplashCursor'])expect(registry).toContain(tag);
 for(const [path,source] of OKESTRE_CURSORS){
   const tag=path.slice(11,-4);
   expect(registry).toContain(tag);
   expect(getToolbarItemConfig('cs-okestre'+tag)?.elementType).toBe(tag);
   expect(installBuiltInCodeComponent(fs,tag)).toBe(true);
   expect(fs.readFile(path)).toBe(source);
   const controls=parseComponentControlsMeta(source)?.controls;
   expect(controls?.scope.type).toBe('select');
   expect(controls?.hideNative.default).toBe(false);
   expect(controls?.size.type).toBe('number');
   expect(ts.transpileModule(source,{fileName:path,reportDiagnostics:true,compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).diagnostics?.filter(d=>d.category===ts.DiagnosticCategory.Error)).toEqual([]);
 }
 const [path]=OKESTRE_CURSORS[0];fs.writeFile(path,'// customized');installBuiltInCodeComponent(fs,'OkestreMagneticCursor');expect(fs.readFile(path)).toBe('// customized');
});
