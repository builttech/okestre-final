import type {SourceExport} from './source-export';
import {versions} from './delivery-versions';

type Issue={path:string;line:number;message:string};
export async function checkTypes(files:Record<string,string>){
 const input=Object.fromEntries(Object.entries(files).filter(([p])=>!p.startsWith('public/')&&/\.(?:[cm]?[jt]sx?|json|css)$/.test(p)));
 const res=await fetch('/api/local/validate-export',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});
 const result=await res.json() as {issues?:Issue[];error?:string};
 if(!res.ok||!Array.isArray(result.issues))throw Error(result.error||'Verificação TypeScript indisponível.');
 return result.issues;
}

export async function approveDelivery(built:SourceExport,validate=checkTypes){
 if(built.failed.length)throw Error('Dependências remotas indisponíveis: '+built.failed.length);
 const files={...built.files};
 const blocked=built.findings.find(issue=>/ausente|inválid|não foi vinculad|ignorad[ao]:|não gerados|recursion limit|inconsistente|não vinculad|exige |requer |conflict/i.test(issue.message));
 if(blocked)throw Error(blocked.path+' — '+blocked.message);
 if(!files['app/layout.tsx']||!Object.keys(files).some(path=>/^app\/(?:.*\/)?page\.tsx$/.test(path)))throw Error('Projeto sem layout ou página Next.js.');
 const pkg=JSON.parse(files['package.json']);
 const tsconfig=JSON.parse(files['tsconfig.json']);
 if(tsconfig.compilerOptions?.strict!==true||tsconfig.compilerOptions.noCheck)throw Error('Ative o TypeScript estrito no projeto.');
 if(!pkg.scripts?.build||!pkg.scripts.typecheck||!pkg.scripts.start)throw Error('Scripts de produção incompletos.');
 for(const [name,version] of Object.entries(versions)){
  for(const deps of [pkg.dependencies,pkg.devDependencies]){
   if(deps?.[name]&&pkg.revyme&&!files['package-lock.json'])deps[name]=version;
  }
 }
 for(const dep of ['react','react-dom','next'])if(!pkg.dependencies?.[dep])throw Error('Dependência ausente: '+dep);
 files['package.json']=JSON.stringify(pkg,null,2)+'\n';
 const env=new Set<string>();
 const paths=new Set([...Object.keys(files),...Object.keys(built.assets)]);
 const seen=new Set<string>();
 for(const path of paths){
  if(path.includes('\\')||path.split('/').some(segment=>!segment||['..','.','.git','node_modules','.next'].includes(segment)||(/^\.env(?:\.|$)/i.test(segment)&&segment!=='.env.example'))||
   seen.has(path.toLowerCase())||path in files&&path in built.assets)throw Error('Caminho inválido ou duplicado: '+path);
  seen.add(path.toLowerCase());
 }
 for(const [path,code] of Object.entries(files)){
  if(/^next\.config\./.test(path)&&/ignoreBuildErrors\s*:\s*true/.test(code))throw Error('Não é permitido ignorar erros de compilação.');
  if(!/\.(?:[cm]?[jt]sx?|css)$/.test(path))continue;
  for(const match of code.matchAll(/\bprocess\.env\.([A-Z][A-Z0-9_]*)/g))if(match[1]!=='NODE_ENV')env.add(match[1]);
  if(code.includes('const env = process.env'))for(const m of code.matchAll(/\benv\.(REVYME_[A-Z0-9_]+)/g))env.add(m[1]);
  for(const m of code.matchAll(/(?:\bsrc\s*=\s*["']|\burl\(\s*["']?)(\/(?!\/)[^"'?#)\s]+\.(?:png|jpe?g|gif|svg|webp|ico|avif|woff2?|ttf|otf|mp[34]|webm|wav))(?=["'?#)])/gi)){
   if(!paths.has('public'+decodeURIComponent(m[1])))throw Error(path+' — recurso ausente: '+m[1]);
  }
  if(/\b(?:src\s*=\s*["']|url\(\s*["']?)blob:/i.test(code))throw Error(path+' — mídia temporária. Importe o arquivo antes da entrega.');
  for(const m of code.matchAll(/(?:^|[;\n])\s*(?:export\s+[^;'"]*?\bfrom|import\s*(?:[^;'"]*?\bfrom|\()?)\s*["']([^"']+)["']/g)){
   const spec=m[1];
   if(spec.startsWith('.')&&spec.endsWith('.css')){
    const resolved=new URL(spec,'https://local/'+path).pathname.slice(1);
    if(!paths.has(resolved))throw Error(path+' — recurso ausente: '+spec);
   }
   if(spec.startsWith('.')||spec.startsWith('@/')||spec.startsWith('node:'))continue;
   const dep=spec.split('/').slice(0,spec.startsWith('@')?2:1).join('/');
   if(!pkg.dependencies?.[dep]&&!pkg.devDependencies?.[dep])throw Error(path+' — dependência ausente: '+dep);
  }
 }
 const example=files['.env.example']||'';
 const missing=[...env].sort().filter(key=>!new RegExp('^'+key+'\\s*=','m').test(example));
 if(missing.length)files['.env.example']=example.trimEnd()+'\n'+missing.map(key=>key+'=').join('\n')+'\n';
 const issues=await validate(files);
 if(issues.length)throw Error(issues.slice(0,5).map(i=>i.path+':'+i.line+' — '+i.message).join('\n'));
 return {...built,files};
}
