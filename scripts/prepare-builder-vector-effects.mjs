import fs from 'node:fs';
import path from 'node:path';
const workspace=fs.realpathSync(path.join(import.meta.dirname,'..'));
const root=fs.realpathSync(process.argv[2]);
if(!root.startsWith(path.join(workspace,'outputs','builder-source-')))throw Error('Invalid staging directory');
const replacements={
  "src/editor/PropertiesPanel.tsx": [
    [
      "import SvgShapeTool from './tools/SvgShapeTool';",
      "import SvgShapeTool from './tools/SvgShapeTool';\nimport { TransformControl, FilterControl, BackdropFilterControl } from './tools/StylesTool/atoms';\nimport { ToolSection } from './controls';"
    ],
    [
      "            {/* Sketches get the AnimationTool too — they support a\n                draw-on animation. Regular SVG primitives don't (yet),\n                so they stay on the compact panel without it. */}\n            {isSketch && (\n              <>\n                <ToolDivider />\n                <AnimationTool styles={s} onUpdate={updateStyle} />\n              </>\n            )}",
      "            {/* Wrapper-level effects use the same native controls as frames.\n                Keep geometry editing isolated from wrapper mutations. */}\n            <ToolDivider />\n            <ToolSection title=\"Effects\" collapsible defaultOpen>\n              <TransformControl />\n              <FilterControl />\n              <BackdropFilterControl />\n            </ToolSection>\n            <ToolDivider />\n            <AnimationTool styles={s} onUpdate={updateStyle} />"
    ]
  ],
  "src/editor/tools/AnimationTool/AddEffectDropdown.tsx": [
    [
      "isTextNode, isSketchNode, isComponentInstance,",
      "isTextNode, isSketchNode, isVectorNode, isComponentInstance,"
    ],
    [
      "  isSketchNode?: boolean;",
      "  isSketchNode?: boolean;\n  isVectorNode?: boolean;"
    ],
    [
      "  const visibleOptions = ADD_OPTIONS.filter(o =>",
      "  const visibleOptions = [...(isSketchNode ? [{type:'sketchDraw',label:'Draw',desc:'Replay the original sketch strokes.'} as AddOption] : []), ...ADD_OPTIONS].filter(o =>\n    (!isVectorNode || o.type !== 'glide') &&"
    ],
    [
      "          // Sketch wrappers: only one animation type makes sense\n          // (the perfect-freehand draw-on replay), so the type picker\n          // would just be a single-option list. Skip it and create\n          // directly. The user can still edit the resulting config\n          // through the entry's editor popup.\n          if (isSketchNode) {\n            onAdd('sketchDraw');\n            return;\n          }\n",
      ""
    ]
  ],
  "src/editor/tools/AnimationTool/index.tsx": [
    [
      "          isSketchNode={!!node && node.type === 'svg' && node.attrs?.['data-sketch'] === 'true'}",
      "          isVectorNode={node.type === 'svg'}\n          isSketchNode={node.type === 'svg' && node.attrs?.['data-sketch'] === 'true'}"
    ]
  ],
  "src/editor/tools/AnimationTool/ElementEffectsTool.tsx": [
    [
      "  const unsupported=!!node.componentFile||['svg','path','g','circle','rect'].includes(node.type);",
      "  const isVector=node.type==='svg';\n  const unsupported=!!node.componentFile||['path','g','circle','rect'].includes(node.type);"
    ],
    [
      "  const change=(key:string,value:any)=>write({...draft,[key]:value});",
      "  const change=(key:string,value:any)=>write({...draft,[key]:value});"
    ],
    [
      "if(preset[e.target.value])write({...draft,...preset[e.target.value]});",
      "if(preset[e.target.value])write({...draft,...preset[e.target.value],...(isVector?{surface:'none'}:{})});"
    ],
    [
      "<option value=\"glass\">Vidro</option><option value=\"waves\">Ondas · shader</option>",
      "{!isVector&&<><option value=\"glass\">Vidro</option><option value=\"waves\">Ondas · shader</option></>}"
    ],
    [
      "        <label>Superfície<select",
      "        {!isVector&&<><label>Superfície<select"
    ],
    [
      "        <p>Teste no Preview.",
      "        </>}{isVector&&<p>Superfícies HTML não se aplicam a SVG. Use Filter para efeitos visuais.</p>}\n        <p>Teste no Preview."
    ],
    [
      "import runtimeSource from './element-effects-runtime.js?raw';",
      "import runtimeSource from './element-effects-runtime.js?raw';\nimport previousRuntimeSource from './element-effects-runtime-v1.txt?raw';"
    ],
    [
      "export function ensureElementEffects(host:string){",
      "export function ensureElementEffects(host:string,requireVector=false){"
    ],
    [
      "  if(!previous)projectFS.writeFile(runtimePath,'// @ts-nocheck\\n\"use client\";\\n'+runtimeSource+'\\nif(typeof document!==\"undefined\") queueMicrotask(()=>startElementEffects(document));\\n');",
      "  const wrap=(source:string)=>'// @ts-nocheck\\n\"use client\";\\n'+source+'\\nif(typeof document!==\"undefined\") queueMicrotask(()=>startElementEffects(document));\\n';\n  const normalized=(source:string)=>source.replace(/\\r\\n/g,'\\n');\n  if(!previous||normalized(previous)===normalized(wrap(previousRuntimeSource))) {\n    projectFS.writeFile(runtimePath,wrap(runtimeSource));\n  } else if(requireVector&&!previous.includes('// Okestre SVG motion support')) {\n    throw Error('O runtime de efeitos personalizado foi preservado. Atualize-o para habilitar movimento em SVG.');\n  }"
    ],
    [
      "if(next.enabled)ensureElementEffects(activeFile);",
      "if(next.enabled)ensureElementEffects(activeFile,isVector);"
    ]
  ],
  "src/editor/tools/AnimationTool/element-effects-runtime.js": [
    [
      "    if(!(el instanceof win.HTMLElement))return ()=>{};",
      "    const vector=el instanceof win.SVGSVGElement;\n    if(!(el instanceof win.HTMLElement)&&!vector)return ()=>{};"
    ],
    [
      "    const c=config,original={},owned=new Set();",
      "    const c=vector?{...config,surface:'none'}:config,original={},owned=new Set();"
    ],
    [
      "    let frame=0,last=0,disposed=false",
      "    if(vector&&(c.tilt||c.press<1)){if(!el.style.transformBox)set('transform-box','fill-box');if(!el.style.transformOrigin)set('transform-origin','center');}\n    let frame=0,last=0,disposed=false"
    ],
    [
      "// Okestre element effects v1. Shared by preview and exported projects.",
      "// Okestre element effects v1. Shared by preview and exported projects.\n// Okestre SVG motion support"
    ]
  ]
};
const updates=[];
for(const [rel,pairs] of Object.entries(replacements)){
 const file=path.join(root,rel);let s=fs.readFileSync(file,'utf8').replaceAll('\r\n','\n');
 for(const [a,b] of pairs){if(s.split(a).length!==2)throw Error('Vector effects contract changed: '+rel+' '+a.slice(0,120));s=s.replace(a,()=>b);}
 updates.push([file,s]);
}
fs.copyFileSync(path.join(workspace,'builder','element-effects-runtime.js'),path.join(root,'src/editor/tools/AnimationTool/element-effects-runtime-v1.txt'));
for(const [file,s] of updates)fs.writeFileSync(file,s);
console.log('Okestre: vector effects prepared');
