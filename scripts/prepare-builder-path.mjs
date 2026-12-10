import fs from 'node:fs';import path from 'node:path';
const workspace=fs.realpathSync(path.join(import.meta.dirname,'..')),root=fs.realpathSync(process.argv[2]);
if(!root.startsWith(path.join(workspace,'outputs','builder-source-')))throw Error('Invalid staging directory');
const file=path.join(root,'src/canvas/creators/ShapeCreator.ts');let source=fs.readFileSync(file,'utf8');
const offset=source.indexOf('function startPathCreation(');if(offset<0)throw Error('Path creator contract changed');
let part=source.slice(offset);
part=part.replace('  const start = screenToCanvas(e.clientX, e.clientY, t, cr);',`  const parent = findParentAtPoint(e.clientX, e.clientY, callbacks.getNodes());
  const vpId = parent ? vpIdFromPrefix(parent.vpPrefix) : 'desktop';
  const isCanvasNode = !parent;
  const map = parent ? buildParentScreenMap(parent.nodeId, vpId) : null;
  const inverse = map ? invertAffine(map) : null;
  const local = (x:number,y:number) => inverse ? inverse.invertScreen(x,y) : screenToCanvas(x,y,t,cr);
  const start = local(e.clientX,e.clientY);`);
part=part.replace('screenToCanvas(cr.left, cr.top, t, cr)','local(cr.left, cr.top)');
part=part.replace("  const contentEl = callbacks.getContentEl();",`  const contentEl = callbacks.getContentEl();
  if(parent){
    ensureAbsChildContainingBlock(parent.nodeId,vpId,contentEl);
    if(!inverse){const relative=absoluteToRelativeById(left,top,parent.nodeId,vpId,t);styles.left=relative.x+'px';styles.top=relative.y+'px';}
  }`);
part=part.replace("  svg.setAttribute('data-canvas-node', 'true');","  if(isCanvasNode)svg.setAttribute('data-canvas-node', 'true');");
part=part.replace('parentId: null, children: [], styles, attrs: wrapperAttrs,','parentId: parent?.nodeId ?? null, children: [], styles, attrs: wrapperAttrs,');
part=part.replace('    isCanvasNode: true,','    isCanvasNode,');
part=part.replace("  queueMutation({ type: 'addCanvasNode', node: { id: nodeId, type: 'svg', styles, attrs: wrapperAttrs, name: 'Path', textContent: innerJSX } });",`  const node = { id: nodeId, type: 'svg', styles, attrs: wrapperAttrs, name: 'Path', textContent: innerJSX };
  if(parent)queueMutation({type:'addNode',parentId:parent.nodeId,node});
  else queueMutation({type:'addCanvasNode',node});`);
part=part.replace("callbacks.onCreated(nodeId, 'desktop')","callbacks.onCreated(nodeId, vpId)");
fs.writeFileSync(file,source.slice(0,offset)+part);
const overlayFile=path.join(root,'src/canvas/selection/SvgEditorOverlay.tsx');
let overlay=fs.readFileSync(overlayFile,'utf8');
if(!overlay.includes('iframe[src*="5174"]'))throw Error('Shape overlay selector contract changed');
overlay=overlay.replace('iframe[src*="5174"]','iframe[data-canvas-iframe]');
const emptyAnchor='        if (!payload || payload.nodeId !== nodeId) {';
overlay=overlay.replace(emptyAnchor,emptyAnchor+`
          if(getDefaultStore().get(shapeEditCreatedNodeAtom)===nodeId){
            getDefaultStore().set(shapeEditCreatedNodeAtom,null);
            setForceRender();queueMutation({type:'removeNode',nodeId});flushNow();
          }`);
fs.writeFileSync(overlayFile,overlay);
const hostFile=path.join(root,'src/canvas-sandbox/shape-edit-host.ts');
let host=fs.readFileSync(hostFile,'utf8');
const keyAnchor='  const onKeyDownCapture = (e: KeyboardEvent) => {';
if(!host.includes(keyAnchor))throw Error('Shape key handler contract changed');
host=host.replace(keyAnchor,keyAnchor+`
    const target=e.target as HTMLElement|null;
    if(target?.closest('input,textarea,select,[contenteditable="true"]'))return;
    if(e.key==='Enter'||e.key==='Escape'){
      e.preventDefault();e.stopImmediatePropagation();
      emit({type:'shapeEditCancelled'});return;
    }`);
// Give the iframe's editor explicit keyboard focus before the child SVG
// handler prevents the default pointer focus. Capture phase also starts
// the history gesture before any synchronous model change.
const downAnchor='  const onContainerPointerDown = () => {';
if(!host.includes(downAnchor))throw Error('Shape pointer handler contract changed');
host=host.replace(downAnchor,downAnchor+`
    activeOverlayContainer?.focus({preventScroll:true});
`);
host=host.replace("  activeOverlayContainer.addEventListener('pointerdown', onContainerPointerDown);","  activeOverlayContainer.tabIndex = -1;\n  activeOverlayContainer.style.outline = 'none';\n  activeOverlayContainer.addEventListener('pointerdown', onContainerPointerDown, true);");
host=host.replace("activeOverlayContainer?.removeEventListener('pointerdown', onContainerPointerDown);","activeOverlayContainer?.removeEventListener('pointerdown', onContainerPointerDown, true);");
fs.writeFileSync(hostFile,host);
const editorFile=path.join(root,'src/svg-editor/core/SvgPathEditor.ts');
let editor=fs.readFileSync(editorFile,'utf8');
const closeStart=editor.indexOf('      // EDIT-mode CLOSE:'),closeEnd=editor.indexOf('      // SINGLE-click an ENDPOINT',closeStart);
if(closeStart<0||closeEnd<0)throw Error('Path endpoint contract changed');
editor=editor.slice(0,closeStart)+'      // Re-editing an endpoint selects/drags it; it must not close an open path.\n'+editor.slice(closeEnd);
fs.writeFileSync(editorFile,editor);
await import('./prepare-builder-segment-cut.mjs');
await import('./prepare-builder-svg-stroke.mjs');
await import('./prepare-builder-svg-stroke-persistence.mjs');
await import('./prepare-builder-vector-effects.mjs');
await import('./prepare-builder-path-history.mjs');
