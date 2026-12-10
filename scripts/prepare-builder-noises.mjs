import fs from 'node:fs';
import path from 'node:path';
const workspace=fs.realpathSync(path.join(import.meta.dirname,'..'));
const root=fs.realpathSync(process.argv[2]);
if(!root.startsWith(path.join(workspace,'outputs','builder-source-')))throw Error('Invalid staging directory');
const defs=[
 ['Simplex','Simplex Noise','simplex','#151b35','#a5b4fc'],
 ['Worley','Worley Noise','worley','#0f172a','#67e8f9'],
 ['Fractal','Fractal Noise','fractal','#171717','#d4d4d4'],
 ['Turbulence','Turbulence Noise','turbulence','#1e1b4b','#c4b5fd'],
 ['Blue','Blue Noise','blue','#111827','#e0e7ff'],
 ['Paper','Paper Grain','paper','#98836a','#f8edda'],
 ['Canvas','Canvas Texture','canvas','#635344','#e4d4b5'],
 ['Dust','Dust & Scratches','dust','#00000000','#f8fafc'],
 ['Sand','Sand Noise','sand','#917450','#f8dcaa'],
 ['Concrete','Concrete Noise','concrete','#44403c','#d6d3d1'],
 ['Dithering','Dithering','dither','#111827','#e2e8f0'],
 ['Pixel','Pixel Noise','pixel','#111827','#c4b5fd'],
 ['Glitch','Digital Glitch','glitch','#0b122b','#f472b6'],
 ['Vhs','VHS Noise','vhs','#111827','#a7f3d0'],
 ['Rgb','RGB Noise','rgb','#000000','#ffffff'],
 ['Liquid','Liquid Noise','liquid','#172554','#67e8f9'],
 ['Smoke','Smoke Noise','smoke','#08090d','#e2e8f0'],
 ['Cloud','Cloud Noise','cloud','#1e3a8a','#f8fafc'],
 ['Gradient','Gradient Noise','gradient','#312e81','#f9a8d4'],
 ['Voronoi','Voronoi Noise','voronoi','#111827','#5eead4'],
];
const [engine,component]=fs.readFileSync(path.join(workspace,'builder/noise-renderer.tsx.txt'),'utf8').split('// COMPONENT_TEMPLATE');
const num=(label,d,min,max,step=1)=>({type:'number',label,default:d,min,max,step});
const col=(label,d)=>({type:'color',label,default:d});
const toggle=(label,d)=>({type:'toggle',label,default:d});
const sel=(label,d,values)=>({type:'select',label,default:d,options:values.map(v=>({label:v,value:v}))});
const defaults={octaves:4,lacunarity:2,persistence:.5,pixelSize:3,distortion:1};
const entries=[],cards=[],toolbar=[],previews=[],changes=new Map();
function edit(rel,a,b){const file=path.join(root,rel),s=changes.get(file)??fs.readFileSync(file,'utf8').replaceAll('\r\n','\n');if(s.includes(b)&&process.argv.includes('--refresh'))return;if(s.split(a).length!==2)throw Error('Noise contract changed: '+rel+' '+a);changes.set(file,s.replace(a,()=>b));}
for(const [name,label,kind,color,secondaryColor] of defs){
 const tag='Okestre'+name+'Noise',id='cs-okestre'+tag,icon='noise'+tag;
 const animated=['glitch','vhs','rgb','liquid','smoke','cloud'].includes(kind);
 const controls={color:col('Color',color),secondaryColor:col('Secondary color',secondaryColor),opacity:num('Opacity',.85,0,1,.01),intensity:num('Contrast',.4,0,1,.05),density:num('Density',kind==='blue'?.65:kind==='dust'?.6:1,0,1,.05),scale:num('Noise scale',1,.2,8,.1),seed:num('Seed',42,0,100000),blendMode:sel('Blend mode','normal',['normal','multiply','screen','overlay','soft-light','hard-light','difference','color-dodge','color-burn']),animated:toggle('Animated',animated),speed:num('Speed',1,.1,5,.1),direction:num('Direction',0,0,360),trigger:sel('Trigger','load',['load','hover','pointer','scroll']),rotation:num('Rotate',0,-180,180),scaleX:num('Scale X',1,.2,5,.1),scaleY:num('Scale Y',1,.2,5,.1),offsetX:num('Offset X',0,-500,500),offsetY:num('Offset Y',0,-500,500),quality:sel('Quality','auto',['auto','low','medium','high'])};
 if(['fractal','turbulence','paper','concrete','liquid','smoke','cloud'].includes(kind))Object.assign(controls,{octaves:num('Octaves',4,1,6),lacunarity:num('Lacunarity',2,1.2,3,.1),persistence:num('Persistence',.5,.1,.9,.05)});
 if(['dither','pixel','glitch'].includes(kind))controls.pixelSize=num('Pixel size',3,1,24);
 if(['glitch','liquid','smoke','gradient'].includes(kind))controls.distortion=num('Distortion',1,0,4,.1);
 // Static lattice textures need no animation settings; their color fields are seeded.
 if(['blue','canvas','sand','paper','concrete'].includes(kind)){delete controls.animated;delete controls.speed;delete controls.direction;delete controls.trigger;}
 if(['dust','pixel','glitch','vhs','rgb'].includes(kind))delete controls.direction;
 if(['blue','dust','rgb'].includes(kind))delete controls.intensity;
 const d={...defaults,animated:false,speed:1,direction:0,trigger:'load',intensity:.4,...Object.fromEntries(Object.entries(controls).map(([k,v])=>[k,v.default]))};
 const keys=Object.keys(d);
 const body=component.replaceAll('COMPONENT',tag).replace('DEFAULTS',keys.map(k=>k+'='+JSON.stringify(d[k])).join(',')).replace('CONFIG',keys.join(',')).replace('DEPS',keys.join(',')).replaceAll('KIND',kind);
 const header="'use client';\n/** @label "+JSON.stringify(label)+" */\n/** @comment "+JSON.stringify('Seeded procedural texture. Resize and stack as a non-destructive visual layer.')+" */\n/** @defaultWidth 600 */\n/** @defaultHeight 400 */\n/** @controls "+JSON.stringify(controls,null,2)+" */\n";
 entries.push(['components/'+tag+'.tsx',header+"import React,{useEffect,useRef} from 'react';\nimport {withResponsiveProps,useStaticCanvas} from '@revyme/runtime';\n"+engine+body.replaceAll('DEMO','false')+'\nexport default withResponsiveProps('+tag+');\n']);
 previews.push(body.replaceAll('DEMO','true')+'\nexport function '+icon+'(){return <'+tag+' style={{width:"100%",height:"100%"}} opacity={1}/>;}');
 cards.push({id,name:label,iconKey:icon,gradientColors:['#A78BFA','#7C3AED']});toolbar.push([id,{tag,width:600,height:400}]);
}
changes.set(path.join(root,'src/code/project/default-code-components/OkestreNoises.ts'),'// Generated noise templates.\nexport const OKESTRE_NOISES: [string,string][] = '+JSON.stringify(entries,null,2)+';\n');
changes.set(path.join(root,'src/shared/insert-items/okestre-noise-previews.tsx'),"import React,{useEffect,useRef} from 'react';\nconst useStaticCanvas=()=>false;\n"+engine+previews.join('\n'));
edit('src/code/project/project-fs.ts',"import { LEGACY_INPUT_SELECT_COMPONENT }","import { OKESTRE_NOISES } from './default-code-components/OkestreNoises';\nimport { LEGACY_INPUT_SELECT_COMPONENT }");
edit('src/code/project/project-fs.ts',"const BUILT_IN_COMPONENTS: [string, string][] = [","const BUILT_IN_COMPONENTS: [string, string][] = [\n  ...OKESTRE_NOISES,");
edit('src/shared/insert-items/element-data.ts',"const NOISE_ITEMS: InsertItem[] = [","const NOISE_ITEMS: InsertItem[] = [\n"+cards.map(c=>'  '+JSON.stringify(c)+',').join('\n'));
edit('src/shared/insert-items/element-data.ts',"      { id: 'noises', label: 'Noises', items: NOISE_ITEMS },\n",'');
edit('src/shared/insert-items/element-data.ts',"    sections: [{ id: 'cursors', label: 'Cursors', items: CURSORS_ITEMS }],\n  },","    sections: [{ id: 'cursors', label: 'Cursors', items: CURSORS_ITEMS }],\n  },\n  {\n    id: 'creative-noises',\n    label: 'Noises',\n    iconKey: 'creativeNoises',\n    columns: 2,\n    sections: [{ id: 'noises', label: 'Noises', items: NOISE_ITEMS }],\n  },");
edit('src/shared/insert-items/category-icons.tsx',"  creativeCursors:","  creativeNoises: () => <svg aria-hidden=\"true\" width=\"18\" height=\"18\" viewBox=\"0 0 24 24\" fill=\"currentColor\" style={{flexShrink:0}}>{[4,9,14,19].flatMap((x,i)=>[4,9,14,19].map((y,j)=><circle key={x+':'+y} cx={x} cy={y} r={(i+j)%3===0?1.4:.8}/>))}</svg>,\n  creativeCursors:");
edit('src/canvas/drag/toolbar-item-config.ts',"  'cs-designCursor':",toolbar.map(([id,c])=>'  '+JSON.stringify(id)+': '+JSON.stringify(c)+',').join('\n')+"\n  'cs-designCursor':");
edit('src/shared/insert-items/element-icons.tsx',"import React from 'react';","import React from 'react';\nimport * as OkestreNoisePreviews from './okestre-noise-previews';");
edit('src/shared/insert-items/element-icons.tsx',"export const ELEMENT_ICON_MAP: Record<string, React.FC> = {","export const ELEMENT_ICON_MAP: Record<string, React.FC> = {\n  ...OkestreNoisePreviews,");
for(const [file,s] of changes)fs.writeFileSync(file,s);
console.log('Okestre: 20 new noises, 26 in Creative below Cursors');
