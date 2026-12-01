import fs from 'node:fs';
import path from 'node:path';
const root=process.argv[2];
function patch(file,edit){
 const full=path.join(root,'src',file),before=fs.readFileSync(full,'utf8').replace(/\r\n/g,'\n');
 const after=edit(before);if(after===before)throw Error('Spinner Text contract changed: '+file);
 fs.writeFileSync(full,after);
}
function insert(s,anchor,extra){if(s.split(anchor).length!==2)throw Error('Expected unique anchor: '+anchor);return s.replace(anchor,()=>anchor+'\n'+extra);}
patch('code/project/default-code-components/index.ts',s=>s+"\nexport { SPINNER_TEXT_COMPONENT } from './SpinnerText';\n");
patch('code/project/project-fs.ts',s=>{
 s="import { SPINNER_TEXT_COMPONENT } from './default-code-components/SpinnerText';\n"+s;
 return insert(s,"  ['components/Avatar.tsx', AVATAR_COMPONENT],","  ['components/SpinnerText.tsx', SPINNER_TEXT_COMPONENT],");
});
patch('shared/insert-items/element-data.ts',s=>insert(s,"  { id: 'cs-avatar', name: 'Avatar', iconKey: 'avatarCode' },","  { id: 'cs-spinnerText', name: 'Spinner Text', iconKey: 'spinnerTextCode' },"));
patch('canvas/drag/toolbar-item-config.ts',s=>insert(s,"  'cs-avatar':           { tag: 'Avatar',           width: 72, height: 72 },","  'cs-spinnerText': { tag: 'SpinnerText', width: 300, height: 40 },"));
patch('shared/insert-items/element-icons.tsx',s=>{
 const anchor='function AvatarCodeIcon() {';
 if(s.split(anchor).length!==2)throw Error('Icon anchor changed');
 s=s.replace(anchor,`function SpinnerTextIcon() {
 return <svg className="w-11 h-6 text-blue-400" viewBox="0 0 36 18" fill="none" aria-hidden="true">
  <circle cx="8" cy="9" r="5" stroke="currentColor" strokeOpacity=".25" strokeWidth="1.6"/>
  <path d="M8 4a5 5 0 0 1 5 5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/>
  <path d="M18 7h14M18 11h10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
 </svg>;
}
`+anchor);
 return insert(s,'  avatarCode: AvatarCodeIcon,','  spinnerTextCode: SpinnerTextIcon,');
});
