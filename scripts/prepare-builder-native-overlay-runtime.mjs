import fs from 'node:fs';
import path from 'node:path';
const workspace=fs.realpathSync(path.join(import.meta.dirname,'..'));
const root=fs.realpathSync(process.argv[2]);
if(!root.startsWith(path.join(workspace,'outputs','builder-source-')))throw Error('Invalid staging directory');
const patches={
  "src/code/generation/overlay-gen.ts": [
    [
      "import { ensureNamedImport } from './generator-utils';",
      "import { ensureNamedImport } from './generator-utils';\nimport { healNativeOverlayTriggersInCode } from './native-overlay-trigger';"
    ],
    [
      "if (!r) return document.querySelector('[data-id=\"' + id + '\"]');",
      "if (!r) return null;"
    ],
    [
      "  return result;\n}\n\n/** Sanitize a copied overlay",
      "  return healNativeOverlayTriggersInCode(result);\n}\n\n/** Sanitize a copied overlay"
    ],
    [
      "buildOverlayHoverMirrorAttr(config, overlayId, triggerId)",
      "buildOverlayHoverMirrorAttr(config, overlayId, triggerId, isMasterCode(code))"
    ],
    [
      "  trace.action('overlay-gen:updateTrigger:done', { triggerId, trigger: config.trigger });\n  return result;",
      "  trace.action('overlay-gen:updateTrigger:done', { triggerId, trigger: config.trigger });\n  return healNativeOverlayTriggersInCode(result);"
    ],
    [
      "  trace.action('overlay-gen:rehydrate:done', { triggerId, overlayId });\n  return result;",
      "  trace.action('overlay-gen:rehydrate:done', { triggerId, overlayId });\n  return healNativeOverlayTriggersInCode(result);"
    ],
    [
      "return { componentCode: cc, instancePageCode: pc, moved };",
      "return { componentCode: healNativeOverlayTriggersInCode(cc), instancePageCode: healNativeOverlayTriggersInCode(pc), moved };"
    ],
    [
      "  return result;\n}\n\n/** Static transform motion props",
      "  return healNativeOverlayTriggersInCode(result);\n}\n\n/** Static transform motion props"
    ]
  ],
  "src/code/project/project-fs.ts": [
    [
      "const healed = healNativeModalFocusInCode(healOverlayTopLayerInCode(src));",
      "const healed = healNativeOverlayTriggersInCode(healNativeModalFocusInCode(healOverlayTopLayerInCode(src)));"
    ]
  ],
  "src/editor/tools/OverlayTool.tsx": [
    [
      "Disponível em elementos de página ou template",
      "Disponível em elementos vinculados à página ou ao componente"
    ],
    [
      "Disponível em páginas e templates",
      "Disponível em elementos vinculados a uma viewport"
    ]
  ]
};
const pending=[];
for(const [rel,edits] of Object.entries(patches)){const f=path.join(root,rel);let s=fs.readFileSync(f,'utf8').replaceAll('\r\n','\n');if(rel.endsWith('project-fs.ts')&&!s.includes("import { healNativeOverlayTriggersInCode }"))s="import { healNativeOverlayTriggersInCode } from '../generation/native-overlay-trigger';\n"+s;for(const [a,b] of edits){if(s.includes(b))continue;if(!s.includes(a))throw Error('Missing contract '+rel+' '+a.slice(0,120));s=s.replaceAll(a,()=>b);}pending.push([f,s]);}
for(const [f,s] of pending)fs.writeFileSync(f,s);
fs.copyFileSync(path.join(workspace,'builder/native-overlay-trigger.ts'),path.join(root,'src/code/generation/native-overlay-trigger.ts'));


for(const name of ['legacy-master-instance-props.ts','legacy-master-instance-props.test.ts'])fs.copyFileSync(path.join(workspace,'builder',name),path.join(root,'src/code/project',name));
function repairPatch(rel,edits){
 const file=path.join(root,rel);let s=fs.readFileSync(file,'utf8').replaceAll('\r\n','\n');
 for(const [a,b] of edits){if(s.includes(b))continue;if(!s.includes(a))throw Error('Missing master props contract '+rel+' '+a);s=s.replaceAll(a,()=>b);}
 fs.writeFileSync(file,s);
}
repairPatch('src/code/project/project-fs.ts',[
 ["import { repairCursorLibraryDependencies } from './cursor-library-repair';","import { repairCursorLibraryDependencies } from './cursor-library-repair';\nimport { repairLegacyMasterInstances } from './legacy-master-instance-props';"],
 ["    repairCursorLibraryDependencies(this.files);","    repairCursorLibraryDependencies(this.files);\n    repairLegacyMasterInstances(this.files);"],
 ["repairCursorLibraryDependencies(out);","repairCursorLibraryDependencies(out);\n      repairLegacyMasterInstances(out);"],
 ["    for (const path of repairCursorLibraryDependencies(this.activeFiles())) trace.action('project-fs:restored-cursor-dependency', { path });","    for (const path of repairCursorLibraryDependencies(this.activeFiles())) trace.action('project-fs:restored-cursor-dependency', { path });\n    for (const path of repairLegacyMasterInstances(this.activeFiles())) trace.action('project-fs:restored-master-instance-props', { path });"]
]);
// The project loader now repairs legacy forwarding before an interaction is
// added. Assert the actual contract and idempotence, not the old repair timing.
repairPatch('src/code/variants/connection-config.test.ts',[
 ["    expect(projectFS.readFile(CHILD)).not.toContain('...rest');","    const loaded = projectFS.readFile(CHILD)!;\n    expect(loaded).toContain('...rest');\n    expect(loaded).toMatch(/<motion\\.div\\b[^>]*data-id=\\\"jp-root\\\"[^>]*\\{\\.\\.\\.rest\\}/);"],
 ["    // Spread onto the child's root motion element so the forwarded onTap fires.\n    expect(child).toContain('<motion.div {...rest}');","    // Preserve the repaired root forwarding and avoid duplicate spreads.\n    expect(child).toBe(loaded);\n    expect(child.match(/\\{\\.\\.\\.rest\\}/g)).toHaveLength(1);\n    expect(projectFS.readFile(PARENT)).toContain('onTap=');"]
]);
// Native visibility export tests must account for the separately emitted CSS.
repairPatch('src/code/generation/element-visibility.test.tsx',[
 ["  if(id==='react/jsx-runtime')return jsxRuntime;\n  throw Error('Unexpected import '+id);","  if(id==='react/jsx-runtime')return jsxRuntime;\n  // CSS is emitted as a separate asset by the source exporter, not CommonJS.\n  if(id==='@/app/style.css')return {};\n  throw Error('Unexpected import '+id);"],
 ["  const Page=load(exported.files['app/page.client.tsx']);render(<Page/>);","  expect(typeof exported.files['app/style.css']).toBe('string');\n  const Page=load(exported.files['app/page.client.tsx']);render(<Page/>);"]
]);
repairPatch('src/preview-sandbox/main.tsx',[
 ["import { repairCursorLibraryDependencies } from '@/code/project/cursor-library-repair';","import { repairCursorLibraryDependencies } from '@/code/project/cursor-library-repair';\nimport { repairLegacyMasterInstances } from '@/code/project/legacy-master-instance-props';"],
 ["    repairCursorLibraryDependencies(incoming);","    repairCursorLibraryDependencies(incoming);\n    repairLegacyMasterInstances(incoming);"],
 ["    const restored = repairCursorLibraryDependencies(projectFiles);","    const restored = [...repairCursorLibraryDependencies(projectFiles),...repairLegacyMasterInstances(projectFiles)];"]
]);
