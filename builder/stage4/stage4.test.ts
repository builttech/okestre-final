import {expect,it} from 'vitest';
import {buildSourceExport} from './source-export';
import {generateDomainContracts} from './export-domain-contracts';
import {parseVisualConfig,visualActionsSource} from './visual-project';
import {generatedRoute,generatedSubmit} from './form-sources';
import {projectForms} from './form-projection';
import ts from 'typescript';

const fields=[['id','number'],['name','string'],['picture','string'],['active','boolean'],['date','date'],['scores','number[]']].map(([name,type])=>({name,type,optional:name==='scores'}));
const manifest=JSON.stringify({version:1,models:[{name:'Customer',endpoint:'/customers',operations:['list','get','update','create','delete'],fields}]});
const config=parseVisualConfig(JSON.stringify({version:1,actions:[{id:'submitOrder',method:'POST',path:'/orders',response:'Customer',body:'form'}]}));
const bind=(field:string,target='text')=>encodeURIComponent(JSON.stringify({model:'Customer',recordId:'1',field,target}));
const collection=encodeURIComponent(JSON.stringify({model:'Customer',fields:['name'],selection:'single',editing:'patch',editFields:['name']}));
const controls='<input name="tag" required/><input name="tag" value="B" readOnly/><input type="file" name="attachment" multiple/><button type="submit" name="send" value="yes">Enviar</button>';
const files={
 'integrations/domain-contracts.json':manifest,
 'integrations/visual-actions.json':JSON.stringify(config),
 'app/api/form/route.ts':generatedRoute,
 'app/layout.tsx':'export default function Layout({children}:{children:React.ReactNode}){return <html lang="pt-BR"><body>{children}</body></html>}',
 'app/page.tsx':`'use client';
 export default function Page(){return <main>
 <form ${generatedSubmit('contact')} data-id="contact" data-form="true">${controls}</form>
 <form data-id="order" data-revyme-action="submitOrder">${controls}</form>
 <p data-id="name" data-revyme-domain-field="${bind('name')}">Placeholder</p>
 <img data-id="image" alt="Avatar" src="/fallback.png" data-revyme-domain-field="${bind('picture','src')}"/>
 <input data-id="editable" data-revyme-domain-field="${bind('name','value')}"/>
 <ul data-id="list" data-revyme-domain-collection="${collection}"><li>Name</li></ul>
 </main>}`
};
const good={id:1,name:'Ana',active:false,date:'2026-01-01',picture:'/avatar.png',scores:[1,2]};
function compile(source:string,result:unknown){
 const js=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
 const output:Record<string,any>={};
 new Function('exports','require',js)(output,()=>({apiRequest:async()=>result}));
 return output;
}
const service=generateDomainContracts(files).files['lib/services/customer.ts'];
it.each([null,[],{}, {...good,id:2},{...good,active:1},{...good,date:'2026-02-30'},{...good,scores:[1,'2']},{...good,name:null}])('rejects a malformed or mismatched response %j',async row=>{
 await expect(compile(service,row).getCustomer(1)).rejects.toThrow();
});
it('validates list identity, create, update and declared responses',async()=>{
 await expect(compile(service,[good,good]).listCustomer()).rejects.toThrow();
 await expect(compile(service,good).createCustomer({})).resolves.toEqual(good);
 await expect(compile(service,{...good,id:3}).updateCustomer(1,{})).rejects.toThrow();
 await expect(compile(visualActionsSource(config,manifest),{}).visualActions.submitOrder({})).rejects.toThrow();
 expect(()=>visualActionsSource(config)).toThrow();
 expect(()=>parseVisualConfig('{"version":1,"actions":[],"previewBase":"https://user:pass@example.org"}')).toThrow();
});
it('upgrades legacy generated forms without overwriting a custom handler',()=>{
 const custom='<form onSubmit={save}/>';
 expect(projectForms('app/page.tsx',custom)).toBe(custom);
 const old='<form onSubmit={async e=>{const fd=new FormData(formEl);const fields=Object.fromEntries(fd.entries());setState("loading");await fetch("/api/form",{body:JSON.stringify({formId:"x",fields})})}}/>';
 expect(projectForms('app/page.tsx',old)).toContain('setState("success")');
});
it('exports the configured page without source edits',async()=>{
 const before=JSON.stringify(files);
 const result=await buildSourceExport(files,{name:'Data proof',runtimeRange:'0.0.32'});
 expect(JSON.stringify(files)).toBe(before);
 expect(result.files['app/page.tsx']).toContain('__RevymeCollection');
 expect(result.files['app/page.tsx']).toContain('recordId={1}');
 if(process.env.STAGE4_FIXTURE){
  const fs=await import('node:fs/promises');
  const path=await import('node:path');
  for(const [file,code] of Object.entries({...result.files,'fixture.json':before})){
   const dest=path.resolve('.stage4-proof',file);
   await fs.mkdir(path.dirname(dest),{recursive:true});await fs.writeFile(dest,code);
  }
 }
},30000);
