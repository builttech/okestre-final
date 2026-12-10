import fs from 'node:fs';
import path from 'node:path';
const workspace=fs.realpathSync(path.join(import.meta.dirname,'..'));
const root=fs.realpathSync(process.argv[2]);
if(!root.startsWith(path.join(workspace,'outputs','builder-source-')))throw Error('Invalid staging directory');
const f=path.join(root,'src/editor/tools/OverlayTool.tsx');let s=fs.readFileSync(f,'utf8').replaceAll('\r\n','\n');
const patches=[
  [
    "import { trace } from '@/shared/debug-trace';",
    "import { trace } from '@/shared/debug-trace';\nimport { overlayMenuLayout, fixedOverlayAvailable } from './overlay-menu-layout';"
  ],
  [
    "      const width = Math.min(280, window.innerWidth - 16);\n      const height = Math.min(menuRef.current?.scrollHeight || 380, window.innerHeight - 16);\n      const below = window.innerHeight - rect.bottom - 8;\n      const top = below >= height ? rect.bottom + 4 : Math.max(8, rect.top - height - 4);\n      setMenuPosition({left:Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8)),top,width,maxHeight:window.innerHeight - top - 8});",
    "      setMenuPosition(overlayMenuLayout(rect,{width:window.innerWidth,height:window.innerHeight},(menuRef.current?.scrollHeight || 380)+2));"
  ],
  [
    "  const skipChooser = isCanvasRooted || (isComponentFile && !isTemplateFile);",
    "  const skipChooser = !fixedOverlayAvailable(isCanvasRooted,isComponentFile,isTemplateFile);"
  ],
  [
    "    // STALE-ATOM GUARD: during an undo/redo canvas-first restore, codeAtom",
    "    if (type === 'fixed' && skipChooser) return;\n    // STALE-ATOM GUARD: during an undo/redo canvas-first restore, codeAtom"
  ],
  [
    "  }, [nodeId, isCanvasRooted]);",
    "  }, [nodeId, isCanvasRooted, skipChooser, onCreated]);"
  ],
  [
    "title={skipChooser ? 'Add dropdown' : 'Add overlay'}",
    "title=\"Add overlay\" aria-expanded={open} aria-haspopup=\"menu\""
  ],
  [
    "            {!skipChooser && <button type=\"button\" className=\"flex flex-col w-[calc(100%-12px)] mx-1.5 px-2.5 py-1.5 text-left cursor-pointer hover:bg-[var(--bg-hover)]\" onClick={() => handleCreate('fixed', true)}>",
    "            <button type=\"button\" disabled={skipChooser} title={skipChooser?'Disponível em elementos de página ou template':undefined} className=\"flex flex-col w-[calc(100%-12px)] mx-1.5 px-2.5 py-1.5 text-left cursor-pointer hover:bg-[var(--bg-hover)] disabled:opacity-50 disabled:cursor-not-allowed\" onClick={() => handleCreate('fixed', true)}>"
  ],
  [
    "              <span className=\"text-[11px] text-[var(--text-secondary)]\">Centralizado na viewport, overlay e rolagem interna</span>\n            </button>}",
    "              <span className=\"text-[11px] text-[var(--text-secondary)]\">{skipChooser?'Disponível em páginas e templates':'Centralizado na viewport, overlay e rolagem interna'}</span>\n            </button>"
  ],
  [
    "            {!skipChooser && <div className=\"mx-1.5 px-2.5 py-1.5\">",
    "            <div className={'mx-1.5 px-2.5 py-1.5 '+(skipChooser?'opacity-50':'')}>"
  ],
  [
    "<button type=\"button\" className=\"cursor-pointer px-2 py-1 border rounded\" onClick={() => handleCreate('fixed', true,",
    "<button type=\"button\" disabled={skipChooser} className=\"cursor-pointer px-2 py-1 border rounded disabled:cursor-not-allowed\" onClick={() => handleCreate('fixed', true,"
  ],
  [
    "            </div>}\n          </div>\n        </>, document.body",
    "            </div>\n          </div>\n        </>, document.body"
  ]
];
for(const [a,b] of patches){if(s.includes(b))continue;if(!s.includes(a))throw Error('Missing contract '+a.slice(0,120));s=s.replaceAll(a,()=>b);}
// Put the native presets first so they are easy to discover on short windows.
const start=s.indexOf('            <button type="button"\n              className="group',s.indexOf('aria-label="Adicionar overlay"'));
const divider=s.indexOf('            <div className="my-1 border-t border-[var(--border-light)]" />',start);
const end=s.indexOf('\n          </div>\n        </>, document.body',divider);
if(start>=0&&divider>start&&end>divider){const separator='            <div className="my-1 border-t border-[var(--border-light)]" />\n';const original=s.slice(start,divider);const native=s.slice(divider+separator.length,end);if(native.includes('Dropdown nativo')&&original.includes('Positioned near trigger'))s=s.slice(0,start)+native+'\n'+separator+original.trimEnd()+s.slice(end);}
fs.writeFileSync(f,s);
for(const name of ['overlay-menu-layout.ts','overlay-menu-layout.test.ts'])fs.copyFileSync(path.join(workspace,'builder',name),path.join(root,'src/editor/tools',name));
