import {describe,it,expect} from 'vitest';
import {repairCursorLibraryDependencies,isManagedCursorHost,CURSOR_HOST_PATH} from './cursor-library-repair';
import {cursorTemplates} from '../generation/cursor-library-settings';

const host = "'use client';\nimport OkestreInvertedCursor from '@/components/OkestreInvertedCursor';\nimport OkestreAdaptiveCursor from '@/components/OkestreAdaptiveCursor';\nimport CustomCursor from '@/components/CustomCursor';\nconst LEGACY: Record<string,unknown> = {};\nconst MODERN: Record<string,unknown> = {OkestreInvertedCursor,OkestreAdaptiveCursor};\nconst ATTR='data-okestre-library-cursor';\nconst ACTIVE='data-okestre-library-active';\nexport default function OkestreCursorLibraryHost(){return null;}";
describe('repair generated cursor host dependencies',()=>{
 it('repairs the markerless older host without changing existing user sources',()=>{
  const files=new Map([[CURSOR_HOST_PATH,host],['components/OkestreAdaptiveCursor.tsx','custom source'],['app/page.client.tsx','user page'],['cms/items.json','[1]'],['app/globals.css','user theme']]);
  const before=new Map(files);
  expect(isManagedCursorHost(host)).toBe(true);
  expect(repairCursorLibraryDependencies(files)).toEqual(['components/OkestreInvertedCursor.tsx']);
  expect(files.get('components/OkestreInvertedCursor.tsx')).toBe(cursorTemplates.OkestreInvertedCursor);
  for(const [path,source] of before)expect(files.get(path)).toBe(source);
  expect(files.has('components/CustomCursor.tsx')).toBe(false);
  expect(repairCursorLibraryDependencies(files)).toEqual([]);
 });
 it('leaves unrelated files and handwritten hosts unchanged',()=>{
  const files=new Map([[CURSOR_HOST_PATH,"import OkestreInvertedCursor from '@/components/OkestreInvertedCursor'; export default function Custom(){return null;}"]]);
  expect(repairCursorLibraryDependencies(files)).toEqual([]);
  expect(files.size).toBe(1);
 });
 it('preserves alternate extension component files',()=>{
  const files=new Map([[CURSOR_HOST_PATH,host],['components/OkestreInvertedCursor.js','existing'],['components/OkestreAdaptiveCursor/index.tsx','existing']]);
  expect(repairCursorLibraryDependencies(files)).toEqual([]);
 });
});
