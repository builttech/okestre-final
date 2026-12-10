import fs from 'node:fs';
import path from 'node:path';
const workspace=fs.realpathSync(path.join(import.meta.dirname,'..'));
const root=fs.realpathSync(process.argv[2]);
if(!root.startsWith(path.join(workspace,'outputs','builder-source-')))throw Error('Invalid staging directory');
const geo=JSON.parse(fs.readFileSync(path.join(workspace,'builder/geo-data/countries-110m.json'),'utf8'));
const license=fs.readFileSync(path.join(workspace,'builder/geo-data/LICENSE'),'utf8');
const round=n=>Math.round(n*100)/100;
const arcs=geo.arcs.map(a=>{let x=0,y=0;return a.map(([dx,dy])=>{x+=dx;y+=dy;return [round(x*geo.transform.scale[0]+geo.transform.translate[0]),round(y*geo.transform.scale[1]+geo.transform.translate[1])];});});
const ring=ids=>ids.flatMap((i,j)=>{const a=i<0?[...arcs[~i]].reverse():arcs[i];return j?a.slice(1):a;});
const countries=geo.objects.countries.geometries.map(g=>({id:String(g.id??g.properties.name),name:g.properties.name,rings:(g.type==='Polygon'?[g.arcs]:g.arcs).flatMap(p=>p.map(ring))}));
const inside=(x,y,ring)=>{let yes=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const a=ring[i],b=ring[j];if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])yes=!yes;}return yes;};
const bounded=countries.map(c=>c.rings.map(r=>({r,minX:Math.min(...r.map(p=>p[0])),maxX:Math.max(...r.map(p=>p[0])),minY:Math.min(...r.map(p=>p[1])),maxY:Math.max(...r.map(p=>p[1]))})));
const samples=[];
for(let lat=-87;lat<=87;lat+=1.8){const count=Math.max(6,Math.round(200*Math.cos(lat*Math.PI/180)));for(let j=0;j<count;j++){const lon=-180+360*(j+.5)/count;const id=bounded.findIndex(rs=>rs.some(({r,minX,maxX,minY,maxY})=>lon>=minX&&lon<=maxX&&lat>=minY&&lat<=maxY&&inside(lon,lat,r)));if(id>=0)samples.push([round(lon),round(lat),id]);}}
const [engine,component]=fs.readFileSync(path.join(workspace,'builder/scene-3d-renderer.tsx.txt'),'utf8').split('// COMPONENT_TEMPLATE');
const geographicEngine=engine.replace('GEOGRAPHY_COUNTRIES',JSON.stringify(countries.map(({id,name})=>({id,name,rings:[]})))).replace('GEOGRAPHY_SAMPLES',JSON.stringify(samples));
const mapEngine=engine.replace('GEOGRAPHY_COUNTRIES',JSON.stringify(countries)).replace('GEOGRAPHY_SAMPLES','[]');
const basicEngine=engine.replace('GEOGRAPHY_COUNTRIES','[]').replace('GEOGRAPHY_SAMPLES','[]');
const notice='/* Geographic data: Natural Earth via world-atlas 2.0.2.\n'+license+'\n*/\n';
const defs=[
 ['InteractiveGlobe','Interactive Globe','globe','Globes & Maps','#38bdf8','#93c5fd'],
 ['DottedGlobe','Dotted Globe','dots','Globes & Maps','#22d3ee','#a5f3fc'],
 ['NetworkGlobe','Network Globe','network','Globes & Maps','#818cf8','#f0abfc'],
 ['WorldMap','World Map','map','Globes & Maps','#38bdf8','#a5f3fc'],
 ['ParticleSphere','Particle Sphere','particles','Particles & Scenes','#7c3aed','#c4b5fd'],
 ['Galaxy','Galaxy','galaxy','Particles & Scenes','#6366f1','#f0abfc'],
 ['FluidSphere','Fluid Sphere','fluid','Geometries','#14b8a6','#99f6e4'],
 ['Torus','Torus','torus','Geometries','#8b5cf6','#ddd6fe'],
 ['FloatingCube','Floating Cube','cube','Geometries','#2563eb','#93c5fd'],
];
const num=(label,d,min,max,step=1)=>({type:'number',label,default:d,min,max,step});
const col=(label,d)=>({type:'color',label,default:d});
const toggle=(label,d)=>({type:'toggle',label,default:d});
const sel=(label,d,values)=>({type:'select',label,default:d,options:values.map(v=>({label:v,value:v}))});
const txt=(label,d)=>({type:'text',label,default:d});
const list=(label,d,fields,itemLabel)=>({type:'objectList',label,default:d,item:{controls:fields},itemLabel});
const entries=[],sections=new Map(),toolbar=[],previews=[],changes=new Map();
function edit(rel,a,b){const f=path.join(root,rel),s=changes.get(f)??fs.readFileSync(f,'utf8').replaceAll('\r\n','\n');if(s.includes(b))return;if(s.split(a).length!==2)throw Error('3D catalog contract changed: '+rel+' '+a);changes.set(f,s.replace(a,()=>b));}
for(const [name,label,kind,section,color,accent] of defs){
 const geo=section==='Globes & Maps',flat=kind==='map',tag='Okestre'+name+'3D',id='cs-okestre'+tag,icon='scene'+tag;
 const controls={color:col(geo?'Land color':'Color',color),accent:col('Accent color',accent),background:col('Background','#080d1d'),zoom:num('Zoom',1,.5,2.5,.05),interactive:toggle('Interactive',true),zoomEnabled:toggle('Scroll zoom',false),quality:sel('Quality','medium',['low','medium','high'])};
 if(!flat)Object.assign(controls,{yaw:num('Rotation Y',geo?0:25,-180,180),pitch:num('Rotation X',geo?12:kind==='galaxy'?40:20,-85,85),animate:toggle('Auto rotate',true),speed:num('Rotation speed',1,0,5,.1)});
 if(geo)Object.assign(controls,{ocean:col(flat?'Border color':'Ocean color','#162d53'),markers:list('Markers',kind==='network'?[{lat:-23.55,lon:-46.63,label:'São Paulo'},{lat:51.5,lon:-.12,label:'London'},{lat:35.68,lon:139.69,label:'Tokyo'}]:[],{label:txt('Name','Location'),lat:{...num('Latitude',0,-90,90,.01),displayStepper:true},lon:{...num('Longitude',0,-180,180,.01),displayStepper:true}},'label'),markerSize:num('Marker size',3.4,2,12,.2),showMarkerLabels:toggle('Marker labels',false)});
 if(kind==='network')Object.assign(controls,{connectionMode:sel('Connection mode','automatic',['automatic','custom','none']),connections:list('Connections',[],{from:txt('From marker','São Paulo'),to:txt('To marker','London'),color:col('Line color','#f0abfc')},'to'),connectionWidth:num('Line width',1.4,.5,6,.1)});
 if(geo&&!flat)controls.grid=toggle('Latitude / longitude grid',true);
 if(!flat&&kind!=='cube'&&kind!=='fluid'&&kind!=='torus')controls.pointSize=num('Point size',geo?1:1.5,.3,4,.1);
 if(kind==='particles'||kind==='galaxy')controls.density=num('Particle count',500,40,800,10);
 const defaults={yaw:0,pitch:0,animate:false,speed:1,grid:false,ocean:'#162d53',markers:[],markerSize:3.4,showMarkerLabels:false,connections:[],connectionMode:'automatic',connectionWidth:1.4,pointSize:1,density:500,...Object.fromEntries(Object.entries(controls).map(([k,v])=>[k,v.default]))};
 const keys=Object.keys(defaults);
 const body=component.replaceAll('COMPONENT',tag).replace('DEFAULTS',keys.map(k=>k+'='+JSON.stringify(defaults[k])).join(',')).replace('CONFIG',keys.join(',')).replace('DEPS',keys.map(k=>['markers','connections'].includes(k)?'JSON.stringify('+k+')':k).join(',')).replaceAll('KIND',kind).replaceAll('LABEL',label);
 const header="'use client';\n/** @label "+JSON.stringify(label)+" */\n/** @comment "+JSON.stringify('Interactive 3D projection. Portable Canvas renderer; no remote assets required.')+" */\n/** @defaultWidth 600 */\n/** @defaultHeight 400 */\n/** @controls "+JSON.stringify(controls,null,2)+" */\n";
 entries.push(['components/'+tag+'.tsx',header+"import React,{useEffect,useRef} from 'react';\nimport {withResponsiveProps,useStaticCanvas} from '@revyme/runtime';\n"+(geo?notice+(flat?mapEngine:geographicEngine):basicEngine)+body.replaceAll('DEMO','false')+'\nexport default withResponsiveProps('+tag+');\n']);
 // Static SVG miniatures avoid creating nine render loops and geographic canvases in the catalog.
 const rad=Math.PI/180;
 const shape=flat?countries.flatMap(c=>c.rings).map(r=>r.map(([lon,lat],i)=>(i?'L':'M')+round(50+lon/180*45)+' '+round(30-lat/90*22)).join('')+'Z').join(' '):'';
 const sphereDots=samples.filter((_,i)=>i%4===0).map(([lon,lat])=>{const l=(lon+15)*rad,p=lat*rad,z=Math.cos(p)*Math.cos(l);return z>0?'M'+round(50+25*Math.cos(p)*Math.sin(l))+' '+round(30-25*Math.sin(p))+'h.35':'';}).join('');
 const art=geo?(flat?'<path d="'+shape+'" fill="'+color+'" fillRule="evenodd" stroke="#162d53" strokeWidth=".15"/>':'<circle cx="50" cy="30" r="25" fill="#162d53" stroke="'+accent+'" strokeWidth=".6"/><path d="'+sphereDots+'" stroke="'+color+'" strokeWidth="'+(kind==='dots'?'.65':'1.5')+'" strokeLinecap="round"/>'+(kind==='network'?'<path d="M33 31 Q48 0 56 19 M56 19 Q83 4 72 31" fill="none" stroke="'+accent+'"/>':'')):kind==='cube'?'<path d="M50 7 75 20 75 43 50 55 25 43 25 20Z M25 20 50 33 75 20 M50 33V55" fill="'+color+'" fillOpacity=".3" stroke="'+accent+'"/>':kind==='torus'?'<ellipse cx="50" cy="30" rx="32" ry="17" fill="none" stroke="'+accent+'" strokeWidth="9"/><ellipse cx="50" cy="30" rx="25" ry="10" fill="none" stroke="'+color+'"/>':kind==='fluid'?'<g fill="none" stroke="'+accent+'" strokeWidth=".7">{Array.from({length:9},(_,i)=><ellipse key={i} cx="50" cy="30" rx={8+i*2.5} ry="22" transform={"rotate("+(i*19)+" 50 30)"}/>)}</g>':'<g fill="'+accent+'">{Array.from({length:54},(_,i)=><circle key={i} cx={50+Math.sin(i*2.4)*Math.sqrt(i)*3.2} cy={30+Math.cos(i*2.4)*Math.sqrt(i)*'+(kind==='galaxy'?'1.2':'2.5')+'} r={i%4===0?1.4:.7}/>)}</g>';

 previews.push('export function '+icon+'(){return <svg aria-hidden="true" viewBox="0 0 100 60" width="100%" height="100%"><rect width="100" height="60" rx="6" fill="#080d1d"/>'+art+'</svg>;}');
 if(!sections.has(section))sections.set(section,[]);
 sections.get(section).push({id,name:label,iconKey:icon,gradientColors:[color,accent]});toolbar.push([id,{tag,width:600,height:400}]);
}
changes.set(path.join(root,'src/code/project/default-code-components/Okestre3DElements.ts'),'// Generated 3D templates.\nexport const OKESTRE_3D_ELEMENTS: [string,string][] = '+JSON.stringify(entries)+';\n');
changes.set(path.join(root,'src/shared/insert-items/okestre-3d-previews.tsx'),"import React from 'react';\n"+previews.join('\n'));
edit('src/code/project/project-fs.ts',"import { LEGACY_INPUT_SELECT_COMPONENT }","import { OKESTRE_3D_ELEMENTS } from './default-code-components/Okestre3DElements';\nimport { LEGACY_INPUT_SELECT_COMPONENT }");
edit('src/code/project/project-fs.ts',"const BUILT_IN_COMPONENTS: [string, string][] = [","const BUILT_IN_COMPONENTS: [string, string][] = [\n  ...OKESTRE_3D_ELEMENTS,");
{
 const f=path.join(root,'src/shared/insert-items/element-data.ts');
 const data=fs.readFileSync(f,'utf8').replaceAll('\r\n','\n');
 const base=[...sections].map(([label,items],i)=>({id:'3d-'+i,label,items}));
 const existing=data.match(/  \{ id: 'creative-3d', label: '3D Elements', iconKey: 'creative3D', columns: 2, sections: (\[.*\]) \},/);
 if(existing){
  const extra=JSON.parse(existing[1]).filter(section=>!base.some(b=>b.id===section.id));
  changes.set(f,data.replace(existing[0],()=>existing[0].replace(existing[1],()=>JSON.stringify([...base,...extra]))));
 }else{
  edit('src/shared/insert-items/element-data.ts',"    sections: [{ id: 'noises', label: 'Noises', items: NOISE_ITEMS }],\n  },","    sections: [{ id: 'noises', label: 'Noises', items: NOISE_ITEMS }],\n  },\n  { id: 'creative-3d', label: '3D Elements', iconKey: 'creative3D', columns: 2, sections: "+JSON.stringify(base)+" },");
 }
}
edit('src/shared/insert-items/category-icons.tsx',"  creativeCursors:","  creative3D: () => <svg aria-hidden=\"true\" width=\"18\" height=\"18\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" strokeWidth=\"1.5\"><path d=\"M12 2 22 7.5v9L12 22 2 16.5v-9L12 2Zm0 10L2 7.5m10 4.5 10-4.5M12 12v10\"/></svg>,\n  creativeCursors:");
edit('src/canvas/drag/toolbar-item-config.ts',"  'cs-designCursor':",toolbar.map(([id,c])=>'  '+JSON.stringify(id)+': '+JSON.stringify(c)+',').join('\n')+"\n  'cs-designCursor':");
if(!fs.readFileSync(path.join(root,'src/shared/insert-items/element-icons.tsx'),'utf8').includes('import * as Okestre3DPreviews '))edit('src/shared/insert-items/element-icons.tsx',"import React from 'react';","import React from 'react';\nimport * as Okestre3DPreviews from './okestre-3d-previews';");
edit('src/shared/insert-items/element-icons.tsx',"export const ELEMENT_ICON_MAP: Record<string, React.FC> = {","export const ELEMENT_ICON_MAP: Record<string, React.FC> = {\n  ...Okestre3DPreviews,");
for(const [f,s] of changes)fs.writeFileSync(f,s);
console.log('Okestre: '+entries.length+' 3D Elements; '+countries.length+' countries; '+samples.length+' land samples');
