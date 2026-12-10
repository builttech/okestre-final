import fs from 'node:fs';
import path from 'node:path';
const workspace=fs.realpathSync(path.join(import.meta.dirname,'..'));
const root=fs.realpathSync(process.argv[2]);
if(!root.startsWith(path.join(workspace,'outputs','builder-source-')))throw Error('Invalid staging directory');
const replacements={
  "src/svg-editor/core/PenTool.ts": [
    [
      "constructor(model: PathModel, onUpdate?: () => void) {",
      "constructor(model: PathModel, onUpdate?: () => void, private onPreview?: () => void) {"
    ],
    [
      "    this.onUpdate?.();\n  }\n\n  /** Called on pointerup",
      "    (this.onPreview ?? this.onUpdate)?.();\n  }\n\n  /** Called on pointerup"
    ],
    [
      "    this.deactivate();\n    this.onUpdate?.();\n  }\n}",
      "    this.deactivate();\n    (this.onPreview ?? this.onUpdate)?.();\n  }\n}"
    ]
  ],
  "src/svg-editor/core/SvgPathEditor.ts": [
    [
      "      () => this._onModelChange(),\n    );",
      "      () => this._onModelChange(),\n      () => this.render(),\n    );"
    ],
    [
      "  reload(): void {\n    this.selectedCut = null;",
      "  reload(): void {\n    const previousAttrs = this.doc.shapes[0]?.attrs ?? {};\n    this.selectedCut = null;"
    ],
    [
      "    this.selection = emptySelection();\n    this.render();\n  }\n\n  // ── Public API",
      "    // Parsing replaces PathModel instances. The pen must follow the restored\n    // model, not keep writing into the detached pre-undo path.\n    if (!this.doc.shapeCount && this._tool === 'pen') this.doc.addShape(previousAttrs);\n    const model = this.doc.shapes[0]?.path;\n    if (model) {\n      this.penTool = new PenTool(model, () => this._onModelChange(), () => this.render());\n      if (this._tool === 'pen') this.penTool.activate(false);\n    }\n    this.dragging = false;\n    this.dragType = null;\n    this._lastAnchorClick = null;\n    this.selection = emptySelection();\n    this._emitSelection();\n    this.render();\n  }\n\n  // ── Public API"
    ]
  ],
  "src/canvas-sandbox/shape-edit-host.ts": [
    [
      "  if (!bbox || bbox.width <= 0 || bbox.height <= 0) return null;\n  const bx = Math.round(bbox.x);\n  const by = Math.round(bbox.y);\n  const bw = Math.round(bbox.width);\n  const bh = Math.round(bbox.height);",
      "  if (!bbox || ![bbox.x,bbox.y,bbox.width,bbox.height].every(Number.isFinite) || bbox.width < 0 || bbox.height < 0) return null;\n  // A horizontal/vertical (or nearly collinear) path has a zero/tiny\n  // geometric extent on one axis. Never emit a zero-area viewBox/CSS box.\n  // Pad the narrow axis symmetrically in user space, retaining its scale.\n  const bw = Math.max(1, Math.round(bbox.width));\n  const bh = Math.max(1, Math.round(bbox.height));\n  const bx = bbox.width < 1 ? bbox.x + (bbox.width-bw)/2 : Math.round(bbox.x);\n  const by = bbox.height < 1 ? bbox.y + (bbox.height-bh)/2 : Math.round(bbox.y);"
    ],
    [
      "    widthPx: `${Math.round(newWidth)}px`,\n    heightPx: `${Math.round(newHeight)}px`,",
      "    widthPx: `${Math.max(0.001,newWidth < 1 ? r3(newWidth) : Math.round(newWidth))}px`,\n    heightPx: `${Math.max(0.001,newHeight < 1 ? r3(newHeight) : Math.round(newHeight))}px`,"
    ],
    [
      "    e.stopPropagation();\n    if (cmd === 'undo') undoShapeEdit();",
      "    e.stopImmediatePropagation();\n    if (cmd === 'undo') undoShapeEdit();"
    ]
  ]
};
const updates=[];
for(const [rel,pairs] of Object.entries(replacements)){
 const file=path.join(root,rel);let s=fs.readFileSync(file,'utf8').replaceAll('\r\n','\n');
 for(const [a,b] of pairs){if(s.split(a).length!==2)throw Error('Path history contract changed: '+rel+' '+a.slice(0,120));s=s.replace(a,()=>b);}
 updates.push([file,s]);
}
for(const [file,s] of updates)fs.writeFileSync(file,s);
console.log('Okestre: horizontal path and history prepared');
