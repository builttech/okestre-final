import fs from 'node:fs';
import path from 'node:path';
import './prepare-builder-choicebox-canvas.mjs';
const workspace=fs.realpathSync(path.join(import.meta.dirname,'..')),root=fs.realpathSync(process.argv[2]);
if(!root.startsWith(path.join(workspace,'outputs','builder-source-')))throw Error('Invalid staging directory');
const src=path.join(root,'src');
function edit(file,fn){const f=path.join(src,file),old=fs.readFileSync(f,'utf8').replace(/\r\n/g,'\n'),next=fn(old);if(next===old)throw Error('Design Choicebox contract changed: '+file);fs.writeFileSync(f,next);}
fs.copyFileSync(path.join(workspace,'builder/design-choicebox.ts'),path.join(src,'code/project/design-choicebox.ts'));
fs.copyFileSync(path.join(workspace,'builder/design-choicebox-previous.ts'),path.join(src,'code/project/design-choicebox-previous.ts'));
edit('code/project/project-fs.ts',s=>{
 const anchor="  ['components/Choicebox.tsx', CHOICEBOX_COMPONENT],";
 if(s.split(anchor).length!==2)throw Error('Choicebox registry changed');
 const dependency="  if(tag === 'PhoneInput') installBuiltInCodeComponent(fs,'InputSelect');";
 if(s.split(dependency).length!==2)throw Error('Dependency contract changed');
 const sync="export function syncBuiltInCodeComponents(fs: InMemoryProjectFS): void {";
 if(s.split(sync).length!==2)throw Error('Choicebox sync changed');
 s=s.replace(sync,sync+"\n  for(const [path,previous] of PREVIOUS_CHOICEBOX_INDICATOR_MASTERS){if(fs.readFile(path)===previous){const next=BUILT_IN_COMPONENTS.find(([p])=>p===path)?.[1];if(next)fs.writeFile(path,next);}}\n  if(fs.readFile('components/DesignChoiceOption.tsx')?.includes('indicatorOnly={true}')){installBuiltInCodeComponent(fs,'DesignRadio');installBuiltInCodeComponent(fs,'DesignCheckbox');}");
 return "import { PREVIOUS_CHOICEBOX_INDICATOR_MASTERS } from './design-choicebox-previous';\nimport { DESIGN_CHOICEBOX_MASTERS } from './design-choicebox';\n"+s.replace(anchor,"  ...DESIGN_CHOICEBOX_MASTERS,\n"+anchor).replace(dependency,dependency+"\n  if (['DesignChoicebox','DesignChoiceboxInline','DesignChoiceboxDescription'].includes(tag)) installBuiltInCodeComponent(fs,'DesignChoiceOption');\n  if(tag==='DesignChoiceOption'){installBuiltInCodeComponent(fs,'DesignRadio');installBuiltInCodeComponent(fs,'DesignCheckbox');}");
});
edit('canvas/drag/toolbar-item-config.ts',s=>{
 for(const tag of ['Choicebox','ChoiceboxInline','ChoiceboxDescription']){
  const a=new RegExp("tag:\\s*'"+tag+"'","g");
  if([...s.matchAll(a)].length!==1)throw Error('Choicebox insert route changed: '+tag);
  s=s.replace(a,"tag: 'Design"+tag+"'");
 }
 return s;
});
console.log('Design Choicebox: three editable groups and one reusable option master registered.');
