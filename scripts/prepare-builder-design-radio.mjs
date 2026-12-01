import fs from 'node:fs';
import path from 'node:path';
const workspace=fs.realpathSync(path.join(import.meta.dirname,'..')),root=fs.realpathSync(process.argv[2]);
if(!root.startsWith(path.join(workspace,'outputs','builder-source-')))throw Error('Invalid staging directory');
const src=path.join(root,'src');
function edit(file,fn){const f=path.join(src,file),old=fs.readFileSync(f,'utf8').replace(/\r\n/g,'\n'),next=fn(old);if(next===old)throw Error('Design Radio contract changed: '+file);fs.writeFileSync(f,next);}
fs.copyFileSync(path.join(workspace,'builder/design-radio.ts'),path.join(src,'code/project/design-radio.ts'));
edit('code/project/project-fs.ts',s=>{
 const anchor="  ['components/Radio.tsx', RADIO_COMPONENT],";
 if(s.split(anchor).length!==2)throw Error('Radio registry changed');
 return "import { DESIGN_RADIO_COMPONENT } from './design-radio';\n"+s.replace(anchor,"  ['components/DesignRadio.tsx', DESIGN_RADIO_COMPONENT],\n"+anchor);
});
edit('canvas/drag/toolbar-item-config.ts',s=>{
 const a="id: 'radio', elementType: 'Radio',",b=/'cs-radio':\s*\{\s*tag:\s*'Radio'/;
 if(s.split(a).length!==2||!b.test(s))throw Error('Radio insert routes changed');
 return s.replace(a,"id: 'radio', elementType: 'DesignRadio',").replace(b,"'cs-radio': { tag: 'DesignRadio'").replace("  // Both legacy `radio` and new `cs-radio` insert the same built-in\n  // React code component; existing raw HTML radio nodes remain unchanged.","  // New radio insertions use an editable design master; legacy nodes remain unchanged.");
});
console.log('Design Radio: editable design master registered.');
