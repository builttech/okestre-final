// Semantic validation in a virtual filesystem. No project scripts, plugins or disk paths are executed.
const ts=require('./typescript.cjs');
const {parentPort}=require('node:worker_threads');
const libs=JSON.parse(require('node:zlib').gunzipSync(require('node:fs').readFileSync(require('node:path').join(__dirname,'types.json.gz'))));
const cached=new Map();
const dirs=new Set();
function index(key,set){
 for(let i=key.indexOf('/');i!==-1;i=key.indexOf('/',i+1))set.add(key.slice(0,i));
}
for(const path of Object.keys(libs))index(path,dirs);
const root='/site/';
const key=p=>p.replace(/\\/g,'/').replace(/^\/site\//,'').replace(/\/$/,'');
const options={target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,moduleResolution:ts.ModuleResolutionKind.Bundler,
 jsx:ts.JsxEmit.ReactJSX,strict:true,noEmit:true,skipLibCheck:true,allowJs:true,resolveJsonModule:true,
 isolatedModules:true,esModuleInterop:true,baseUrl:'/site',paths:{'@/*':['./*']},types:['node','react','react-dom'],
 lib:['lib.dom.d.ts','lib.dom.iterable.d.ts','lib.esnext.d.ts']};
function check(files){
 const local=new Set(dirs);
 const names=Object.keys(files);
 for(const p of names)index(p,local);
 const read=p=>Object.hasOwn(libs,key(p))?libs[key(p)]:Object.hasOwn(files,key(p))?files[key(p)]:undefined;
 const host={
  getCurrentDirectory:()=>'/site',getDefaultLibFileName:()=>root+'node_modules/typescript/lib/lib.esnext.d.ts',
  getCanonicalFileName:p=>p,useCaseSensitiveFileNames:()=>true,getNewLine:()=>'\n',writeFile:()=>{},
  readFile:read,fileExists:p=>read(p)!==undefined,directoryExists:p=>p==='/site'||local.has(key(p)),
  getDirectories:()=>[],getSourceFile(p,version){
   const source=read(p);
   if(source===undefined)return;
   if(cached.has(p))return cached.get(p);
   const file=ts.createSourceFile(p,source,version,true);
   if(Object.hasOwn(libs,key(p)))cached.set(p,file);
   return file;
  }
 };
 const program=ts.createProgram(names.filter(p=>/\.[cm]?tsx?$/.test(p)).map(p=>root+p),options,host);
 return ts.getPreEmitDiagnostics(program).slice(0,25).map(d=>{
  const location=d.file&&d.file.getLineAndCharacterOfPosition(d.start||0);
  return {path:d.file?key(d.file.fileName):'tsconfig.json',line:location?location.line+1:1,
   message:'TS'+d.code+' '+ts.flattenDiagnosticMessageText(d.messageText,' ')};
 });
}
parentPort.on('message',files=>{
 try{parentPort.postMessage({issues:check(files)});}
 catch(error){parentPort.postMessage({error:String(error)});}
});
