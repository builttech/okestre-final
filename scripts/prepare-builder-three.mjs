import fs from 'node:fs';
import path from 'node:path';
const workspace=fs.realpathSync(path.join(import.meta.dirname,'..'));
const root=fs.realpathSync(process.argv[2]);
if(!root.startsWith(path.join(workspace,'outputs','builder-source-')))throw Error('Invalid staging directory');
const engine=fs.readFileSync(path.join(workspace,'builder/three-scene-engine.bundle.js'),'utf8');
if(!engine.includes('Three.js 0.180.0')||!engine.includes('mountThreeScene'))throw Error('Invalid Three.js bundle');
const topo=JSON.parse(fs.readFileSync(path.join(workspace,'builder/geo-data/countries-110m.json'),'utf8'));
const license=fs.readFileSync(path.join(workspace,'builder/geo-data/LICENSE'),'utf8');
const round=n=>Math.round(n*100)/100;
const arcs=topo.arcs.map(a=>{let x=0,y=0;return a.map(([dx,dy])=>{x+=dx;y+=dy;return [round(x*topo.transform.scale[0]+topo.transform.translate[0]),round(y*topo.transform.scale[1]+topo.transform.translate[1])];});});
const ring=ids=>ids.flatMap((i,j)=>{const a=i<0?[...arcs[~i]].reverse():arcs[i];return j?a.slice(1):a;});
const countries=topo.objects.countries.geometries.map(g=>({id:String(g.id??g.properties.name),name:g.properties.name,polygons:(g.type==='Polygon'?[g.arcs]:g.arcs).map(p=>p.map(ring))}));
const num=(label,d,min,max,step=1)=>({type:'number',label,default:d,min,max,step});
const col=(label,d)=>({type:'color',label,default:d});
const toggle=(label,d)=>({type:'toggle',label,default:d});
const sel=(label,d,values)=>({type:'select',label,default:d,options:values.map(v=>({label:v,value:v}))});
const txt=(label,d)=>({type:'text',label,default:d});
const upload=(label,accept)=>({type:'upload',label,default:'',accept,uploadSource:'model'});
const defs=[
 ['Earth','Earth 3D','earth','#38bdf8','#93c5fd'],
 ['ExtrudedMap','Extruded Map','extruded','#38bdf8','#a5f3fc'],
 ['Terrain','Terrain 3D','terrain','#124f66','#b5f3ce'],
 ['Typography','3D Typography','text','#a78bfa','#ddd6fe'],
 ['ModelViewer','Model Viewer','model','#818cf8','#c4b5fd'],
];
const entries=[],cards=[],toolbar=[],previews=[];
const depPath='lib/okestre-three-engine.js';
for(const [name,label,kind,primary,accent] of defs){
 const tag='Okestre'+name+'WebGL',id='cs-okestre'+tag,icon='scene'+tag,geo=kind==='earth'||kind==='extruded';
 const controls={color:col(kind==='earth'?'Land color':'Color',primary),accent:col('Accent',accent),background:col('Background','#080d1d'),transparent:toggle('Transparent background',false),zoom:num('Zoom',1,.5,2.5,.05),yaw:num('Rotation Y',kind==='extruded'?0:15,-180,180),pitch:num('Rotation X',kind==='extruded'?-18:12,-85,85),animate:toggle('Auto rotate',kind!=='extruded'),speed:num('Rotation speed',1,0,5,.1),interactive:toggle('Interactive',true),zoomEnabled:toggle('Scroll zoom',false),ambient:num('Ambient light',1.1,0,3,.05),light:num('Key light',2.4,0,5,.1),quality:sel('Quality','medium',['low','medium','high'])};
 if(kind!=='model')Object.assign(controls,{roughness:num('Roughness',kind==='earth'?.85:kind==='terrain'?.88:kind==='text'?.38:.6,0,1,.01),metalness:num('Metalness',kind==='text'?.3:kind==='terrain'?0:.08,0,1,.01),wireframe:toggle('Wireframe',false)});
 if(kind==='earth')Object.assign(controls,{ocean:col('Ocean color','#123365'),borders:toggle('Country borders',true),atmosphere:num('Atmosphere',.14,0,.5,.01),textureUrl:{...upload('Earth texture','image/*'),uploadSource:'image'}});
 if(kind==='extruded')controls.depth=num('Extrusion',.08,.015,.3,.005);
 if(kind==='terrain')Object.assign(controls,{height:num('Terrain height',.65,0,1.5,.05),resolution:num('Resolution',48,12,96),wireframe:toggle('Wireframe',false)});
 if(kind==='text')Object.assign(controls,{text:txt('Text','Okestre'),depth:num('Depth',.12,.02,.5,.01),bevel:toggle('Bevel',true)});
 if(kind==='model')controls.modelUrl=upload('GLB / glTF model','.glb,.gltf');
 const defaults=Object.fromEntries(Object.entries(controls).map(([k,v])=>[k,v.default])),keys=Object.keys(defaults);
 const header="'use client';\n/** @label "+JSON.stringify(label)+" */\n/** @comment "+JSON.stringify('Three.js / WebGL 2 scene with local runtime and responsive controls.')+" */\n/** @defaultWidth 600 */\n/** @defaultHeight 400 */\n/** @controls "+JSON.stringify(controls,null,2)+" */\n";
 const body="import React,{useEffect,useRef} from 'react';\nimport {withResponsiveProps,useStaticCanvas} from '@revyme/runtime';\nimport {mountThreeScene} from '@/lib/okestre-three-engine';\n"+
 (geo?'/* Natural Earth via world-atlas 2.0.2.\n'+license+'\n*/\n':'')+
 "const countries="+JSON.stringify(geo?countries:[])+";\n"+
 "function "+tag+"({"+keys.map(k=>k+'='+JSON.stringify(defaults[k])).join(',')+",...props}:any){\n const root=useRef<HTMLDivElement>(null),staticCanvas=useStaticCanvas();\n useEffect(()=>{if(root.current)return mountThreeScene(root.current,{"+keys.join(',')+"},'"+kind+"',countries,staticCanvas);},[staticCanvas,"+keys.join(',')+"]);\n return <div {...props} ref={root} data-okestre-webgl=\""+kind+"\" style={{position:'relative',overflow:'hidden',background:transparent?'transparent':background,...props.style}}><span data-scene-status role=\"status\" style={{position:'absolute',inset:'auto 8px 8px',textAlign:'center',font:'12px system-ui',color:accent,pointerEvents:'none'}} hidden></span></div>;\n}\nexport default withResponsiveProps("+tag+");\n";
 entries.push(['components/'+tag+'.tsx',header+body]);
 cards.push({id,name:label,iconKey:icon,gradientColors:[primary,accent]});toolbar.push([id,{tag,width:600,height:400}]);
 const art=kind==='earth'?'<circle cx="50" cy="30" r="24" fill="#123365" stroke="#93c5fd"/><path d="M31 16 41 12 49 19 41 28 39 39 31 31Z M53 19 68 13 72 25 61 32 57 43 49 32Z" fill="#38bdf8"/>':kind==='extruded'?'<g transform="translate(0 6) skewX(-15)"><path d="M20 18 38 13 49 24 38 36 30 42 18 29Z M55 13 80 17 84 27 71 35 61 42 49 29Z" fill="#123365" stroke="#38bdf8" strokeWidth="2"/><path d="M20 14 38 9 49 20 38 32 30 38 18 25Z M55 9 80 13 84 23 71 31 61 38 49 25Z" fill="#38bdf8"/></g>':kind==='terrain'?'<path d="M8 43 27 16 42 35 63 9 93 43 68 53 28 51Z" fill="#124f66" stroke="#b5f3ce"/><path d="M8 43 42 35 68 53 M27 16 28 51 M63 9 68 53 M42 35 93 43" fill="none" stroke="#b5f3ce" opacity=".6"/>':kind==='text'?'<text x="49" y="40" textAnchor="middle" fontSize="29" fontWeight="bold" fill="#4c1d95">Aa</text><text x="46" y="36" textAnchor="middle" fontSize="29" fontWeight="bold" fill="#c4b5fd">Aa</text>':'<path d="M50 7 75 23 67 49 33 49 25 23Z M50 7 50 37 25 23 M50 37 75 23 M50 37 67 49 M50 37 33 49" fill="none" stroke="#c4b5fd" strokeWidth="1.5"/>';
 previews.push('export function '+icon+'(){return <svg aria-hidden="true" viewBox="0 0 100 60" width="100%" height="100%"><rect width="100" height="60" rx="6" fill="#080d1d"/>'+art+'</svg>;}');
}
const changes=new Map();
function edit(rel,a,b){const f=path.join(root,rel),s=changes.get(f)??fs.readFileSync(f,'utf8').replaceAll('\r\n','\n');if(s.includes(b))return;if(s.split(a).length!==2)throw Error('WebGL contract changed: '+rel+' '+a.slice(0,120));changes.set(f,s.replace(a,()=>b));}
const registry="export const OKESTRE_WEBGL_ELEMENTS: [string,string][] = "+JSON.stringify(entries)+";\nexport const THREE_ENGINE_PATH="+JSON.stringify(depPath)+";\nexport const THREE_ENGINE_SOURCE="+JSON.stringify(engine)+";\nexport function repairThreeEngine(files: Map<string,string>): string[] { if(files.has(THREE_ENGINE_PATH))return [];if(!Array.from(files.entries()).some(([p,s])=>p.startsWith('components/')&&s.includes(\"from '@/lib/okestre-three-engine'\")&&s.includes('data-okestre-webgl')))return [];files.set(THREE_ENGINE_PATH,THREE_ENGINE_SOURCE);return [THREE_ENGINE_PATH]; }\n";
changes.set(path.join(root,'src/code/project/default-code-components/OkestreWebGL.ts'),registry);
changes.set(path.join(root,'src/shared/insert-items/okestre-webgl-previews.tsx'),"import React from 'react';\n"+previews.join('\n'));
edit('src/code/project/project-fs.ts',"import { OKESTRE_3D_ELEMENTS }","import { OKESTRE_WEBGL_ELEMENTS,THREE_ENGINE_PATH,THREE_ENGINE_SOURCE,repairThreeEngine } from './default-code-components/OkestreWebGL';\nimport { OKESTRE_3D_ELEMENTS }");
edit('src/code/project/project-fs.ts',"  ...OKESTRE_3D_ELEMENTS,","  ...OKESTRE_3D_ELEMENTS,\n  ...OKESTRE_WEBGL_ELEMENTS,");
edit('src/code/project/project-fs.ts',"    repairLegacyMasterInstances(this.files);","    repairLegacyMasterInstances(this.files);\n    repairThreeEngine(this.files);");
edit('src/code/project/project-fs.ts',"    for (const path of repairLegacyMasterInstances(this.activeFiles())) trace.action('project-fs:restored-master-instance-props', { path });","    for (const path of repairLegacyMasterInstances(this.activeFiles())) trace.action('project-fs:restored-master-instance-props', { path });\n    for (const path of repairThreeEngine(this.activeFiles())) trace.action('project-fs:restored-three-engine', { path });");
{
 const f=path.join(root,'src/code/project/project-fs.ts');
 const s=changes.get(f)??fs.readFileSync(f,'utf8').replaceAll('\r\n','\n');
 const updated=s.replace(/(^[ \t]*)repairLegacyMasterInstances\(out\);(?!\n[ \t]*repairThreeEngine\(out\);)/gm,'$1repairLegacyMasterInstances(out);\n$1repairThreeEngine(out);');
 changes.set(f,updated);
}
edit('src/code/project/project-fs.ts',"  if (!entry) return null; // not a built-in we know about","  if (!entry) return null; // not a built-in we know about\n  if(OKESTRE_WEBGL_ELEMENTS.some(([p])=>p===path)&&fs.readFile(THREE_ENGINE_PATH)==null)fs.writeFile(THREE_ENGINE_PATH,THREE_ENGINE_SOURCE);");
edit('src/preview-sandbox/main.tsx',"import { repairLegacyMasterInstances }","import { repairThreeEngine } from '@/code/project/default-code-components/OkestreWebGL';\nimport { repairLegacyMasterInstances }");
edit('src/preview-sandbox/main.tsx',"    repairLegacyMasterInstances(incoming);","    repairLegacyMasterInstances(incoming);\n    repairThreeEngine(incoming);");
edit('src/preview-sandbox/main.tsx',"...repairLegacyMasterInstances(projectFiles)];","...repairLegacyMasterInstances(projectFiles),...repairThreeEngine(projectFiles)];");
const dataFile=path.join(root,'src/shared/insert-items/element-data.ts');
let data=fs.readFileSync(dataFile,'utf8').replaceAll('\r\n','\n');
const cat=data.match(/  \{ id: 'creative-3d', label: '3D Elements', iconKey: 'creative3D', columns: 2, sections: (\[.*\]) \},/);
if(!cat)throw Error('Missing 3D category');
const sections=JSON.parse(cat[1]).filter(s=>s.id!=='3d-webgl');
sections.push({id:'3d-webgl',label:'WebGL & Models',items:cards});
changes.set(dataFile,data.replace(cat[0],()=>cat[0].replace(cat[1],()=>JSON.stringify(sections))));
edit('src/canvas/drag/toolbar-item-config.ts',"  'cs-designCursor':",toolbar.map(([id,c])=>'  '+JSON.stringify(id)+': '+JSON.stringify(c)+',').join('\n')+"\n  'cs-designCursor':");
if(!fs.readFileSync(path.join(root,'src/shared/insert-items/element-icons.tsx'),'utf8').includes('import * as OkestreWebGLPreviews '))edit('src/shared/insert-items/element-icons.tsx',"import React from 'react';","import React from 'react';\nimport * as OkestreWebGLPreviews from './okestre-webgl-previews';");
edit('src/shared/insert-items/element-icons.tsx',"  ...Okestre3DPreviews,","  ...Okestre3DPreviews,\n  ...OkestreWebGLPreviews,");
for(const [f,s] of changes)fs.writeFileSync(f,s);
console.log('Okestre: five WebGL components registered, shared local engine',engine.length);
