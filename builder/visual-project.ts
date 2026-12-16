import {parseDomainManifest} from '@/code/project/export-domain-contracts';
import {applyExportDomainCollections} from '@/code/project/export-domain-collections';
import {applyExportDomainBindings} from '@/code/project/export-domain-bindings';

export const VISUAL_ACTIONS_PATH='integrations/visual-actions.json';
export type VisualAction={id:string;method:'GET'|'POST'|'PUT'|'PATCH'|'DELETE';path:string;body:'none'|'json'|'form'};
export type VisualConfig={version:1;actions:VisualAction[]};
export function parseVisualConfig(raw:string|null|undefined):VisualConfig {
 const value=raw==null?{version:1,actions:[]}:JSON.parse(raw);
 if(!value||value.version!==1||!Array.isArray(value.actions)||value.actions.length>100)throw Error('Configuração de ações inválida. Restaure uma versão válida pelo Histórico.');
 const ids=new Set<string>();
 const actions=value.actions.map((action:VisualAction)=>{
  if(!action||typeof action.id!=='string'||!/^[A-Za-z][\w.-]{0,79}$/.test(action.id)||['constructor','prototype'].includes(action.id))throw Error('Informe um nome de ação, começando por uma letra.');
  if(ids.has(action.id))throw Error('Já existe uma ação com este nome.');ids.add(action.id);
  if(!['GET','POST','PUT','PATCH','DELETE'].includes(action.method))throw Error('Selecione um método HTTP válido.');
  if(typeof action.path!=='string'||!/^\/(?!\/)/.test(action.path)||/[\s\\#]/.test(action.path))throw Error('Informe um endpoint relativo, como /customers.');
  let decoded:string;try{decoded=decodeURIComponent(action.path);}catch{throw Error('O endpoint contém caracteres inválidos.');}
  if(decoded.startsWith('//')||decoded.includes('\\')||decoded.split(/[/?]/).includes('..'))throw Error('O endpoint não pode sair da API configurada.');
  if(!['none','json','form'].includes(action.body)||action.method==='GET'&&action.body!=='none')throw Error('Consultas GET não podem enviar corpo.');
  return {id:action.id,method:action.method,path:action.path,body:action.body};
 });
 return {version:1,actions};
}

/** A generated registry, separate from application-owned actions.ts. */
export function visualActionsSource(config:VisualConfig):string {
 const validated=parseVisualConfig(JSON.stringify(config));
 return `import {apiRequest} from '@/lib/api-client';
import type {BusinessAction} from '@/integrations/actions';
const definitions=${JSON.stringify(validated.actions)};
export const visualActions:Record<string,BusinessAction>=Object.fromEntries(definitions.map(action=>[action.id,async ({data,signal}:Parameters<BusinessAction>[0])=>{
 let body:FormData|Record<string,unknown>|undefined;
 if(action.body==='form')body=data??new FormData();
 if(action.body==='json'){
  body={};
  for(const key of new Set(data?.keys()??[])){
   const values=data!.getAll(key);
   if(values.some(value=>typeof value!=='string'))throw Error('Este formulário contém arquivos. Configure o envio como Arquivos e campos.');
   Object.defineProperty(body,key,{value:values.length===1?values[0]:values,enumerable:true});
  }
 }
 return apiRequest(action.path,{method:action.method,body,signal,credentials:'include'});
}]));
`;
}

export type ConfigurationIssue={path:string;message:string;tool:string};
/** Read-only diagnostics; never rewrites a malformed or unsupported project. */
export function inspectVisualProject(files:Record<string,string>):ConfigurationIssue[]{
 const issues:ConfigurationIssue[]=[];
 let config:VisualConfig={version:1,actions:[]};
 try{config=parseVisualConfig(files[VISUAL_ACTIONS_PATH]);}catch(e){issues.push({path:VISUAL_ACTIONS_PATH,message:String((e as Error).message),tool:'Ações e Histórico de versões'});}
 if(files['integrations/domain-contracts.json'])try{parseDomainManifest(files['integrations/domain-contracts.json']);}catch(e){issues.push({path:'integrations/domain-contracts.json',message:String((e as Error).message),tool:'Modelos e APIs / Histórico de versões'});}
 for(const [path,code]of Object.entries(files)){
  if(!/^(app|components)\/.*\.[jt]sx$/.test(path))continue;
  for(const match of code.matchAll(/data-revyme-action\s*=\s*["']([^"']+)["']/g)){
   if(!config.actions.some(a=>a.id===match[1]))issues.push({path,message:'A ação '+match[1]+' não possui configuração visual. Configure-a antes da entrega; ações personalizadas exigem validação própria.',tool:'Configurar projeto → Ações'});
  }
  if(/data-form=/.test(code)&&!code.includes('data-revyme-action'))issues.push({path,message:'O formulário utiliza o serviço de envio. Confirme o destino ou conecte uma ação HTTP configurada.',tool:'Formulário / Ação do sistema'});
 }
 for(const apply of [applyExportDomainBindings,applyExportDomainCollections]){
  try{for(const finding of apply(files).findings)issues.push({...finding,tool:'Vincular dados / Coleção de dados'});}
  catch(e){issues.push({path:'Projeto',message:String((e as Error).message),tool:'Modelos e APIs'});}
 }
 return issues;
}
