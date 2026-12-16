import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomBytes, timingSafeEqual} from 'node:crypto';
import {createInterface} from 'node:readline';
import {configureGateway,receiveGateway} from './gateway-client.mjs';
import {createLocalStoreServer} from './local-store.mjs';
import {bindProject} from './project-binding.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const option = name => process.argv.includes(name) ? process.argv[process.argv.indexOf(name)+1] : undefined;
const home = path.resolve(option('--home'));
const parentOrigin = option('--parent-origin');
const projectName = option('--project-name') || 'Projeto Okestre';
if(!/^http:\/\/127\.0\.0\.1:\d+$/.test(parentOrigin)) throw new Error('Invalid parent origin');
const token = randomBytes(32).toString('hex');
const cookie = 'okestre_builder_' + randomBytes(8).toString('hex');
const servers = {}, origins = {};
let storage;
let boundProject;
let aiBridge, closeBridgeClients;
const previewSessions=new Map();
function prunePreviews(){for(const [key,value] of previewSessions)if(value.expires<Date.now())previewSessions.delete(key);}
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.woff2':'font/woff2','.wasm':'application/wasm','.ico':'image/x-icon'};
function authenticated(req) {
  const value = (req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(cookie+'='))?.slice(cookie.length+1) || '';
  return /^[a-f0-9]{64}$/.test(value) && timingSafeEqual(Buffer.from(value),Buffer.from(token));
}
function reply(res,code,value) {res.writeHead(code,{'Content-Type':'application/json'});res.end(JSON.stringify(value));}
// Scope the existing native AgentChat store by assistant document URL.
// The existing global native-chats.json is deliberately left unchanged.
const assistantScopes=new Set(['tab-files','tab-documents','tab-project-flow','tab-flowcharts','tab-diagrams','tab-terminal','tab-git','tab-ops-infra','tab-database','tab-tokens','tab-system-tests','tab-qa','tab-engineering-metrics','tab-estimation','tab-logs','tab-sdd','tab-discovery','tab-settings']);
function chatFile(req) {
  const referer=req.headers.referer;
  if(!referer)return path.join(home,'native-chats.json');
  const page=new URL(referer);
  if(page.origin!==origins.editor || page.pathname!=='/assistant.html')throw Error('Invalid assistant origin');
  const scope=page.searchParams.get('context');
  if(scope===null)return path.join(home,'native-chats.json');
  if(!assistantScopes.has(scope))throw Error('Invalid assistant context');
  return path.join(home,'native-chats-'+scope+'.json');
}
function serve(kind,req,res) {
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Cross-Origin-Resource-Policy','cross-origin');
  res.setHeader('Origin-Agent-Cluster','?1');
  if(req.headers.host!==new URL(origins[kind]).host) return reply(res,403,{error:'Invalid host'});
  let url;
  try {url=new URL(req.url,origins[kind]);}catch{return reply(res,400,{error:'Invalid URL'});}
  if(kind==='editor') {
    res.setHeader('Content-Security-Policy',`frame-ancestors ${parentOrigin}`);
    if(url.pathname==='/launch/'+token && req.method==='GET') {
      res.setHeader('Set-Cookie',`${cookie}=${token}; Path=/; HttpOnly; SameSite=Strict`);
      const theme=url.searchParams.get('okestreTheme');
      const assistant=url.searchParams.get('surface')==='assistant';
      const scope=url.searchParams.get('context');
      if(scope!==null&&(!assistant||!assistantScopes.has(scope)))return reply(res,400,{error:'Invalid assistant context'});
      const query=new URLSearchParams();
      if(theme==='light'||theme==='dark')query.set('okestreTheme',theme);
      if(scope!==null)query.set('context',scope);
      res.writeHead(303,{Location:(assistant?'/assistant.html':'/builder/'+boundProject)+(query.size?'?'+query:'')});return res.end();
    }
    if(!authenticated(req)) return reply(res,401,{error:'Abra o Builder pelo Okestre.'});
    if(req.headers.origin && req.headers.origin!==origins.editor) return reply(res,403,{error:'Invalid origin'});
    if(url.pathname==='/api/local/validate-export'&&req.method==='POST'){
      if(req.headers.origin!==origins.editor)return reply(res,403,{error:'Invalid origin'});
      return import('./checks/validate.mjs').then(({serveValidation})=>serveValidation(req,res,reply))
        .catch(()=>reply(res,503,{error:'Validador de exportação indisponível.'}));
    }
    if(url.pathname==='/api/native/browser-preview' && req.method==='POST'){
      let body='',bytes=0;req.setEncoding('utf8');req.on('data',chunk=>{bytes+=Buffer.byteLength(chunk);if(bytes>32*1024*1024){req.destroy();return;}body+=chunk;});
      req.on('end',()=>{try{
        const data=JSON.parse(body);prunePreviews();
        if(!Array.isArray(data.files)||!data.files.every(row=>Array.isArray(row)&&row.length===2&&row.every(v=>typeof v==='string')))throw Error();
        const id=data.id||randomBytes(32).toString('hex');
        if(data.id&&!previewSessions.has(id))return reply(res,410,{error:'Preview expirado. Abra novamente pelo Builder.'});
        if(!data.id&&previewSessions.size>=8)previewSessions.delete(previewSessions.keys().next().value);
        const version=(previewSessions.get(id)?.version||0)+1;
        previewSessions.set(id,{files:data.files,route:typeof data.route==='string'?data.route:'/',component:data.component||null,locale:data.locale||'en',theme:data.theme==='dark'?'dark':'light',version,expires:Date.now()+2*60*60*1000});
        reply(res,200,{id,url:origins.preview+'/?nativePreview='+id});
      }catch{reply(res,400,{error:'Não foi possível preparar o preview.'});}});return;
    }
    if(url.pathname==='/okestre-builder-visual-actions.js' && req.method==='GET'){
      res.writeHead(200,{'Content-Type':types['.js']});
      return res.end(fs.readFileSync(path.join(root,'visual-actions.js')));
    }
    if(url.pathname==='/okestre-agent-mentions.js' && req.method==='GET'){
      res.writeHead(200,{'Content-Type':types['.js']});
      return res.end(fs.readFileSync(path.join(root,'agent-mentions.js')));
    }
    if(url.pathname==='/api/native/chats') {
      let file;try{file=chatFile(req);}catch{return reply(res,403,{error:'Contexto de conversa inválido.'});}
      if(req.method==='GET')return reply(res,200,fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):{files:{}});
      if(req.method==='POST') {
        let text='';req.on('data',chunk=>{text+=chunk;if(text.length>8*1024*1024)req.destroy();});
        req.on('end',()=>{try{const value=JSON.parse(text);if(!value.files||typeof value.files!=='object')throw Error();fs.writeFileSync(file+'.tmp',JSON.stringify(value));fs.renameSync(file+'.tmp',file);reply(res,200,{ok:true});}catch{reply(res,400,{error:'Histórico inválido.'});}});return;
      }
      return reply(res,405,{error:'Method not allowed'});
    }
    if (['/','/dashboard','/projects','/builder'].includes(url.pathname) ||
        (url.pathname.startsWith('/builder/') && url.pathname!=='/builder/'+boundProject)) {
      res.writeHead(303,{Location:'/builder/'+boundProject});return res.end();
    }
    if(url.pathname.startsWith('/api/local/')) {
      if(url.pathname==='/api/local/projects' && req.method==='GET') {
        const record=storage.store.get(boundProject);
        const {project,...metadata}=record;
        return reply(res,200,{projects:[metadata]});
      }
      const projectMatch=/^\/api\/local\/projects\/([^/]+)(?:\/([^/]+))?$/.exec(url.pathname);
      if (projectMatch && (projectMatch[1]!==boundProject || req.method==='DELETE' || projectMatch[2]==='import')) {
        return reply(res,403,{error:'Este Builder pertence ao projeto ativo do Okestre.'});
      }
      if(url.pathname==='/api/local/folders')return reply(res,200,{folders:[]});
      req.headers.origin=origins.editor;
      return storage.server.emit('request',req,res);
    }
    if(['/api/agent/engines','/api/agent/turn','/bridge/events','/bridge/result'].includes(url.pathname)) {
      req.headers.origin=origins.editor;
      return aiBridge.emit('request',req,res);
    }
    if(url.pathname.startsWith('/api/')) return reply(res,501,{error:'Este serviço não está conectado nesta etapa do Builder Visual.'});
  } else if (req.method!=='GET') return reply(res,405,{error:'Read only assets'});
  if(kind==='preview'&&url.pathname.startsWith('/api/native/browser-preview/')){
    if(req.headers.origin&&req.headers.origin!==origins.preview)return reply(res,403,{error:'Invalid origin'});
    prunePreviews();const entry=previewSessions.get(url.pathname.split('/').pop());
    if(!entry)return reply(res,410,{error:'Preview expirado. Abra novamente pelo Builder no Okestre.'});
    if(url.searchParams.get('version')===String(entry.version)){res.writeHead(204);return res.end();}
    return reply(res,200,entry);
  }
  if(url.pathname==='/okestre-runtime.js') {
    res.writeHead(200,{'Content-Type':'text/javascript'});
    return res.end('window.__OKESTRE_BUILDER__='+JSON.stringify({...origins,parentOrigin,projectName})+';');
  }
  if(!['GET','HEAD'].includes(req.method)) return reply(res,405,{error:'Method not allowed'});
  let relative;
  try {relative=decodeURIComponent(url.pathname);}catch{return reply(res,400,{error:'Invalid path'});}
  const directory=path.join(root,kind);
  let file=path.resolve(directory,'.'+relative);
  if(!file.startsWith(directory+path.sep) && file!==directory) return reply(res,403,{error:'Invalid path'});
  if(!fs.existsSync(file) || !fs.statSync(file).isFile()) {
    if(path.extname(relative)) return reply(res,404,{error:'Not found'});
    file=path.join(directory,'index.html');
  }
  if(kind==='editor'&&url.pathname==='/assistant.html'){
    const scope=url.searchParams.get('context');
    if(scope!==null&&!assistantScopes.has(scope))return reply(res,400,{error:'Invalid assistant context'});
    res.setHeader('Referrer-Policy','same-origin');
    if(req.method==='GET'){
      const style=scope!==null?'<style>.okestre-native-conversation{max-width:none!important;padding:10px 8px 8px!important;height:100vh!important;min-width:0!important}</style>':'';
      const html=fs.readFileSync(file,'utf8').replace('</head>',style+'<script defer src="/okestre-agent-mentions.js"></script></head>');
      res.writeHead(200,{'Content-Type':types['.html']});return res.end(html);
    }
  }
  if(kind==='editor'&&req.method==='GET'&&file===path.join(directory,'index.html')){
    const html=fs.readFileSync(file,'utf8').replace('</head>','<script defer src="/okestre-builder-visual-actions.js"></script></head>');
    res.writeHead(200,{'Content-Type':types['.html']});return res.end(html);
  }
  res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream'});
  if(req.method==='HEAD')return res.end();
  fs.createReadStream(file).on('error',()=>res.destroy()).pipe(res);
}
for(const kind of ['canvas','preview','editor']) {
  servers[kind]=http.createServer((req,res)=>{try{serve(kind,req,res);}catch{if(!res.headersSent)reply(res,500,{error:'Falha ao carregar o Builder.'});else res.destroy();}});
  servers[kind].requestTimeout=65000;
  await new Promise(resolve=>servers[kind].listen(0,'127.0.0.1',resolve));
  origins[kind]='http://127.0.0.1:'+servers[kind].address().port;
}
storage=createLocalStoreServer({directory:home,allowedOrigins:[origins.editor]});
boundProject=await bindProject(storage.store,home,projectName);
process.env.CODEX_BRIDGE_ORIGINS=origins.editor;
configureGateway();
const bridgeModule=await import('./okestre-codex-bridge.mjs');
bridgeModule.configureProjectReader(option('--project-root'),projectName);
aiBridge=bridgeModule.createBridgeServer();
closeBridgeClients=bridgeModule.closeBridgeClients;
console.log(JSON.stringify({type:'ready',url:origins.editor+'/launch/'+token,origin:origins.editor,contextualAssistantVersion:1}));
let stopping=false;
async function stop() {
  if(stopping)return;stopping=true;
  closeBridgeClients?.();
  for(const server of Object.values(servers)){server.close();server.closeIdleConnections();}
  await storage.store.backupDatabase();await storage.store.close();
  process.exit(0);
}
const input=createInterface({input:process.stdin});
input.on('line',line=>{if(line==='shutdown')void stop();else receiveGateway(line);});
input.on('close',()=>void stop());
process.on('SIGTERM',()=>void stop());
process.on('SIGINT',()=>void stop());
