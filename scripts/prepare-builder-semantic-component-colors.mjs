import fs from 'node:fs';
import path from 'node:path';
const workspace=fs.realpathSync(path.join(import.meta.dirname,'..')),root=fs.realpathSync(process.argv[2]);
if(!root.startsWith(path.join(workspace,'outputs','builder-source-')))throw Error('Invalid staging directory');
const src=path.join(root,'src/code/project');
fs.copyFileSync(path.join(workspace,'builder/semantic-component-colors.ts'),path.join(src,'semantic-component-colors.ts'));
const specs={
 Alert:[['Alert','ALERT_COMPONENT']],Avatar:[['Avatar','AVATAR_COMPONENT']],Badge:[['Badge','BADGE_COMPONENT']],Breadcrumb:[['Breadcrumb','BREADCRUMB_COMPONENT']],
 ButtonElement:[['ButtonElement','BUTTON_ELEMENT_COMPONENT'],['ButtonOutline','BUTTON_OUTLINE_COMPONENT'],['ButtonGhost','BUTTON_GHOST_COMPONENT'],['ButtonSoft','BUTTON_SOFT_COMPONENT']],
 ButtonIcon:[['ButtonIcon','BUTTON_ICON_COMPONENT']],Checkbox:[['Checkbox','CHECKBOX_COMPONENT']],Chip:[['Chip','CHIP_COMPONENT']],
 Choicebox:[['Choicebox','CHOICEBOX_COMPONENT'],['ChoiceboxInline','CHOICEBOX_INLINE_COMPONENT'],['ChoiceboxDescription','CHOICEBOX_DESCRIPTION_COMPONENT']],
 Empty:[['Empty','EMPTY_COMPONENT']],FileUpload:[['FileUpload','FILE_UPLOAD_COMPONENT']],
 InputCounter:[['InputCounter','INPUT_COUNTER_COMPONENT']],InputDate:[['InputDate','INPUT_DATE_COMPONENT']],InputEmail:[['InputEmail','INPUT_EMAIL_COMPONENT']],InputMultiselect:[['InputMultiselect','INPUT_MULTISELECT_COMPONENT']],InputOTP:[['InputOTP','INPUT_OTP_COMPONENT']],InputPassword:[['InputPassword','INPUT_PASSWORD_COMPONENT']],InputSelect:[['InputSelect','INPUT_SELECT_COMPONENT']],InputText:[['InputText','INPUT_TEXT_COMPONENT']],InputTime:[['InputTime','INPUT_TIME_COMPONENT']],PhoneInput:[['PhoneInput','PHONE_INPUT_COMPONENT']],Textarea:[['Textarea','TEXTAREA_COMPONENT']],InlineEdit:[['InlineEdit','INLINE_EDIT_COMPONENT']],
 Link:[['Link','LINK_COMPONENT']],LinkElement:[['LinkElement','LINK_ELEMENT_COMPONENT']],Radio:[['Radio','RADIO_COMPONENT']],Slider:[['Slider','SLIDER_COMPONENT']],SpinnerText:[['SpinnerText','SPINNER_TEXT_COMPONENT']],StarRating:[['StarRating','STAR_RATING_COMPONENT']],Switch:[['Switch','SWITCH_COMPONENT']],Tabs:[['Tabs','TABS_COMPONENT']],Toast:[['Toast','TOAST_COMPONENT']],Tooltip:[['Tooltip','TOOLTIP_COMPONENT']]
};
const imports=[],previous=[];
for(const [module,rows] of Object.entries(specs)){
 const f=path.join(src,'default-code-components',module+'.ts');
 let s=fs.readFileSync(f,'utf8').replace(/\r\n/g,'\n');
 for(const [tag,name] of rows){
  const re=new RegExp('^export const '+name+'\\s*=.*;$','m'),match=s.match(re);
  if(!match)throw Error('Semantic component source changed: '+module+' '+name);
  const old='BEFORE_STATUS_COLORS_'+name;
  s=s.replace(re,()=>match[0].replace('export const '+name,'export const '+old)+'\nexport const '+name+'=bindSemanticComponentColors('+old+', '+JSON.stringify(tag)+');');
  imports.push("import {"+old+"} from './default-code-components/"+module+"';");
  previous.push(" ['components/"+tag+".tsx', "+old+"],");
 }
 fs.writeFileSync(f,"import {bindSemanticComponentColors} from '../semantic-component-colors';\n"+s);
}
const f=path.join(src,'project-fs.ts');
let s=fs.readFileSync(f,'utf8').replace(/\r\n/g,'\n');
const anchor='  let skippedModified = 0;';
if(s.split(anchor).length!==2)throw Error('Semantic migration sync changed');
s=imports.join('\n')+'\n'+s.replace(anchor,()=>[
 '  // Update only official, untouched pre-semantic-color masters.',
 '  const previousSemanticColors: [string,string][] = [',...previous,'  ];',
 '  for(const [file,previous] of previousSemanticColors){',
 '    const next=BUILT_IN_COMPONENTS.find(([path])=>path===file)?.[1];',
 '    if(next&&next!==previous&&fs.readFile(file)===previous)fs.writeFile(file,next);',
 '  }',anchor].join('\n'));
fs.writeFileSync(f,s);
console.log('Native semantic palette binding prepared for '+previous.length+' component templates.');
