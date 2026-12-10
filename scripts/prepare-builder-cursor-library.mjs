import fs from 'node:fs';
import path from 'node:path';
const workspace=fs.realpathSync(path.join(import.meta.dirname,'..'));
const root=fs.realpathSync(process.argv[2]);
if(!root.startsWith(path.join(workspace,'outputs','builder-source-')))throw Error('Invalid staging directory');
const patches={
  "src/editor/tools/CursorTool.tsx": [
    [
      "import { CursorPickerGrid } from './CursorTool/cursor-picker-grid';",
      "import { CursorPickerGrid } from './CursorTool/cursor-picker-grid';\nimport { CursorLibraryPicker, CursorLibraryRow } from './CursorTool/CursorLibraryPicker';\nimport { readLibraryCursor } from '@/code/generation/cursor-library-gen';"
    ],
    [
      "  // Inside a component master, clicking + → Component",
      "  const libraryCursor = useMemo(() => nodeId && code ? readLibraryCursor(code,nodeId) : null, [nodeId,code]);\n\n  // Inside a component master, clicking + → Component"
    ],
    [
      "hasContent={flavor !== null || showPending}",
      "hasContent={flavor !== null || showPending || !!libraryCursor}"
    ],
    [
      "      {flavor === null && !showPending && (",
      "      {(libraryCursor || flavor !== null) && <CursorLibraryRow key={nodeId} nodeId={nodeId} tag={libraryCursor}/>}\n      {flavor === null && !showPending && !libraryCursor && ("
    ],
    [
      "  const [showComponentPicker, setShowComponentPicker] = useState(false);",
      "  const [showComponentPicker, setShowComponentPicker] = useState(false);\n  const [showLibraryPicker, setShowLibraryPicker] = useState(false);"
    ],
    [
      "              onClick={handleComponent}",
      "              onClick={handleComponent}"
    ],
    [
      "            </button>\n          </div>\n        </>\n      )}\n\n      {showComponentPicker && (",
      "            </button>\n            <button type=\"button\" className=\"group flex flex-col gap-0.5 mx-1.5 px-2.5 py-1.5 cut-corners w-[calc(100%-12px)] text-left cursor-pointer bg-transparent hover:!bg-[var(--accent)] border-none\" onClick={()=>{setOpen(false);setShowLibraryPicker(true);}}>\n              <div className=\"text-xs font-medium text-[var(--text-primary)] group-hover:text-[var(--accent-fg)]\">Library</div>\n              <div className=\"text-[11px] text-[var(--text-secondary)] group-hover:text-[var(--accent-fg)]/80\">Creative cursor presets</div>\n            </button>\n          </div>\n        </>\n      )}\n      {showLibraryPicker && <CursorLibraryPicker nodeId={nodeId} anchorRef={ref} onClose={()=>setShowLibraryPicker(false)}/>}\n\n      {showComponentPicker && ("
    ]
  ]
};
const pending=[];
for(const [rel,edits] of Object.entries(patches)){const f=path.join(root,rel);let s=fs.readFileSync(f,'utf8').replaceAll('\r\n','\n');for(const [a,b] of edits){if(a===b)continue;if(s.includes(b))continue;let at=s.indexOf(a);if(at<0)throw Error('Missing contract '+rel+' '+a.slice(0,100));s=s.slice(0,at)+b+s.slice(at+a.length);}pending.push([f,s]);}
for(const [f,s] of pending)fs.writeFileSync(f,s);
for(const [file,dest] of [['cursor-library-gen.ts','src/code/generation'],['cursor-library-gen.test.ts','src/code/generation'],['CursorLibraryPicker.tsx','src/editor/tools/CursorTool'],['cursor-library-settings.ts','src/code/generation'],['CursorLibraryCustomize.tsx','src/editor/tools/CursorTool']])fs.copyFileSync(path.join(workspace,'builder',file),path.join(root,dest,file));


for (const file of ['cursor-library-repair.ts','cursor-library-repair.test.ts']) {
  fs.copyFileSync(path.join(workspace,'builder',file),path.join(root,'src/code/project',file));
}
function patchRecovery(rel, replacements) {
  const file=path.join(root,rel);
  let source=fs.readFileSync(file,'utf8').replaceAll('\r\n','\n');
  for(const [before,after] of replacements){
    if(source.includes(after))continue;
    if(!source.includes(before))throw Error('Missing cursor recovery contract '+rel+' '+before.slice(0,100));
    source=source.replace(before,after);
  }
  fs.writeFileSync(file,source);
}
patchRecovery('src/code/project/project-fs.ts',[
 ["  constructor(initialFiles: Map<string, string>) {\n    this.files = new Map(initialFiles);\n  }",
  "  constructor(initialFiles: Map<string, string>) {\n    this.files = new Map(initialFiles);\n    repairCursorLibraryDependencies(this.files);\n  }"],
 ["    // One-time NATIVE migration: upgrade the old seed reset",
  "    for (const path of repairCursorLibraryDependencies(this.activeFiles())) trace.action('project-fs:restored-cursor-dependency', { path });\n    // One-time NATIVE migration: upgrade the old seed reset"],
 ["    if (this.activeBranchId === MAIN_BRANCH_ID) return new Map(this.files);\n    const out = new Map(this.activeFiles());",
  "    if (this.activeBranchId === MAIN_BRANCH_ID) {\n      const out = new Map(this.files);\n      repairCursorLibraryDependencies(out);\n      return out;\n    }\n    const out = new Map(this.activeFiles());"],
 ["    for (const [k, v] of this.files) if (isSharedAcrossBranches(k)) out.set(k, v);\n    return out;",
  "    for (const [k, v] of this.files) if (isSharedAcrossBranches(k)) out.set(k, v);\n    repairCursorLibraryDependencies(out);\n    return out;"]
]);
const recoveryFs=path.join(root,'src/code/project/project-fs.ts');
let recoverySource=fs.readFileSync(recoveryFs,'utf8');
const recoveryImport="import { repairCursorLibraryDependencies } from './cursor-library-repair';\n";
if(!recoverySource.includes(recoveryImport))fs.writeFileSync(recoveryFs,recoveryImport+recoverySource);
patchRecovery('src/preview-sandbox/main.tsx',[
 ["import { invalidatePreviewModules } from './module-invalidation';",
  "import { invalidatePreviewModules } from './module-invalidation';\nimport { repairCursorLibraryDependencies } from '@/code/project/cursor-library-repair';"],
 ["    const incoming = new Map(previewSourceFiles);",
  "    const incoming = new Map(previewSourceFiles);\n    repairCursorLibraryDependencies(incoming);"],
 ["    previewSourceFiles.set(msg.path, msg.content);\n    if (!previewNeedsRender([msg.path], compiledModuleCache)) return;",
  "    previewSourceFiles.set(msg.path, msg.content);\n    const restored = repairCursorLibraryDependencies(projectFiles);\n    if (restored.length) { rebuildRoutes(); void rerender(); return; }\n    if (!previewNeedsRender([msg.path], compiledModuleCache)) return;"]
]);
