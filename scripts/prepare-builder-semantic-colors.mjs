import fs from 'node:fs';
import path from 'node:path';
const workspace=fs.realpathSync(path.join(import.meta.dirname,'..')),root=fs.realpathSync(process.argv[2]);
if(!root.startsWith(path.join(workspace,'outputs','builder-source-')))throw Error('Invalid staging directory');
function patch(file,edit){
 const f=path.join(root,'src',file),s=fs.readFileSync(f,'utf8').replace(/\r\n/g,'\n');
 const next=edit(s);
 if(next===s)throw Error('Semantic palette contract changed: '+file);
 fs.writeFileSync(f,next);
}
function replace(s,a,b){if(s.split(a).length!==2)throw Error('Expected unique fragment: '+a);return s.replace(a,()=>b);}
patch('code/project/default-presets.ts',s=>{
 s="import { ensureSemanticColors, STATUS_COLORS, DARK_STATUS_COLORS } from './semantic-colors';\n"+s;
 const start=s.indexOf("  ['color-success', '#15803d'],"),end=s.indexOf('  // Semantic layers for components:',start);
 if(start<0||end<start)throw Error('Native status preset seed changed');
 s=s.slice(0,start)+"  ...Object.entries(STATUS_COLORS),\n"+s.slice(end);
 const darkStart=s.indexOf("  ['color-success', '#4ade80'],"),darkEnd=s.indexOf("  ['color-success-subtle',",darkStart);
 if(darkStart<0||darkEnd<darkStart)throw Error('Native dark status preset seed changed');
 s=s.slice(0,darkStart)+"  ...Object.entries(DARK_STATUS_COLORS),\n"+s.slice(darkEnd);
 return replace(s,"installNeutralPalette(renderPresetRoot() + '\\n\\n' + renderPresetDark() + '\\n');","ensureSemanticColors(installNeutralPalette(renderPresetRoot() + '\\n\\n' + renderPresetDark() + '\\n'));");
});
patch('code/project/project-fs.ts',s=>{
 s="import { ensureSemanticColors } from './semantic-colors';\nimport { PREVIOUS_PARAMETRIC_BUTTONS, PREVIOUS_SEMANTIC_BUTTONS } from './default-code-components/ButtonElement';\n"+s;
 s=replace(s,'const presetsHealed = migrateLegacyPresetDefaults(resetHealed);','const presetsHealed = ensureSemanticColors(migrateLegacyPresetDefaults(resetHealed));');
 s=replace(s,"const healed = migrateLegacyPresetDefaults(\n        globals.includes(LEGACY_SEED_RESET) ?\n          globals.replace(LEGACY_SEED_RESET, UNIVERSAL_SEED_RESET) : globals\n      );","const healed = ensureSemanticColors(migrateLegacyPresetDefaults(\n        globals.includes(LEGACY_SEED_RESET) ?\n          globals.replace(LEGACY_SEED_RESET, UNIVERSAL_SEED_RESET) : globals\n      ));");
 s=replace(s,'export function syncBuiltInCodeComponents(fs: InMemoryProjectFS): void {',`export function syncBuiltInCodeComponents(fs: InMemoryProjectFS): void {
  const statusCss = fs.readFile('app/globals.css');
  if (statusCss != null) {
    const updated = ensureSemanticColors(statusCss);
    if(updated !== statusCss) fs.writeFile('app/globals.css', updated);
  }
  for (const [tag,current] of Object.entries({ ButtonElement: BUTTON_ELEMENT_COMPONENT, ButtonOutline: BUTTON_OUTLINE_COMPONENT, ButtonGhost: BUTTON_GHOST_COMPONENT, ButtonSoft: BUTTON_SOFT_COMPONENT })) {
    const file = 'components/'+tag+'.tsx';
    if ([PREVIOUS_PARAMETRIC_BUTTONS[tag as keyof typeof PREVIOUS_PARAMETRIC_BUTTONS], PREVIOUS_SEMANTIC_BUTTONS[tag as keyof typeof PREVIOUS_SEMANTIC_BUTTONS]].includes(fs.readFile(file) ?? '')) fs.writeFile(file,current);
  }`);
 return s;
});
patch('editor/left-toolbar/panels/LibraryPanel/index.tsx',s=>{
 s=replace(s,"import { installNeutralPalette, remapNeutralColorRefs, NEUTRAL_PALETTE_MARKER } from '@/code/project/neutral-palette';","import { ensureSemanticColors } from '@/code/project/semantic-colors';");
 const start=s.indexOf('    const upgraded = previous.includes(NEUTRAL_PALETTE_MARKER)'),end=s.indexOf('    if (upgraded !== previous)',start);
 if(start<0||end<0)throw Error('Library upgrade contract changed');
 return s.slice(0,start)+'    const upgraded = ensureSemanticColors(migrateLegacyPresetDefaults(previous));\n'+s.slice(end);
});

patch('code/generation/preset-gen.ts',s=>{
 // Explicit color names outrank stale comment categories, including old
 // projects where the status colors were appended after the Shadows group.
 s=replace(s,'const category = commentCategory ?? detectCategory(name, value);',"const category = name.startsWith('color-') ? 'color' : commentCategory ?? detectCategory(name, value);");
 const anchor="  trace.action('preset-gen:parsePresetTokens:done', { tokenCount: tokens.length });";
 return "import { STATUS_COLORS } from '../project/semantic-colors';\n"+replace(s,anchor,`  // Support pre-existing compact declarations and declarations with comments.
  // Only recover these native status tokens; do not reinterpret other custom CSS.
  const semanticBody = body.replace(/\\/\\*[\\s\\S]*?\\*\\//g, '');
  for (const name of Object.keys(STATUS_COLORS)) {
    const pattern = new RegExp('(?:^|;)\\\\s*--'+name+'\\\\s*:\\\\s*([^;{}]+)(?=;|$)', 'g');
    const declarations = [...semanticBody.matchAll(pattern)];
    if (!declarations.length) continue;
    const actual = declarations[declarations.length - 1][1].trim();
    const existing = tokens.find(t => t.name === name);
    if (existing) { existing.value = actual; existing.category = 'color'; }
    else tokens.push({name,value:actual,category:'color'});
  }
`+anchor);
});
