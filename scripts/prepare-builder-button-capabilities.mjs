import fs from 'node:fs';
import path from 'node:path';
const workspace=fs.realpathSync(path.join(import.meta.dirname,'..')),root=fs.realpathSync(process.argv[2]);
if(!root.startsWith(path.join(workspace,'outputs','builder-source-')))throw Error('Invalid staging directory');
const src=path.join(root,'src');
function edit(file,fn){const f=path.join(src,file),old=fs.readFileSync(f,'utf8').replace(/\r\n/g,'\n'),next=fn(old);if(next===old)throw Error('Button capabilities contract changed: '+file);fs.writeFileSync(f,next);}
function replace(s,a,b){if(s.split(a).length!==2)throw Error('Button capabilities anchor changed: '+a.slice(0,120));return s.replace(a,()=>b);}
const specs=[['ButtonElement','BUTTON_ELEMENT_COMPONENT'],['ButtonOutline','BUTTON_OUTLINE_COMPONENT'],['ButtonGhost','BUTTON_GHOST_COMPONENT'],['ButtonSoft','BUTTON_SOFT_COMPONENT']];
const variants=[
 ['default','Default','inherit',false,false],
 ['loading','Loading','inherit',true,false],
 ['disabled','Disabled','inherit',false,true],
 ...['neutral','brand','info','success','warning','danger'].map(tone=>[tone,tone[0].toUpperCase()+tone.slice(1),tone,false,false]),
 ['error','Error','danger',false,false],
].map(([id,label,logicTone,loading,disabled])=>({id,label,props:{logicTone,loading,disabled}}));
const previousMetadata='/** @codeCapabilities '+JSON.stringify({version:1,variants})+' */\n';
const visualVariants=variants.filter(v=>!['loading','disabled'].includes(v.id)).map(v=>({id:'tone-'+v.id,label:v.label,props:{logicTone:v.props.logicTone}}));
const metadata='/** @codeCapabilities '+JSON.stringify({version:1,variants:visualVariants,states:[{prop:'loading',label:'Loading'},{prop:'disabled',label:'Disabled'}],legacyVariants:variants})+' */\n';
edit('code/project/default-code-components/ButtonElement.ts',s=>{
 s+='\nfunction withButtonCapabilities(source:string,metadata:string):string{\n'+
 '  const parameter="  variant = \'brand\',", palette="  const main = PALETTES[variant as keyof typeof PALETTES] || PALETTES.brand;";\n'+
 '  if(source.split(parameter).length!==2||source.split(palette).length!==2)throw Error("Button variant source changed");\n'+
 '  return metadata+source.replace(parameter,parameter+"\\n  logicTone = \'inherit\',").replace(palette,"  variant = logicTone === \'inherit\' ? variant : logicTone;\\n"+palette);\n}\n';
 for(const [tag,c] of specs){
  const a='export const '+c+'=refineNativeFocus(BEFORE_FOCUS_'+c+", '"+tag+"');";
  s=replace(s,a,'export const BEFORE_CAPABILITIES_'+c+'=refineNativeFocus(BEFORE_FOCUS_'+c+", '"+tag+"');\nexport const "+c+'=withButtonCapabilities(BEFORE_CAPABILITIES_'+c+', '+JSON.stringify(metadata)+');\nexport const BEFORE_STATES_'+c+'=withButtonCapabilities(BEFORE_CAPABILITIES_'+c+', '+JSON.stringify(previousMetadata)+');');
 }
 return s;
});
edit('code/project/project-fs.ts',s=>{
 const a='export function syncBuiltInCodeComponents(fs: InMemoryProjectFS): void {';
 const migrations=specs.map(([tag,c])=>"  if([BEFORE_CAPABILITIES_"+c+",BEFORE_STATES_"+c+"].includes(fs.readFile('components/"+tag+".tsx')??''))fs.writeFile('components/"+tag+".tsx',"+c+");").join('\n');
 return "import {"+specs.flatMap(([,c])=>['BEFORE_CAPABILITIES_'+c,'BEFORE_STATES_'+c]).join(',')+"} from './default-code-components/ButtonElement';\n"+replace(s,a,a+'\n'+migrations);
});
console.log('Code Components: all four button appearances use the universal variant contract.');
