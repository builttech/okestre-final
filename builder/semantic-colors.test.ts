import { describe,it,expect } from 'vitest';
import { ensureSemanticColors,STATUS_COLORS,DARK_STATUS_COLORS } from './semantic-colors';
import { DEFAULT_DESIGN_PRESETS_CSS, FIORD_DEFAULT_TOKENS, renderPresetRoot } from './default-presets';
import { parsePresetTokens } from '../generation/preset-gen';
import { InMemoryProjectFS,syncBuiltInCodeComponents,createEmptyProject } from './project-fs';
describe('Library semantic color presets',()=>{
 it('exposes all status colors in the real Library parser',()=>{
  const tokens=parsePresetTokens(DEFAULT_DESIGN_PRESETS_CSS);
  for(const [name,v] of Object.entries(STATUS_COLORS)){
   expect(tokens.filter(t=>t.name===name)).toEqual([{name,value:v,category:'color'}]);
   expect(FIORD_DEFAULT_TOKENS[name]).toBe(v);
   expect(renderPresetRoot()).toContain('--'+name+': '+v+';');
   expect(DEFAULT_DESIGN_PRESETS_CSS).toContain('--'+name+': '+DARK_STATUS_COLORS[name as keyof typeof STATUS_COLORS]+';');
  }
 });
 it('migrates old palette additively and idempotently without touching custom colors or CSS',()=>{
  const before=':root {\n--color-primary: #123456;\n--color-client: blue;\n--color-success: green;\n}\n:root.dark {\n--color-success: lime;\n}\n.x { color: var(--color-client); }';
  const after=ensureSemanticColors(before);
  for(const part of ['--color-primary: #123456;','--color-client: blue;','--color-success: green;','--color-success: lime;','.x { color: var(--color-client); }'])expect(after).toContain(part);
  expect(after.match(/--color-success:/g)?.length).toBe(2);
  expect(ensureSemanticColors(after)).toBe(after);
  const fs=new InMemoryProjectFS(new Map([['app/globals.css',before]]));
  syncBuiltInCodeComponents(fs);
  expect(fs.readFile('app/globals.css')).toBe(after);
 });
 it('does not replace dark theme customizations',()=>{
  const before=':root {\n--color-primary: #151515;\n}\n:root.dark {\n--color-info: cyan;\n}';
  const after=ensureSemanticColors(before);
  expect(after).toContain('--color-info: cyan;');
  expect(after).not.toContain('--color-info: #93c5fd;');
  expect(ensureSemanticColors(after)).toBe(after);
 });
});

it('creates projects with all native color presets in the Colors category',()=>{
 const fs=new InMemoryProjectFS(createEmptyProject());
 const tokens=parsePresetTokens(fs.readFile('app/globals.css')!);
 for(const name of Object.keys(STATUS_COLORS))expect(tokens.filter(t=>t.name===name)).toEqual([{name,value:STATUS_COLORS[name as keyof typeof STATUS_COLORS],category:'color'}]);
});
it('recovers the old misplaced status presets without changing their values',()=>{
 const before=':root {\n/* Shadows */\n--shadow-card: none;\n/* Semantic status colors */\n--color-info: #0055aa;\n--color-success: #008844;\n--color-error: #aa2222;\n}\n:root.dark {\n--color-info: cyan;\n}';
 const old=parsePresetTokens(before);
 expect(old.find(t=>t.name==='color-info')?.category).toBe('color');
 const after=ensureSemanticColors(before),tokens=parsePresetTokens(after);
 for(const name of Object.keys(STATUS_COLORS))expect(tokens.filter(t=>t.name===name)).toHaveLength(1);
 expect(tokens.find(t=>t.name==='color-info')).toEqual({name:'color-info',value:'#0055aa',category:'color'});
 expect(tokens.find(t=>t.name==='shadow-card')?.category).toBe('shadow');
 expect(after).toContain('--color-info: cyan;');
 expect(after).toContain('--color-danger: #fda4af;');
 expect(ensureSemanticColors(after)).toBe(after);
});
it('keeps compact custom declarations and ignores commented-out colors',()=>{
 const before=':root { /* --color-info: blue; */ --color-success: green; --color-danger: maroon; }\n.x{color:var(--color-danger)}';
 const after=ensureSemanticColors(before);
 const tokens=parsePresetTokens(after);
 expect(tokens.find(t=>t.name==='color-success')).toEqual({name:'color-success',value:'green',category:'color'});
 expect(tokens.find(t=>t.name==='color-danger')).toEqual({name:'color-danger',value:'maroon',category:'color'});
 expect(tokens.find(t=>t.name==='color-info')?.value).toBe(STATUS_COLORS['color-info']);
 expect(after).toContain('.x{color:var(--color-danger)}');
 expect(ensureSemanticColors(after)).toBe(after);
});
it('migrates a project without a root block while preserving its styles',()=>{
 const before='@import url("theme.css");\nbody { margin: 0; }';
 const fs=new InMemoryProjectFS(new Map([['app/globals.css',before]]));syncBuiltInCodeComponents(fs);
 const after=fs.readFile('app/globals.css')!;
 expect(after.startsWith(before)).toBe(true);
 expect(parsePresetTokens(after).filter(t=>Object.keys(STATUS_COLORS).includes(t.name))).toHaveLength(6);
 syncBuiltInCodeComponents(fs);expect(fs.readFile('app/globals.css')).toBe(after);
});
