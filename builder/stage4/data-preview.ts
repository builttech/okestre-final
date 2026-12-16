import {generateDomainContracts} from './export-domain-contracts';
import {projectForms} from './form-projection';
import {applyExportDomainBindings} from './export-domain-bindings';
import {applyExportDomainCollections} from './export-domain-collections';
import {scaffoldBusinessActions} from './business-actions';
import {parseVisualConfig,VISUAL_ACTIONS_PATH} from './visual-project';
import {API_CLIENT_SOURCE} from './export-runtime-scaffold';

export function projectDataPreview(incoming:Map<string,string>){
 if(!incoming.has(VISUAL_ACTIONS_PATH)&&!incoming.has('integrations/domain-contracts.json')&&
   ![...incoming.values()].some(code=>code.includes('data-revyme-action')))return;
 const source=Object.fromEntries(incoming);
 const config=parseVisualConfig(source[VISUAL_ACTIONS_PATH]);
 const generated=generateDomainContracts(scaffoldBusinessActions(source));
 const bound=applyExportDomainBindings(generated.files);
 const collections=applyExportDomainCollections(bound.files);
 const invalid=[...bound.findings,...collections.findings, ...generated.findings.filter(issue=>issue.path==='integrations/domain-contracts.json')];
 if(invalid.length)throw Error(invalid.map(issue=>issue.message).join(' '));
 const files=collections.files;
 const base=JSON.stringify(config.previewBase||'');
 files['lib/api-client.ts']??=API_CLIENT_SOURCE.replace('process.env.NEXT_PUBLIC_API_BASE_URL',()=>base);
 for(const [path,input] of Object.entries(files)){
  const code=projectForms(path,input);
  incoming.set(path,config.previewBase&&path.endsWith('.tsx')&&code.includes('dataset.sending')?
    code.replace(/fetch\(["']\/api\/form["']/g,()=>'fetch('+JSON.stringify(config.previewBase+'/api/form')):code);
 }
}
