import fs from 'node:fs';
import path from 'node:path';
const root=process.argv[2];
const variants=[['Choicebox','CHOICEBOX','choicebox','Choicebox',100],['ChoiceboxInline','CHOICEBOX_INLINE','choiceboxInline','Choicebox Inline',100],['ChoiceboxDescription','CHOICEBOX_DESCRIPTION','choiceboxDescription','Choicebox Description',220]];
function patch(file,edit){
 const full=path.join(root,'src',file),before=fs.readFileSync(full,'utf8').replace(/\r\n/g,'\n');
 const after=edit(before);
 if(before===after)throw Error('Choicebox contract changed: '+file);
 fs.writeFileSync(full,after);
}
function insert(s,needle,extra){if(s.split(needle).length!==2)throw Error('Expected unique anchor '+needle);return s.replace(needle,()=>needle+'\n'+extra);}
patch('code/project/project-fs.ts',s=>{
 s="import { PREVIOUS_RADIO_COMPONENT } from './default-code-components/Radio';\nimport { CHOICEBOX_COMPONENT, CHOICEBOX_INLINE_COMPONENT, CHOICEBOX_DESCRIPTION_COMPONENT } from './default-code-components/Choicebox';\n"+s;
 s=insert(s,"  ['components/Radio.tsx', RADIO_COMPONENT],",variants.map(([tag,key])=>"  ['components/"+tag+".tsx', "+key+"_COMPONENT],").join('\n'));
 s=insert(s,'export function syncBuiltInCodeComponents(fs: InMemoryProjectFS): void {',"  if (fs.readFile('components/Radio.tsx') === PREVIOUS_RADIO_COMPONENT) fs.writeFile('components/Radio.tsx', RADIO_COMPONENT);");
 s=insert(s,"  if(tag === 'PhoneInput') installBuiltInCodeComponent(fs,'InputSelect');", "  if (['Choicebox','ChoiceboxInline','ChoiceboxDescription'].includes(tag)) { installBuiltInCodeComponent(fs,'Radio'); installBuiltInCodeComponent(fs,'Checkbox'); }");
 return s;
});
patch('code/project/default-code-components/index.ts',s=>s+"\nexport { CHOICEBOX_COMPONENT, CHOICEBOX_INLINE_COMPONENT, CHOICEBOX_DESCRIPTION_COMPONENT } from './Choicebox';\n");
patch('shared/insert-items/element-data.ts',s=>insert(s,"  { id: 'cs-radio', name: 'Radio', iconKey: 'radio' },",variants.map(([tag,key,id,label])=>"  { id: 'cs-"+id+"', name: '"+label+"', iconKey: '"+id+"' },").join('\n')));
patch('canvas/drag/toolbar-item-config.ts',s=>insert(s,"  'cs-radio':           { tag: 'Radio',           width: 230, height: 48 },",variants.map(([tag,key,id,label,h])=>"  'cs-"+id+"': { tag: '"+tag+"', width: 320, height: "+h+" },").join('\n')));
patch('shared/insert-items/element-icons.tsx',s=>{
 const pos=s.indexOf('function RadioIcon()');
 if(pos<0)throw Error('Radio icon anchor missing');
 const icon=`function ChoiceboxIcon({kind='simple'}:{kind?:'simple'|'inline'|'description'}={}) {
 return <svg className="w-8 h-8 text-blue-400" viewBox="0 0 32 32" fill="none">
  <rect x="2.5" y="3.5" width="27" height="11" rx="2.5" stroke="currentColor" fill="currentColor" fillOpacity=".12"/>
  <rect x="2.5" y="18" width="27" height="10.5" rx="2.5" stroke="currentColor" strokeOpacity=".5"/>
  <path d="M6 8.5h8M6 23h8" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"/>
  {kind==='inline'&&<path d="M16 8.5h4M16 23h4" stroke="currentColor" strokeOpacity=".55" strokeLinecap="round"/>}
  {kind==='description'&&<path d="M6 11.5h13M6 26h13" stroke="currentColor" strokeOpacity=".55" strokeLinecap="round"/>}
  <circle cx="25" cy="9" r="2.3" stroke="currentColor" strokeWidth="1.7"/>
  <circle cx="25" cy="23.3" r="2.3" stroke="currentColor" strokeOpacity=".5"/>
 </svg>;
}
function ChoiceboxInlineIcon(){return <ChoiceboxIcon kind="inline"/>;}
function ChoiceboxDescriptionIcon(){return <ChoiceboxIcon kind="description"/>;}
`;
 return insert(s.slice(0,pos)+icon+s.slice(pos),'  radio: RadioIcon,','  choicebox: ChoiceboxIcon,\n  choiceboxInline: ChoiceboxInlineIcon,\n  choiceboxDescription: ChoiceboxDescriptionIcon,');
});
