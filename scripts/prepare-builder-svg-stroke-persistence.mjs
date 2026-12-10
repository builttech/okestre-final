import fs from 'node:fs';
import path from 'node:path';
const workspace=fs.realpathSync(path.join(import.meta.dirname,'..'));
const root=fs.realpathSync(process.argv[2]);
if(!root.startsWith(path.join(workspace,'outputs','builder-source-')))throw Error('Invalid staging directory');
const replacements={
  "src/canvas-sandbox/shape-edit-host.ts": [
    [
      "let pendingInnerJSX: string | null = null;",
      "let pendingInnerJSX: string | null = null;\nconst strokeEdits=new Map<number,Record<string,string>>();\nexport function recordShapeStrokeEdit(parent:Element,index:number,attr:string,value:string|null):void {\n  if(parent!==activeSvg || !['stroke-width','stroke'].includes(attr))return;\n  strokeEdits.set(index,{...strokeEdits.get(index),[attr]:value??''});\n}\nfunction withoutStroke(markup:string):string {\n  return markup.replace(/\\s+stroke(?:-width)?=\"[^\"]*\"/g,'');\n}"
    ],
    [
      "  initialMarkupRef = svgElementToMarkup(svg);",
      "  strokeEdits.clear();\n  initialMarkupRef = svgElementToMarkup(svg);"
    ],
    [
      "  if (!activeEditDirty && svgElementToMarkup(activeSvg) === initialMarkupRef) {",
      "  if (!activeEditDirty && strokeEdits.size===0 && svgElementToMarkup(activeSvg) === initialMarkupRef) {"
    ],
    [
      "  if (svgElementToMarkup(activeSvg) === initialMarkupRef) {",
      "  if (strokeEdits.size===0 && svgElementToMarkup(activeSvg) === initialMarkupRef) {"
    ],
    [
      "  shapes: { dataId: string; d: string }[];\n  wrapper:",
      "  shapes: { dataId: string; d: string }[];\n  strokeEdits: {index:number;attrs:Record<string,string>}[];\n  strokeOnly:boolean;\n  wrapper:"
    ],
    [
      "  const innerJSX = stripRendererArtifacts(activeSvg.innerHTML);",
      "  const committedStrokeEdits=Array.from(strokeEdits,([index,attrs])=>({index,attrs}));\n  const strokeOnly=committedStrokeEdits.length>0 && withoutStroke(svgElementToMarkup(activeSvg))===withoutStroke(initialMarkupRef);\n  const innerJSX = stripRendererArtifacts(activeSvg.innerHTML);"
    ],
    [
      "  const payload = {\n    nodeId: activeNodeId,",
      "  const payload = {\n    strokeEdits:committedStrokeEdits,strokeOnly,\n    nodeId: activeNodeId,"
    ],
    [
      "  sessionHistory.clear();\n  suppressHistoryRecord = false;",
      "  sessionHistory.clear();\n  strokeEdits.clear();\n  suppressHistoryRecord = false;"
    ]
  ],
  "src/canvas-sandbox/sandbox/style-handlers.ts": [
    [
      "import { syncEditorFromLiveSvg as syncShapeEditorFromLiveSvg } from '../shape-edit-host';",
      "import { syncEditorFromLiveSvg as syncShapeEditorFromLiveSvg, recordShapeStrokeEdit } from '../shape-edit-host';"
    ],
    [
      "      if (i === childIndex) {\n        if (value === null) child.removeAttribute(attr);",
      "      if (i === childIndex) {\n        recordShapeStrokeEdit(parent,childIndex,attr,value);\n        if (value === null) child.removeAttribute(attr);"
    ]
  ],
  "src/canvas/selection/SvgEditorOverlay.tsx": [
    [
      "getActiveFilePath, getSvgGroupAncestorChain",
      "getActiveFilePath, getSvgGroupAncestorChain, findSvgShapeChild"
    ],
    [
      "  shapes: { dataId: string; d: string }[];\n  wrapper:",
      "  shapes: { dataId: string; d: string }[];\n  strokeEdits?: {index:number;attrs:Record<string,string>}[];\n  strokeOnly?:boolean;\n  wrapper:"
    ],
    [
      "        const w = payload.wrapper;\n\n        if (ctx.isPrimary) {",
      "        const w = payload.wrapper;\n        const strokeEdits=payload.strokeEdits??[];\n        const strokeStyles=(attrs:Record<string,string>)=>Object.fromEntries(Object.entries(attrs).map(([k,v])=>[k==='stroke-width'?'strokeWidth':k,v]));\n        if(payload.strokeOnly && ctx.isPrimary) {\n          const nodes=getDefaultStore().get(nodesAtom);\n          const wrapper=nodes.get(payload.nodeId);\n          for(const edit of strokeEdits){\n            queueMutation({type:'updateSvgAttrs',nodeId:payload.nodeId,childIndex:edit.index,attrs:edit.attrs});\n            const child=wrapper ? findSvgShapeChild(wrapper,nodes,edit.index)?.node : null;\n            const def=child?.motionVariants?.default as Record<string,unknown>|undefined;\n            if(def && child){\n              const styles=Object.fromEntries(Object.entries(strokeStyles(edit.attrs)).filter(([k])=>def[k]!==undefined));\n              if(Object.keys(styles).length)queueMutation({type:'updateVariantStyle',nodeId:child.id,variantName:'default',styles});\n            }\n          }\n          flushNow();\n          getDefaultStore().set(shapeEditCommitPendingAtom,false);\n          return;\n        }\n\n        if (ctx.isPrimary) {"
    ],
    [
      "          for (const s of payload.shapes) {\n            for (const u of ctx.styleUpdate(s.dataId, { d: pathDToCss(s.d) })) queuePending(u);\n          }",
      "          if(!payload.strokeOnly) for (const s of payload.shapes) {\n            for (const u of ctx.styleUpdate(s.dataId, { d: pathDToCss(s.d) })) queuePending(u);\n          }\n          for(const edit of strokeEdits){\n            const id=payload.nodeId+'-g'+edit.index;\n            for(const u of ctx.styleUpdate(id,strokeStyles(edit.attrs)))queuePending(u);\n          }"
    ]
  ]
};
const updates=[];
for(const [rel,pairs] of Object.entries(replacements)){
 const file=path.join(root,rel);let s=fs.readFileSync(file,'utf8').replaceAll('\r\n','\n');
 for(const [a,b] of pairs){if(s.split(a).length!==2)throw Error('Stroke persistence contract changed: '+rel+' '+a.slice(0,120));s=s.replace(a,()=>b);}
 updates.push([file,s]);
}
for(const [file,s] of updates)fs.writeFileSync(file,s);
console.log('Okestre: stroke persistence prepared');
