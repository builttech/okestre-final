// Adapt only native templates, without altering user-authored components or editor focus.
import fs from 'node:fs';
import path from 'node:path';
const root=process.argv[2];
const dir=path.join(root,'src/code/project/default-code-components');
const specs=[
 ['ButtonElement',[['ButtonElement','BUTTON_ELEMENT_COMPONENT'],['ButtonOutline','BUTTON_OUTLINE_COMPONENT'],['ButtonGhost','BUTTON_GHOST_COMPONENT'],['ButtonSoft','BUTTON_SOFT_COMPONENT']]],
 ['Checkbox',[['Checkbox','CHECKBOX_COMPONENT']]],
 ['Radio',[['Radio','RADIO_COMPONENT']]],
 ['Choicebox',[['Choicebox','CHOICEBOX_COMPONENT'],['ChoiceboxInline','CHOICEBOX_INLINE_COMPONENT'],['ChoiceboxDescription','CHOICEBOX_DESCRIPTION_COMPONENT']]],
 ['ButtonIcon',[['ButtonIcon','BUTTON_ICON_COMPONENT']]],
 ['Switch',[['Switch','SWITCH_COMPONENT']]],
 ['InputText',[['InputText','INPUT_TEXT_COMPONENT']]],
 ['InputEmail',[['InputEmail','INPUT_EMAIL_COMPONENT']]],
 ['InputPassword',[['InputPassword','INPUT_PASSWORD_COMPONENT']]],
 ['InputSelect',[['InputSelect','INPUT_SELECT_COMPONENT']]],
 ['InputMultiselect',[['InputMultiselect','INPUT_MULTISELECT_COMPONENT']]],
 ['InputDate',[['InputDate','INPUT_DATE_COMPONENT']]],
 ['InputTime',[['InputTime','INPUT_TIME_COMPONENT']]],
 ['InputCounter',[['InputCounter','INPUT_COUNTER_COMPONENT']]],
 ['InputOTP',[['InputOTP','INPUT_OTP_COMPONENT']]],
 ['PhoneInput',[['PhoneInput','PHONE_INPUT_COMPONENT']]],
 ['Textarea',[['Textarea','TEXTAREA_COMPONENT']]],
];
const imports=[],entries=[];
for(const [file,components] of specs){
 const filename=path.join(dir,file+'.ts');
 const old=fs.readFileSync(filename,'utf8');
 for(const [,constant] of components)if(!old.includes('export const '+constant))throw Error('Focus template missing: '+constant);
 const previous=file+'.focus-previous';
 fs.writeFileSync(path.join(dir,previous+'.ts'),old);
 fs.writeFileSync(filename,
  "export * from './"+previous+"';\n"+
  "import { refineNativeFocus } from '../focus-style';\n"+
  "import { "+components.map(([,constant])=>constant+' as BEFORE_FOCUS_'+constant).join(', ')+" } from './"+previous+"';\n"+
  components.map(([tag,constant])=>"export { BEFORE_FOCUS_"+constant+" };\nexport const "+constant+"=refineNativeFocus(BEFORE_FOCUS_"+constant+", '"+tag+"');").join('\n')+'\n');
 imports.push("import { "+components.map(([,c])=>'BEFORE_FOCUS_'+c+', '+c+' as FOCUS_'+c).join(', ')+" } from './default-code-components/"+file+"';");
 for(const [tag,c] of components)entries.push("  ['components/"+tag+".tsx', BEFORE_FOCUS_"+c+", FOCUS_"+c+"],");
}
const project=path.join(root,'src/code/project/project-fs.ts');
let source=fs.readFileSync(project,'utf8');
const marker='export function syncBuiltInCodeComponents(fs: InMemoryProjectFS): void {';
if(source.split(marker).length!==2)throw Error('Focus migration contract changed');
source=imports.join('\n')+'\n'+source.replace(marker,marker+"\n"+`  // Update exact previously shipped native templates only.
  for(const [file,old,current] of [
${entries.join('\n')}
  ]) {
    if(fs.readFile(file)===old)fs.writeFile(file,current);
  }
`);
fs.writeFileSync(project,source);
const catalog=path.join(root,'src/editor/component-controls/native-controls.json');
const controls=JSON.parse(fs.readFileSync(catalog,'utf8'));
for(const tag of ['ButtonElement','ButtonOutline','ButtonGhost','ButtonSoft']){
 const offset=controls[tag]?.controls?.buttonStyle?.controls?.focusOffset;
 if(!offset)throw Error('Button focus offset control missing: '+tag);
 offset.default='var(--space-px)';
}
fs.writeFileSync(catalog,JSON.stringify(controls,null,2)+'\n');
console.log('Native focus refinement: '+entries.length+' components.');
