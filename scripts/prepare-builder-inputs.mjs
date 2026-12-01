import fs from 'node:fs';
import path from 'node:path';
const root=process.argv[2],dir=path.join(root,'src/code/project/default-code-components');
const specs=[['InputText','INPUT_TEXT_COMPONENT'],['InputEmail','INPUT_EMAIL_COMPONENT'],['InputPassword','INPUT_PASSWORD_COMPONENT'],['InputSelect','INPUT_SELECT_COMPONENT'],['InputMultiselect','INPUT_MULTISELECT_COMPONENT'],['InputDate','INPUT_DATE_COMPONENT'],['InputTime','INPUT_TIME_COMPONENT'],['InputCounter','INPUT_COUNTER_COMPONENT'],['InputOTP','INPUT_OTP_COMPONENT'],['PhoneInput','PHONE_INPUT_COMPONENT'],['Textarea','TEXTAREA_COMPONENT'],['PromptInput','PROMPT_INPUT_COMPONENT'],['InlineEdit','INLINE_EDIT_COMPONENT']];
fs.copyFileSync(new URL('../builder/input-presets.ts',import.meta.url),path.join(root,'src/code/project/input-presets.ts'));
fs.copyFileSync(new URL('../builder/input-presets.test.tsx',import.meta.url),path.join(root,'src/code/project/input-presets.test.tsx'));
const imports=[],entries=[];
for(const [tag,constant] of specs){
 const filename=path.join(dir,tag+'.ts'),old=fs.readFileSync(filename,'utf8');
 if(!old.includes('export const '+constant))throw Error('Input contract changed: '+tag);
 fs.writeFileSync(path.join(dir,tag+'.input-previous.ts'),old);
 fs.writeFileSync(filename,`export * from './${tag}.input-previous';
import {${constant} as BEFORE_INPUT_${constant}} from './${tag}.input-previous';
import {refineNativeInput} from '../input-presets';
export {BEFORE_INPUT_${constant}};
export const ${constant}=refineNativeInput(BEFORE_INPUT_${constant});
`);
 const hasFocus=old.includes('BEFORE_FOCUS_'+constant);
 imports.push(`import { ${constant} as INPUT_${constant}, BEFORE_INPUT_${constant}${hasFocus?', BEFORE_FOCUS_'+constant+' as INPUT_OLD_'+constant:''} } from './default-code-components/${tag}';`);
 entries.push(`['components/${tag}.tsx', INPUT_${constant}, [BEFORE_INPUT_${constant}${hasFocus?', INPUT_OLD_'+constant:''}]],`);
}
const filename=path.join(root,'src/code/project/project-fs.ts');
let source=fs.readFileSync(filename,'utf8');
const marker='export function syncBuiltInCodeComponents(fs: InMemoryProjectFS): void {';
if(source.split(marker).length!==2)throw Error('Input migration contract changed');
source=imports.join('\n')+'\n'+source.replace(marker,marker+`
  for(const [file,current,previous] of [${entries.join('\n')}] as [string,string,string[]][]) {
    if(previous.includes(fs.readFile(file) ?? ''))fs.writeFile(file,current);
  }
`);
fs.writeFileSync(filename,source);
console.log('Native input preset refinement: '+specs.length+' components.');
