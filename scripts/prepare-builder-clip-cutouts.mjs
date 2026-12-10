// Apply the localized cutout editor to a prepared Builder copy, never upstream.
import {readFile,writeFile,copyFile,realpath} from 'node:fs/promises';
import {resolve,relative,isAbsolute,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=await realpath(resolve(dirname(fileURLToPath(import.meta.url)),'..'));
const stage=await realpath(resolve(process.argv[2]||''));
const rel=relative(root,stage);
if(!rel||rel.startsWith('..')||isAbsolute(rel)||!rel.replaceAll('\\','/').startsWith('outputs/builder-source-'))
  throw Error('Prepared Builder stage must be inside the official project.');
const control=resolve(stage,'src/editor/tools/StylesTool/atoms/ClipPathControl.tsx');
const checked=await realpath(control);
if(relative(stage,checked).startsWith('..'))throw Error('Unexpected linked source.');
let source=(await readFile(control,'utf8')).replaceAll('\r\n','\n');
function replace(needle,value){
  if(source.split(needle).length!==2)throw Error('Clip Path upstream contract changed: '+needle.slice(0,100));
  source=source.replace(needle,value);
}
if(!source.includes('data-okestre-cutout-entry')){
  replace("import { useState, useRef, useEffect, useCallback } from 'react';",
    "import { useState, useRef, useEffect, useCallback } from 'react';\nimport { ClipCutoutControls } from './OkestreClipCutoutControls';\nimport { cutoutPoints, inferCutout, DEFAULT_CUTOUT, type Cutout } from '@/shared/okestre-clip-cutouts';");
  replace('  const dataRef = useRef(data);',
    "  const [freeform, setFreeform] = useState(false);\n  const cutout = !freeform && data.type === 'polygon' && data.points.every(p=>p.every(v=>v.unit==='%')) ? inferCutout(data.points.map(([x,y])=>[x.v,y.v])) : null;\n  const dataRef = useRef(data);");
  replace('    setData(initialData);\n    // eslint-disable-next-line',
    '    setData(initialData);\n    setFreeform(false);\n    // eslint-disable-next-line');
  replace('  return (\n    <div className="flex flex-col gap-2">\n      <ToolSegmentedControl',
    "  // Generated cutouts have many sampled vertices. Keep the canvas clean\n  // while editing parameters, and expose the original native point editor on demand.\n  useEffect(() => { if(showOverlay) setActiveClipPath(cutout ? null : data); }, [showOverlay,cutout===null,data,setActiveClipPath]);\n  const applyCutout=(c:Cutout)=>{setFreeform(false);write({...createDefaultClipPath('polygon'),points:presetToPoints(cutoutPoints(c))});};\n  return (\n    <div className=\"flex flex-col gap-2\">\n      <ToolSegmentedControl");
  replace("onChange={(v) => write(createDefaultClipPath(v as ClipPathType))}",
    "onChange={(v) => {setFreeform(false);if(v!==data.type)write(createDefaultClipPath(v as ClipPathType));}}");
  replace("      {data.type === 'polygon' && (\n        <div className=\"grid grid-cols-6 gap-1\">",
    "      {data.type === 'polygon' && !cutout && (\n        <button data-okestre-cutout-entry type=\"button\" className=\"w-full rounded-sm border border-[var(--control-border)] py-2 text-xs text-[var(--text-primary)] hover:bg-[var(--choice-bg)]\" onClick={()=>applyCutout(inferCutout(data.points.map(([x,y])=>[x.v,y.v]))||DEFAULT_CUTOUT)}>＋ Recortes personalizados</button>\n      )}\n      {cutout && <ClipCutoutControls value={cutout} onChange={applyCutout} onFreeform={()=>setFreeform(true)} />}\n      {data.type === 'polygon' && !cutout && (\n        <div className=\"grid grid-cols-6 gap-1\">");
  replace("onClick={() => write({ ...data, points: presetToPoints(preset.points) })}",
    "onClick={() => {setFreeform(true);write({ ...data, points: presetToPoints(preset.points) });}}");
  replace("      {data.type === 'polygon' && (\n        <div className=\"flex items-center justify-between\">",
    "      {data.type === 'polygon' && !cutout && (\n        <div className=\"flex items-center justify-between\">");
  await writeFile(control,source);
}

// Preserve the native CSS fill rule on parse/format (including saved inverse
// shapes). This is deliberately a separate migration for already adapted stages.
const utils=resolve(stage,'src/shared/clippath-utils.ts');
let utilSource=(await readFile(utils,'utf8')).replaceAll('\r\n','\n');
function substitute(s,a,b){if(s.split(a).length!==2)throw Error('Clip subtract contract changed: '+a.slice(0,100));return s.replace(a,b);}
if(!utilSource.includes('fillRule?:')){
  utilSource=substitute(utilSource,'  type: ClipPathType;',"  type: ClipPathType;\n  fillRule?: 'evenodd' | 'nonzero';");
  utilSource=substitute(utilSource,'    base.points = parsePolygon(polyMatch[1]);', "    const match = polyMatch[1].match(/^\\s*(evenodd|nonzero)\\s*,\\s*/i);\n    if(match)base.fillRule=match[1].toLowerCase() as 'evenodd'|'nonzero';\n    base.points = parsePolygon(match ? polyMatch[1].slice(match[0].length) : polyMatch[1]);");
  utilSource=substitute(utilSource,'return `polygon(${pts})`;','return `polygon(${data.fillRule ? data.fillRule + ", " : ""}${pts})`;');
  await writeFile(utils,utilSource);
}
if(!source.includes('data-okestre-subtract-entry')){
  replace("import { ClipCutoutControls } from './OkestreClipCutoutControls';","import { ClipCutoutControls } from './OkestreClipCutoutControls';\nimport { ClipSubtractControls } from './OkestreClipSubtractControls';\nimport { decodeRings, encodeRings, ellipseRing, roundedRing, fitRing, ringBox, validRings, type CutRing } from '@/shared/okestre-clip-cutouts';");
  replace("  const cutout = !freeform && data.type === 'polygon'", "  const rings = data.type==='polygon' && data.fillRule==='evenodd' && data.points.every(p=>p.every(v=>v.unit==='%')) ? decodeRings(data.points.map(([x,y])=>[x.v,y.v])) : null;\n  const cutout = !data.fillRule && !freeform && data.type === 'polygon'");
  replace('setActiveClipPath(cutout ? null : data); }, [showOverlay,cutout===null,data,setActiveClipPath]);','setActiveClipPath(cutout || rings ? null : data); }, [showOverlay,cutout===null,rings===null,data,setActiveClipPath]);');
  replace("  return (\n    <div className=\"flex flex-col gap-2\">\n      <ToolSegmentedControl", "  const applyRings=(r:CutRing[])=>{if(validRings(r)){setFreeform(false);write({...createDefaultClipPath('polygon'),fillRule:'evenodd',points:presetToPoints(encodeRings(r))});}};\n  const enterSubtract=()=>{let shape:CutRing=roundedRing(0);let width=32,height=32,x=34,y=34;\n    if(data.type==='circle'||data.type==='ellipse'){shape=ellipseRing();width=data.type==='circle'?data.radius*2:data.radiusX*2;height=data.type==='circle'?width:data.radiusY*2;width=Math.min(90,Math.max(5,width));height=Math.min(90,Math.max(5,height));x=data.centerX-width/2;y=data.centerY-height/2;}\n    else if(data.type==='inset'){shape=roundedRing(data.round>0?15:0);width=Math.max(5,Math.min(90,100-data.left-data.right));height=Math.max(5,Math.min(90,100-data.top-data.bottom));x=data.left;y=data.top;}\n    else if(data.type==='polygon'&&!cutout&&!data.fillRule&&data.points.every(p=>p.every(v=>v.unit==='%'))){const p=data.points.map(([a,b])=>[a.v,b.v] as [number,number]);const b=ringBox(p);if(p.length>=3&&p.length<=128&&b.width>0&&b.height>0)shape=p;}\n    const next=fitRing(shape,{x,y,width,height});applyRings([validRings([next])?next:fitRing(ellipseRing(),{x:34,y:34,width:32,height:32})]);};\n  if(rings)return <ClipSubtractControls rings={rings} onChange={applyRings} onExit={()=>{setFreeform(true);write({...createDefaultClipPath('polygon'),points:presetToPoints(rings[0])});}}/>;\n  return (\n    <div className=\"flex flex-col gap-2\">\n      <button type=\"button\" data-okestre-subtract-entry className=\"rounded-sm border border-[var(--control-border)] py-2 text-xs hover:bg-[var(--choice-bg)]\" onClick={enterSubtract}>− Subtrair formas</button>\n      <ToolSegmentedControl");
  await writeFile(control,source);
}

 // Unified UX: the normal CSS primitives stay in the normal editor.
 // Custom edge and freely positioned holes share one entry and one header.
if(!source.includes('data-okestre-custom-mode')){
  replace("validRings, type CutRing } from '@/shared/okestre-clip-cutouts';","validRings, edgeCutoutRing, type CutRing } from '@/shared/okestre-clip-cutouts';");
  replace('  const dataRef = useRef(data);','  const [customOpen,setCustomOpen]=useState(Boolean(cutout||rings));\n  const dataRef = useRef(data);');
  replace('    setData(initialData);\n    setFreeform(false);','    setData(initialData);\n    setFreeform(false);\n    const points=initialData.points.every(p=>p.every(v=>v.unit===\'%\'))?initialData.points.map(([x,y])=>[x.v,y.v] as [number,number]):[];\n    setCustomOpen(initialData.type===\'polygon\'&&Boolean(initialData.fillRule===\'evenodd\'?decodeRings(points):!initialData.fillRule&&inferCutout(points)));');
  replace('if(showOverlay) setActiveClipPath(cutout || rings ? null : data); }, [showOverlay,cutout===null,rings===null,data,setActiveClipPath]);','if(showOverlay) setActiveClipPath(customOpen || rings ? null : data); }, [showOverlay,customOpen,rings===null,data,setActiveClipPath]);');
  replace('  const enterSubtract=()=>{let shape:CutRing=roundedRing(0);','  const enterSubtract=()=>{if(cutout){const ring=edgeCutoutRing(cutout);if(validRings([ring])){applyRings([ring]);return;}}let shape:CutRing=roundedRing(0);');
  replace("  if(rings)return <ClipSubtractControls rings={rings} onChange={applyRings} onExit={()=>{setFreeform(true);write({...createDefaultClipPath('polygon'),points:presetToPoints(rings[0])});}}/>;",`  if(customOpen)return <div data-okestre-custom-mode className="flex flex-col gap-2 max-h-[70vh] overflow-y-auto">
    <div className="flex items-center justify-between gap-2"><strong className="text-xs">Recortes personalizados</strong><button type="button" className="text-[11px] underline text-[var(--text-secondary)]" onClick={()=>{setCustomOpen(false);setFreeform(true);}}>Formas básicas</button></div>
    <div className="grid grid-cols-2 gap-1" role="group" aria-label="Tipo de recorte personalizado">
      <button type="button" aria-pressed={!!cutout} className={'rounded-sm border border-[var(--control-border)] py-2 text-xs '+(cutout?'bg-[var(--choice-bg)] font-semibold':'')} onClick={()=>{if(cutout)return;if(rings&&!window.confirm('Substituir os recortes livres por um recorte de borda?'))return;applyCutout(DEFAULT_CUTOUT);}}>Na borda</button>
      <button type="button" data-okestre-subtract-entry aria-pressed={!!rings} className={'rounded-sm border border-[var(--control-border)] py-2 text-xs '+(rings?'bg-[var(--choice-bg)] font-semibold':'')} onClick={()=>{if(!rings)enterSubtract();}}>Forma livre</button>
    </div>
    {cutout?<ClipCutoutControls value={cutout} onChange={applyCutout} onFreeform={()=>{setFreeform(true);setCustomOpen(false);}}/>:rings?<ClipSubtractControls rings={rings} onChange={applyRings}/>:<p className="text-xs text-[var(--text-secondary)]">Na borda: cortes em degrau, diagonal ou curva. Forma livre: recortes geométricos com posição X/Y independente.</p>}
  </div>;`);
  replace('      <button type="button" data-okestre-subtract-entry className="rounded-sm border border-[var(--control-border)] py-2 text-xs hover:bg-[var(--choice-bg)]" onClick={enterSubtract}>− Subtrair formas</button>\n','');
  replace('onChange={(v) => {setFreeform(false);if(v!==data.type)write(createDefaultClipPath(v as ClipPathType));}}','onChange={(v) => {setFreeform(false);if(v!==data.type||rings||cutout||data.fillRule)write(createDefaultClipPath(v as ClipPathType));}}');
  replace(`      {data.type === 'polygon' && !cutout && (
        <button data-okestre-cutout-entry type="button" className="w-full rounded-sm border border-[var(--control-border)] py-2 text-xs text-[var(--text-primary)] hover:bg-[var(--choice-bg)]" onClick={()=>applyCutout(inferCutout(data.points.map(([x,y])=>[x.v,y.v]))||DEFAULT_CUTOUT)}>＋ Recortes personalizados</button>
      )}
      {cutout && <ClipCutoutControls value={cutout} onChange={applyCutout} onFreeform={()=>setFreeform(true)} />}`,`      <button data-okestre-cutout-entry type="button" className="w-full rounded-sm border border-[var(--control-border)] py-2 text-xs text-[var(--text-primary)] hover:bg-[var(--choice-bg)]" onClick={()=>{setFreeform(false);setCustomOpen(true);}}>＋ Recortes personalizados</button>`);
  replace("onClick={() => {setFreeform(true);write({ ...data, points: presetToPoints(preset.points) });}}","onClick={() => {setFreeform(true);write({...createDefaultClipPath('polygon'),points:presetToPoints(preset.points)});}}");
  // Zero is a valid centre for CSS circle/ellipse. Invalid text keeps the old value.
  source=source.replaceAll('centerX: parseFloat(v) || 50','centerX: Number.isFinite(parseFloat(v)) ? parseFloat(v) : data.centerX').replaceAll('centerY: parseFloat(v) || 50','centerY: Number.isFinite(parseFloat(v)) ? parseFloat(v) : data.centerY');
  await writeFile(control,source);
}
// Radius support for both original and already customized stages.
if(!source.includes('encodeCutout(c)')){
  replace("import { cutoutPoints, inferCutout, DEFAULT_CUTOUT, type Cutout }","import { cutoutPoints, encodeCutout, inferCutout, DEFAULT_CUTOUT, type Cutout }");
  replace("const cutout = !data.fillRule && !freeform && data.type === 'polygon' && data.points.every(p=>p.every(v=>v.unit==='%')) ? inferCutout(data.points.map(([x,y])=>[x.v,y.v])) : null;","const recognizedCutout = !data.fillRule && data.type === 'polygon' && data.points.every(p=>p.every(v=>v.unit==='%')) ? inferCutout(data.points.map(([x,y])=>[x.v,y.v])) : null;\n  const cutout = freeform ? null : recognizedCutout;");
  replace("if(showOverlay) setActiveClipPath(customOpen || rings ? null : data); }, [showOverlay,customOpen,rings===null,data,setActiveClipPath]);","if(showOverlay) setActiveClipPath(customOpen || rings || recognizedCutout?.radius ? null : data); }, [showOverlay,customOpen,rings===null,recognizedCutout?.radius,data,setActiveClipPath]);");
  replace("points:presetToPoints(cutoutPoints(c))","points:presetToPoints(encodeCutout(c))");
  replace("onFreeform={()=>{setFreeform(true);setCustomOpen(false);}}","onFreeform={()=>{setFreeform(true);setCustomOpen(false);if(cutout.radius)write({...createDefaultClipPath('polygon'),points:presetToPoints(cutoutPoints(cutout))});}}");
  await writeFile(control,source);
}
await copyFile(resolve(root,'builder/ClipSubtractControls.tsx'),resolve(stage,'src/editor/tools/StylesTool/atoms/OkestreClipSubtractControls.tsx'));
await copyFile(resolve(root,'builder/clip-cutouts.ts'),resolve(stage,'src/shared/okestre-clip-cutouts.ts'));
await copyFile(resolve(root,'builder/ClipCutoutControls.tsx'),resolve(stage,'src/editor/tools/StylesTool/atoms/OkestreClipCutoutControls.tsx'));
await copyFile(resolve(root,'builder/clip-cutouts.test.ts'),resolve(stage,'src/shared/okestre-clip-cutouts.test.ts'));
console.log('Localized clip cutouts prepared.');
