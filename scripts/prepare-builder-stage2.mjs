import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const workspace=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const root=fs.realpathSync(process.argv[2]);
if(!root.startsWith(path.join(workspace,'outputs')+path.sep))throw Error('Invalid staging directory');
function patch(file,before,after){
 const p=path.join(root,'src',file);const s=fs.readFileSync(p,'utf8').replace(/\r\n/g,'\n');
 if(s.includes(after))return;
 if(s.split(before).length!==2)throw Error('Stage 2 source contract changed: '+file+' / '+before.slice(0,60));
 fs.writeFileSync(p,s.replace(before,()=>after));
}
for(const [from,to]of [
 ['visual-project.ts','code/project/visual-project.ts'],['visual-project-store.ts','code/project/visual-project-store.ts'],
 ['VisualProjectPanel.tsx','editor/VisualProjectPanel.tsx'],['BusinessActionTool.stage2.tsx','editor/tools/BusinessActionTool.tsx'],
 ['text-dimension-measure.ts','editor/tools/text-dimension-measure.ts'],
 ['stage2.test.ts','code/project/stage2.test.ts'],

 ['stage2-history.test.ts','code/mutation/history-disabled.test.ts'],
])fs.copyFileSync(path.join(workspace,'builder',from),path.join(root,'src',to));

patch('editor/header/RightHeader.tsx',"import ProjectVersionsModal from './ProjectVersionsModal';", "import VisualProjectPanel from '@/editor/VisualProjectPanel';\nimport ProjectVersionsModal from './ProjectVersionsModal';");
patch('editor/header/RightHeader.tsx','      <div className="flex flex-1 items-center gap-[3px]">','      <div className="flex flex-1 items-center gap-[3px]">\n        {!isViewer && <VisualProjectPanel />}');
patch('editor/header/RightHeader.tsx','style={{ width: 260, top: 0, right: 0, isolation: "isolate" }}','style={{ width: 405, top: 0, right: 0, isolation: "isolate" }}');
patch('code/mutation/history.ts','export const PROJECT_HISTORY_ENABLED=false;','export const PROJECT_HISTORY_ENABLED=true;');
patch('code/mutation/history.ts',"/** Project undo recording removed at the user's request. Persistent version restore stays available. */",'/** R06 approved: bounded project undo/redo plus persistent version restoration. */');
patch('backend/autosave.ts',"  const data = buildProjectData();\n\n  store.set(saveStatusAtom, 'saving');","  const savingWrites = localWriteCount();\n  const data = buildProjectData();\n\n  store.set(saveStatusAtom, 'saving');");
patch('backend/autosave.ts',"    store.set(saveStatusAtom, 'saved');\n    store.set(saveErrorAtom, null);\n    pendingSave = false;", "    const newerEdits = localWriteCount() !== savingWrites;\n    store.set(saveStatusAtom, newerEdits ? 'unsaved' : 'saved');\n    store.set(saveErrorAtom, null);\n    pendingSave = newerEdits;\n    if (newerEdits) triggerAutosave({force:true});");
patch('editor/tools/DomainContractsTool.tsx'," useEffect(()=>{setDraft(null);setSelected(null);setError('');},[version]);", "  const manifestSignature=JSON.stringify(current.manifest);\n  useEffect(()=>{setError('');},[manifestSignature]);\n  const [draftBase,setDraftBase]=useState<string|null>(null);");
patch('editor/tools/DomainContractsTool.tsx'," const edit=(index:number)=>{setSelected(index);", " const edit=(index:number)=>{setDraftBase(manifestSignature);setSelected(index);");
patch('editor/tools/DomainContractsTool.tsx',"  setSelected(current.manifest.models.length);", "   setDraftBase(manifestSignature);setSelected(current.manifest.models.length);");
patch('editor/tools/DomainContractsTool.tsx',"  const all=current.manifest.models.slice();", "   if(draftBase!==manifestSignature){setError('Os modelos mudaram durante sua edição. Cancele e reabra o modelo para evitar sobrescrever alterações.');return;}\n  const all=current.manifest.models.slice();");
patch('editor/tools/DomainContractsTool.tsx','Revise o arquivo antes de editar visualmente.','Restaure uma versão válida pelo Histórico antes de editar.');
patch('code/project/business-actions.ts',"import ts from 'typescript';", "import ts from 'typescript';\nimport {parseVisualConfig,visualActionsSource,VISUAL_ACTIONS_PATH} from './visual-project';");
patch('code/project/business-actions.ts',"export function scaffoldBusinessActions(files:Record<string,string>):Record<string,string>{", "export function scaffoldBusinessActions(files:Record<string,string>):Record<string,string>{\n const visualConfig=parseVisualConfig(files[VISUAL_ACTIONS_PATH]);");
patch('code/project/business-actions.ts',"'app/revyme-business-runtime.tsx':ACTION_RUNTIME_SOURCE", "'app/revyme-business-runtime.tsx':visualConfig.actions.length?ACTION_RUNTIME_SOURCE.replace(\"import {actions} from '@/integrations/actions';\",\"import {actions as customActions} from '@/integrations/actions';\\nimport {visualActions} from '@/integrations/visual-actions-generated';\\nconst actions={...visualActions,...customActions};\"):ACTION_RUNTIME_SOURCE,...(visualConfig.actions.length?{'integrations/visual-actions-generated.ts':visualActionsSource(visualConfig)}:{})");
patch('editor/tools/text-fit-width.ts',`  if(['padding','paddingLeft','paddingRight','paddingInline','paddingInlineStart','paddingInlineEnd'].some(k=>!!styles[k])) {
    patch.paddingLeft='0px';patch.paddingRight='0px';
    for(const key of ['paddingInline','paddingInlineStart','paddingInlineEnd']) if(styles[key]) patch[key]='0px';
  }`, `  for(const key of ['padding','paddingTop','paddingBottom','paddingLeft','paddingRight','paddingInline','paddingInlineStart','paddingInlineEnd','paddingBlock','paddingBlockStart','paddingBlockEnd']) {
    if(styles[key]) patch[key]='0px';
  }`);
patch('editor/tools/text-fit-width.ts','/** Explicit text-fit action: remove horizontal spacing that was used to position\n * the text inside a formerly fixed-width box. Keep vertical padding and frame/button padding. */','/** Fit text without padding. Container and button spacing remain unchanged. */');
patch('editor/tools/SizeTool.tsx',"import { widthFitValueForNode, textAutoWidthPatch } from './text-fit-width';","import { widthFitValueForNode, textAutoWidthPatch } from './text-fit-width';\nimport {logicalBorderBoxSize} from './text-dimension-measure';");
patch('editor/tools/SizeTool.tsx',"const cs = findNodeComputedStyles(nodeId, vpId, ['width', 'height', '__offsetWidth', '__offsetHeight']);\n    const cssWidth = parseFloat(cs.width) || 0;\n    const cssHeight = parseFloat(cs.height) || 0;", "const cs = findNodeComputedStyles(nodeId, vpId, ['width', 'height', '__offsetWidth', '__offsetHeight', 'boxSizing', 'paddingLeft', 'paddingRight', 'paddingTop', 'paddingBottom', 'borderLeftWidth', 'borderRightWidth', 'borderTopWidth', 'borderBottomWidth']);\n    const logical=logicalBorderBoxSize(cs);\n    const cssWidth = logical.width;\n    const cssHeight = logical.height;");
console.log('Stage 2: visual configuration, diagnostics, bounded history and text box measurement prepared.');

patch('editor/tools/text-fit-width.test.ts',"expect(patch).toEqual({width:'max-content',paddingLeft:'0px',paddingRight:'0px',paddingInline:'0px'});","expect(patch).toEqual({width:'max-content',padding:'0px',paddingInline:'0px'});");
patch('editor/tools/text-fit-width.test.ts','fits text without lateral positioning padding while preserving vertical padding','fits text without configured padding on any side');

patch('editor/tools/text-fit-width.test.ts','expect(patch.padding).toBeUndefined();',"expect(patch.padding).toBe('0px');");

{
 const p=path.join(root,'src/code/mutation/history.ts');let s=fs.readFileSync(p,'utf8');
 s=s.replaceAll('  lastSnapshot = new Map();','  lastSnapshot = PROJECT_HISTORY_ENABLED ? projectFS.getSnapshot() : new Map();');fs.writeFileSync(p,s);
}
patch('canvas-sandbox/sandbox/measure.ts',"  'border-radius',","  'border-radius', 'box-sizing', 'border-left-width', 'border-right-width', 'border-top-width', 'border-bottom-width',");

patch('code/project/business-actions.ts',"const handler=actions[id];","const handler=Object.prototype.hasOwnProperty.call(actions,id)?actions[id]:undefined;");
