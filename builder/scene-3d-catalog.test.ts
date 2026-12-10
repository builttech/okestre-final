import {expect,it} from 'vitest';
import ts from 'typescript';
import {getToolbarItemConfig} from '@/canvas/drag/toolbar-item-config';
import {CREATIVE_CATEGORIES} from '@/shared/insert-items/element-data';
import {parseComponentControlsMeta} from '../components/controls-parser';
import {InMemoryProjectFS,createEmptyProject,installBuiltInCodeComponent,listBuiltInCodeComponents} from './project-fs';
import {OKESTRE_3D_ELEMENTS} from './default-code-components/Okestre3DElements';
import {OKESTRE_WEBGL_ELEMENTS,THREE_ENGINE_PATH,THREE_ENGINE_SOURCE,repairThreeEngine} from './default-code-components/OkestreWebGL';
it('registers nine native creative 3D elements, preserves user edits, and generates valid portable TSX',()=>{
 const idx=CREATIVE_CATEGORIES.findIndex(c=>c.id==='creative-noises');
 const category=CREATIVE_CATEGORIES[idx+1];
 expect(category.id).toBe('creative-3d');
 const items=category.sections.flatMap(s=>s.items);
 expect(items).toHaveLength(14);
 expect(new Set(items.map(i=>i.id)).size).toBe(14);
 const registry=listBuiltInCodeComponents().map(c=>c.tag);
 const fs=new InMemoryProjectFS(createEmptyProject());
 for(const [path,source] of OKESTRE_3D_ELEMENTS){
   const tag=path.slice(11,-4);
   expect(registry).toContain(tag);
   expect(getToolbarItemConfig('cs-okestre'+tag)?.elementType).toBe(tag);
   expect(installBuiltInCodeComponent(fs,tag)).toBe(true);
   expect(fs.readFile(path)).toBe(source);
   const controls=parseComponentControlsMeta(source)?.controls;
   expect(controls?.zoom.type).toBe('number');
   expect(controls?.interactive.type).toBe('toggle');
   expect(ts.transpileModule(source,{fileName:path,reportDiagnostics:true,compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).diagnostics?.filter(d=>d.category===ts.DiagnosticCategory.Error)).toEqual([]);
 }
 const [path,source]=OKESTRE_3D_ELEMENTS[0];
 expect(source).toContain('Brazil');expect(source).toContain('Natural Earth');
 fs.writeFile(path,'// customized');installBuiltInCodeComponent(fs,'OkestreInteractiveGlobe3D');expect(fs.readFile(path)).toBe('// customized');
});

it('installs five WebGL presets with one portable Three.js dependency, including restore and custom source preservation',()=>{
 const fs=new InMemoryProjectFS(createEmptyProject());
 expect(OKESTRE_WEBGL_ELEMENTS).toHaveLength(5);
 expect(fs.readFile(THREE_ENGINE_PATH)==null).toBe(true);
 for(const [path,source] of OKESTRE_WEBGL_ELEMENTS){
  const tag=path.slice(11,-4);
  expect(getToolbarItemConfig('cs-okestre'+tag)?.elementType).toBe(tag);
  expect(installBuiltInCodeComponent(fs,tag)).toBe(true);
  expect(fs.readFile(path)).toBe(source);
  expect(fs.readFile(THREE_ENGINE_PATH)).toBe(THREE_ENGINE_SOURCE);
  expect(parseComponentControlsMeta(source)?.controls.light.type).toBe('number');
  expect(ts.transpileModule(source,{fileName:path,reportDiagnostics:true,compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).diagnostics?.filter(d=>d.category===ts.DiagnosticCategory.Error)).toEqual([]);
 }
 const map=new Map(OKESTRE_WEBGL_ELEMENTS);
 expect(repairThreeEngine(map)).toEqual([THREE_ENGINE_PATH]);
 expect(map.get(THREE_ENGINE_PATH)).toBe(THREE_ENGINE_SOURCE);
 map.set(THREE_ENGINE_PATH,'// custom');expect(repairThreeEngine(map)).toEqual([]);expect(map.get(THREE_ENGINE_PATH)).toBe('// custom');
 expect(THREE_ENGINE_SOURCE).toContain('Three.js 0.180.0');
});

it('uses existing native list controls for geographic markers and connections, and material controls for generated meshes',()=>{
 const map=OKESTRE_3D_ELEMENTS.find(([path])=>path.includes('WorldMap'))!;
 const network=OKESTRE_3D_ELEMENTS.find(([path])=>path.includes('NetworkGlobe'))!;
 const mapControls=parseComponentControlsMeta(map[1])!.controls;
 const networkControls=parseComponentControlsMeta(network[1])!.controls;
 expect(mapControls.markers.type).toBe('objectList');
 expect(mapControls.markers.item?.controls.lat.min).toBe(-90);
 expect(mapControls.markers.item?.controls.lon.max).toBe(180);
 expect(networkControls.markers.default).toHaveLength(3);
 expect(networkControls.connections.type).toBe('objectList');
 expect(networkControls.connectionMode.default).toBe('automatic');
 expect(map[1]).toContain("typeof raw==='string'?JSON.parse(raw):raw");
 for(const [path,source] of OKESTRE_WEBGL_ELEMENTS.filter(([path])=>!path.includes('ModelViewer'))){
   const controls=parseComponentControlsMeta(source)!.controls;
   expect(controls.roughness.type).toBe('number');
   expect(controls.metalness.max).toBe(1);
   expect(controls.wireframe.type).toBe('toggle');
 }
});
