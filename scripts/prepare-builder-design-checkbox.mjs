import fs from 'node:fs';
import path from 'node:path';
const workspace=fs.realpathSync(path.join(import.meta.dirname,'..')),root=fs.realpathSync(process.argv[2]);
if(!root.startsWith(path.join(workspace,'outputs','builder-source-')))throw Error('Invalid staging directory');
const src=path.join(root,'src');
function edit(file,fn){const f=path.join(src,file),old=fs.readFileSync(f,'utf8').replace(/\r\n/g,'\n'),next=fn(old);if(next===old)throw Error('Design Checkbox contract changed: '+file);fs.writeFileSync(f,next);}
fs.copyFileSync(path.join(workspace,'builder/design-checkbox.ts'),path.join(src,'code/project/design-checkbox.ts'));
edit('code/project/project-fs.ts',s=>{
 const anchor="  ['components/Checkbox.tsx', CHECKBOX_COMPONENT],";
 if(s.split(anchor).length!==2)throw Error('Checkbox registry changed');
 return "import { DESIGN_CHECKBOX_COMPONENT } from './design-checkbox';\n"+s.replace(anchor,"  ['components/DesignCheckbox.tsx', DESIGN_CHECKBOX_COMPONENT],\n"+anchor);
});
edit('canvas/drag/toolbar-item-config.ts',s=>{
 const a="id: 'checkbox', elementType: 'Checkbox',",b=/'cs-checkbox':\s*\{\s*tag:\s*'Checkbox'/;
 if(s.split(a).length!==2||!b.test(s))throw Error('Checkbox insert routes changed');
 return s.replace(a,"id: 'checkbox', elementType: 'DesignCheckbox',").replace(b,"'cs-checkbox': { tag: 'DesignCheckbox'");
});
console.log('Design Checkbox: editable design master registered.');
