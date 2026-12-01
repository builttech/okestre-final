import fs from 'node:fs';
import path from 'node:path';
const workspace=fs.realpathSync(path.join(import.meta.dirname,'..')),root=fs.realpathSync(process.argv[2]);
if(!root.startsWith(path.join(workspace,'outputs','builder-source-')))throw Error('Invalid staging directory');
const src=path.join(root,'src/code/project');
fs.copyFileSync(path.join(workspace,'builder/input-border-style.ts'),path.join(src,'input-border-style.ts'));
const specs=[['InputText','INPUT_TEXT_COMPONENT'],['InputEmail','INPUT_EMAIL_COMPONENT'],['InputPassword','INPUT_PASSWORD_COMPONENT'],['InputSelect','INPUT_SELECT_COMPONENT'],['InputMultiselect','INPUT_MULTISELECT_COMPONENT'],['InputDate','INPUT_DATE_COMPONENT'],['InputTime','INPUT_TIME_COMPONENT'],['InputCounter','INPUT_COUNTER_COMPONENT'],['InputOTP','INPUT_OTP_COMPONENT'],['PhoneInput','PHONE_INPUT_COMPONENT'],['Textarea','TEXTAREA_COMPONENT'],['PromptInput','PROMPT_INPUT_COMPONENT'],['InlineEdit','INLINE_EDIT_COMPONENT']];
const imports=[],entries=[];
for(const [tag,name] of specs){
 const f=path.join(src,'default-code-components',tag+'.ts');
 let s=fs.readFileSync(f,'utf8').replace(/\r\n/g,'\n');
 const re=new RegExp('^export const '+name+'\\s*=.*;$','m'),match=s.match(re);
 if(!match)throw Error('Field border template changed: '+tag);
 const old='BEFORE_FIELD_BORDER_'+name;
 s=s.replace(re,()=>match[0].replace('export const '+name,'export const '+old)+'\nexport const '+name+'=refineInputBorders('+old+');');
 fs.writeFileSync(f,"import {refineInputBorders} from '../input-border-style';\n"+s);
 imports.push("import {"+old+"} from './default-code-components/"+tag+"';");
 entries.push(" ['components/"+tag+".tsx', "+old+"],");
}
const f=path.join(src,'project-fs.ts');
let s=fs.readFileSync(f,'utf8').replace(/\r\n/g,'\n');
const anchor='  let skippedModified = 0;';
if(s.split(anchor).length!==2)throw Error('Field border migration sync changed');
s=imports.join('\n')+'\n'+s.replace(anchor,()=>[
 '  const previousFieldBorders: [string,string][] = [',...entries,'  ];',
 '  for(const [file,previous] of previousFieldBorders){',
 '    const next=BUILT_IN_COMPONENTS.find(([path])=>path===file)?.[1];',
 '    if(next&&next!==previous&&fs.readFile(file)===previous)fs.writeFile(file,next);',
 '  }',anchor].join('\n'));
fs.writeFileSync(f,s);
console.log('Uniform field borders: '+entries.length+' native templates.');
