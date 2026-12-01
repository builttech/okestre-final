import fs from 'node:fs';
import path from 'node:path';
const workspace=fs.realpathSync(path.join(import.meta.dirname,'..')),root=fs.realpathSync(process.argv[2]);
if(!root.startsWith(path.join(workspace,'outputs','builder-source-')))throw Error('Invalid staging directory');
const src=path.join(root,'src');
function edit(file,fn){const f=path.join(src,file),old=fs.readFileSync(f,'utf8').replace(/\r\n/g,'\n'),next=fn(old);if(next===old)throw Error('Design Chip contract changed: '+file);fs.writeFileSync(f,next);}
fs.copyFileSync(path.join(workspace,'builder/design-chip.ts'),path.join(src,'code/project/design-chip.ts'));
edit('code/project/project-fs.ts',s=>{
 const anchor="  ['components/Chip.tsx', CHIP_COMPONENT],";
 if(s.split(anchor).length!==2)throw Error('Chip registry changed');
 return "import { DESIGN_CHIP_COMPONENT } from './design-chip';\n"+s.replace(anchor,"  ['components/DesignChip.tsx', DESIGN_CHIP_COMPONENT],\n"+anchor);
});
edit('canvas/drag/toolbar-item-config.ts',s=>{
 const a=/'cs-chip':\s*\{\s*tag:\s*'Chip'/;
 if(!a.test(s))throw Error('Chip insert route changed');
 return s.replace(a,"'cs-chip': { tag: 'DesignChip'");
});
console.log('Design Chip: editable design master registered.');
