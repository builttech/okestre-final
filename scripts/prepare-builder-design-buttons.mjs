import fs from 'node:fs';
import path from 'node:path';
const workspace=fs.realpathSync(path.join(import.meta.dirname,'..')),root=fs.realpathSync(process.argv[2]);
if(!root.startsWith(path.join(workspace,'outputs','builder-source-')))throw Error('Invalid staging directory');
const src=path.join(root,'src');
function edit(file,fn){const f=path.join(src,file),old=fs.readFileSync(f,'utf8').replace(/\r\n/g,'\n'),next=fn(old);if(next===old)throw Error('Design button contract changed: '+file);fs.writeFileSync(f,next);}
fs.copyFileSync(path.join(workspace,'builder/design-buttons.ts'),path.join(src,'code/project/design-buttons.ts'));
edit('code/project/project-fs.ts',s=>{
 const anchor="  ['components/ButtonElement.tsx', BUTTON_ELEMENT_COMPONENT],";
 if(s.split(anchor).length!==2)throw Error('Built-in registry contract changed');
 return "import { DESIGN_BUTTON_MASTERS } from './design-buttons';\n"+s.replace(anchor,"  ...DESIGN_BUTTON_MASTERS,\n"+anchor);
});
edit('canvas/drag/toolbar-item-config.ts',s=>{
 for(const [legacy,tag] of Object.entries({ButtonElement:'DesignButtonSolid',ButtonOutline:'DesignButtonOutline',ButtonGhost:'DesignButtonGhost',ButtonSoft:'DesignButtonSoft'})){
  const a=new RegExp("elementType:\\s*'"+legacy+"'",'g');if(!a.test(s))throw Error('Missing insert route '+legacy);
  s=s.replace(a,"elementType: '"+tag+"'");
 }
 return s.replace("    // Reuse existing Basic > Button tile; new inserts use a controllable\n    // code component. Existing native <button> nodes stay untouched.","    // Insert editable native Design Component masters; legacy instances stay untouched.").replace("id: 'button', elementType: 'DesignButtonSolid',","id: 'button', elementType: 'DesignButtonSolid', name: 'Button Solid',");
});
console.log('Design Buttons: 4 native design masters registered.');
