"""Apply stage 4 to the isolated stage 3 source."""
import sys,json,shutil
from pathlib import Path
repo=Path(__file__).resolve().parents[1]
root=Path(sys.argv[1]).resolve()
if not root.is_relative_to(repo/'outputs') or root==repo/'outputs':raise ValueError('Invalid stage')
src=root/'src'
project=src/'code/project'
templates=repo/'builder/stage4'
def read(name):return (templates/name).read_text(encoding='utf8')
def write(path,content):path.write_text(content,encoding='utf8')
def patch(path,old,new,count=1):
    code=path.read_text(encoding='utf8')
    if code.count(old)!=count:raise ValueError(f'{path.name}: expected {count} anchors for {old[:60]}')
    write(path,code.replace(old,new))
def section(path,start,end,new):
    code=path.read_text(encoding='utf8')
    a=code.index(start)
    b=code.index(end,a)
    write(path,code[:a]+new+code[b:])
for file in templates.glob('*.ts'):shutil.copyfile(file,project/file.name)
write(project/'form-sources.ts','export const generatedRoute='+json.dumps(read('relay.txt'))+';\nconst handler='+json.dumps(read('form-handler.txt'))+r''';
export function generatedSubmit(id:string,setter?:string){
 return handler.replace(/__(loading|success|error)__/g,(_,state:string)=>{
  if(!setter)return '';
  const set=setter+'("'+state+'");';
  return state==='loading'?set:set+'setTimeout(()=>{if(formEl.dataset.submission===submission)'+setter+'("idle");},4000);';
 }).replace('__id__',()=>JSON.stringify(id));
}
''')
form=src/'code/generation/form-gen.ts'
section(form,'export const FORM_ROUTE_CONTENT =','/**\n * Ensure the relay',"""import {generatedRoute,generatedSubmit} from '../project/form-sources';
export const FORM_ROUTE_CONTENT=generatedRoute;

""")
section(form,'  // Compact, double-quoted','/** True when the form','  return generatedSubmit(formId,stateSetter);\n}\n\n')
patch(src/'code/generation/form-gen.test.ts','Object.fromEntries(fd.entries())','files.append(key,value)')
interactive=project/'interactive-source.ts'
patch(interactive,'import {parse}',"import {projectForms} from './form-projection';\nimport {parse}")
patch(interactive,"  if(path==='components/__Revyme","  input=projectForms(path,input);\n  if(path==='components/__Revyme")
contracts=project/'export-domain-contracts.ts'
patch(contracts,'function serviceCode(m:Model){','export const validatorSource='+json.dumps(read('validate.txt'))+';\nfunction serviceCode(m:Model){')
patch(contracts," 'const endpoint='"," validatorSource,'const fields='+JSON.stringify(m.fields)+';',\n 'const endpoint='")
for op in ('list','get','create','update'):
    line=next(line for line in contracts.read_text(encoding='utf8').splitlines() if line.startswith(" if(m.operations.includes('"+op+"'))s.push('export function"))
    args='true' if op=='list' else 'false,id' if op in ('get','update') else 'false'
    patch(contracts,line,line.replace(');}',').then(result=>validateResponse(result,fields,'+args+'));}'))
patch(contracts,"if(fieldNames.has(","if(['__proto__','constructor','prototype'].includes(f.name))throw Error('Nome de campo reservado.');\n   if(fieldNames.has(")
visual=project/'visual-project.ts'
patch(visual,'const values=data!.getAll(key);',"""const values=data!.getAll(key).filter(value=>typeof value==='string'||value.name||value.size);
   if(!values.length)continue;""")
patch(visual,"import {parseDomainManifest}","import {validatorSource,parseDomainManifest}")
patch(visual,"body:'none'|'json'|'form'","body:'none'|'json'|'form';response?:string;list?:boolean")
patch(visual,"version:1;actions:VisualAction[]","version:1;actions:VisualAction[];previewBase?:string")
patch(visual,"  return {id:action.id,method:action.method,path:action.path,body:action.body};",r"""  if(action.response!==undefined&&(typeof action.response!=='string'||!/^[A-Z][A-Za-z0-9]{0,49}$/.test(action.response)))throw Error('Modelo de resposta inválido.');
  if(action.list!==undefined&&typeof action.list!=='boolean')throw Error('Formato de resposta inválido.');
  return {id:action.id,method:action.method,path:action.path,body:action.body,...(action.response?{response:action.response,list:!!action.list}:{})};""")
patch(visual,' return {version:1,actions};',r""" if(!value.previewBase)return {version:1,actions};
 if(typeof value.previewBase!=='string')throw Error('URL da API inválida.');
 const url=new URL(value.previewBase);
 if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.search||url.hash)throw Error('Informe uma URL HTTP sem credenciais, consulta ou fragmento.');
 return {version:1,actions,previewBase:url.href.replace(/\/+$/,'')};""")
patch(visual,'visualActionsSource(config:VisualConfig)','visualActionsSource(config:VisualConfig,manifest?:string)')
patch(visual,' return `import {apiRequest}',""" const models=manifest?parseDomainManifest(manifest).models:[];
 const definitions=validated.actions.map(a=>{
  const fields=models.find(m=>m.name===a.response)?.fields;
  if(a.response&&!fields)throw Error('Modelo de resposta ausente em '+a.id+'.');
  return {...a,fields};
 });
 return `import {apiRequest}""")
patch(visual,'const definitions=${JSON.stringify(validated.actions)};',"""${validatorSource}
const definitions:Array<{id:string;path:string;method:string;body:string;list?:boolean;fields?:Parameters<typeof assertRecord>[1];response?:string}>=${JSON.stringify(definitions)};""")
patch(visual," return apiRequest(action.path,{method:action.method,body,signal,credentials:'include'});",""" const result=await apiRequest(action.path,{method:action.method,body,signal,credentials:'include'});
 return action.fields?validateResponse(result,action.fields,!!action.list):result;""")
patch(visual,' for(const [path,code]',""" try{visualActionsSource(config,files['integrations/domain-contracts.json']);}catch(e){issues.push({path:VISUAL_ACTIONS_PATH,message:String(e),tool:'Ações HTTP'});}
 for(const [path,code]""")
actions=project/'business-actions.ts'
patch(actions,'visualActionsSource(visualConfig)',"visualActionsSource(visualConfig,files['integrations/domain-contracts.json'])")
section(actions,'   if(pending.has(element))','  };\n  document.addEventListener',read('feedback.txt')+'\n')
panel=src/'editor/VisualProjectPanel.tsx'
patch(panel,'import DomainContractsTool',"""import {readDomainManifest} from '@/code/project/domain-contracts-ops';
import DomainContractsTool""")
patch(panel,' const run=async',""" let models:string[]=[];let previewBase='';
 try{models=readDomainManifest().models.map(m=>m.name);previewBase=parseVisualConfig(raw).previewBase||'';}catch{/* editor shows manifest errors */}
 const run=async""")
patch(panel,'  saveVisualConfig({version:1,actions:editingId',"""  if(draft.response&&!models.includes(draft.response))throw Error('Selecione um modelo de resposta válido.');
  saveVisualConfig({...parseVisualConfig(base),actions:editingId""")
patch(panel,'saveVisualConfig({version:1,actions:actions.filter','saveVisualConfig({...parseVisualConfig(raw),actions:actions.filter')
patch(panel,'    <DomainContractsTool />',"""    <DomainContractsTool />
    <form key={previewBase} onSubmit={event=>{
      event.preventDefault();const value=String(new FormData(event.currentTarget).get('url')||'').trim();
      void run(async()=>{saveVisualConfig({...parseVisualConfig(raw),previewBase:value},raw);await persist();setNotice('API do preview salva.');});
    }}>
     <label>URL pública da API no preview<input className={inputClass} name="url" type="url" defaultValue={previewBase} placeholder="https://api.exemplo.com"/></label>
     <p>Use uma API de testes. O preview envia dados reais para este endereço, inclusive formulários em /api/form.</p>
     <button disabled={busy||!!draft||!!configError}>Salvar API do preview</button>
    </form>""")
patch(panel,'     <label>Enviar<select',"""     <label>Modelo da resposta<select className={inputClass} value={draft.response||''} onChange={e=>setDraft({...draft,response:e.target.value||undefined,list:false})}>
      <option value="">Sem modelo</option>{models.map(name=><option key={name}>{name}</option>)}</select></label>
     {draft.response&&<label><input type="checkbox" checked={!!draft.list} onChange={e=>setDraft({...draft,list:e.target.checked})}/> Esperar uma lista</label>}
     <label>Enviar<select""")
bindings=project/'export-domain-bindings.ts'
section(bindings,"   if(model.fields.find(f=>f.name==='id')","   const name=node",r"""   const numeric=model.fields.find(f=>f.name==='id')?.type==='number';
   if(numeric&&(!/^-?\d+$/.test(binding.recordId)||!Number.isSafeInteger(Number(binding.recordId)))){
    findings.push({path,message:'ID numérico inválido.'});return;
   }
   const record=numeric?t.jsxExpressionContainer(t.numericLiteral(Number(binding.recordId))):t.stringLiteral(binding.recordId);
""")
patch(bindings,"t.jsxIdentifier('recordId'),t.stringLiteral(binding.recordId)","t.jsxIdentifier('recordId'),record",3)
tool=src/'editor/tools/DomainFieldBindingTool.tsx'
patch(tool,"f.name==='id'&&f.type==='string'","f.name==='id'&&['string','number'].includes(f.type)")
patch(tool,'   if(!fields.some',r"""   if(selectedModel.fields.some(f=>f.name==='id'&&f.type==='number')&&(!/^-?\d+$/.test(recordId.trim())||!Number.isSafeInteger(Number(recordId)))){setError('ID numérico inválido.');return;}
   if(!fields.some""")
patch(bindings,"  '  const controller=new AbortController();',","""  '  const controller=new AbortController();',
  '  setState("loading");',""",3)
patch(bindings,"  ' useEffect(()=>{',","""  ' const [state,setState]=useState("loading");',
  ' useEffect(()=>{',""",3)
patch(bindings,"  '    const next=data[field];',","""  '    const next=data[field];',
  '    setState(next==null||next===""||Array.isArray(next)&&!next.length?"empty":"success");',""",3)
patch(bindings,'if(!controller.signal.aborted)console.error','if(!controller.signal.aborted)setState("error");if(!controller.signal.aborted)console.error',3)
for old,new in [('<>{value}</>','<span data-binding-state={state} aria-busy={state==="loading"}>{value}</span>'),('<img {...imageProps} src={src} />','<img {...imageProps} src={src} />'),('<input {...inputProps} value={value} onChange={event=>setValue(event.target.value)} />','<input {...inputProps} disabled={inputProps.disabled||state==="loading"} value={value} onChange={event=>setValue(event.target.value)} />')]:
    patch(bindings,'return '+old+';', 'return <>'+new+'{state!=="success"&&<span data-binding-state={state} role={state==="error"?"alert":"status"}>{state==="loading"?"Carregando…":state==="empty"?"Sem dados.":"Não foi possível carregar."}</span>}</>;')
collection=project/'export-domain-collections.ts'
patch(collection,"Não foi possível carregar os registros.","Não foi possível carregar os registros. <button type=\"button\" onClick={()=>reload(n=>n+1)}>Tentar novamente</button>")
patch(collection,"  ' const [items,setItems]","  ' const [revision,reload]=useState(0);',\n  ' const [items,setItems]")
patch(collection,"  ' },[]);',","  ' },[revision]);',")
patch(collection,'   setItems(previous=>',"""   setDraft({'+editableFields.map(field=>JSON.stringify(field)+":updated["+JSON.stringify(field)+"]").join(",")+'});setItems(previous=>""")
preview=src/'preview-sandbox/main.tsx'
section(preview,'// In the inline preview the real page runs','(() => {',
        '// No local relay in the editor. Report failure unless an external test API was configured.\n')
patch(preview,"if (path === '/api/form') {","if (path === '/api/form' && new URL(raw,location.href).origin===location.origin) {")
patch(preview,'{ ok: true, preview: true }','{ ok: false, preview: true }')
patch(preview,'              status: 200,','              status: 503,')
patch(preview,'import { projectInteractiveSource }',"""import {projectDataPreview} from '@/code/project/data-preview';
import { projectInteractiveSource }""")
patch(preview,"  if (msg.type === 'preview:project-files') {","""  if(msg.type==='preview:file-update'&&(previewSourceFiles.has('integrations/domain-contracts.json')||previewSourceFiles.has('integrations/visual-actions.json')||msg.path.startsWith('integrations/'))){
    msg.type='preview:project-files';msg.delta=true;msg.files=[[msg.path,msg.content]];
  }
  if (msg.type === 'preview:project-files') {""")
patch(preview,'    repairThreeEngine(incoming);',"""    repairThreeEngine(incoming);
    try{projectDataPreview(incoming);}catch(error){
      console.error(error);projectFiles.clear();compiledModuleCache.clear();
      root.render(<p role="alert">{String(error)}</p>);acknowledge();return;
    }""")

