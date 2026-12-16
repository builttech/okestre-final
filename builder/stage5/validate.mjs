import {Worker} from 'node:worker_threads';
let worker,queue=Promise.resolve(),idle;
function validate(files){
 clearTimeout(idle);
 return new Promise((resolve,reject)=>{
  const current=worker??=new Worker(new URL('./check.cjs',import.meta.url),{resourceLimits:{maxOldGenerationSizeMb:768}});
  const timer=setTimeout(()=>finish(new Error('Verificação TypeScript excedeu o prazo.')),80000);
  function finish(error,result){
   clearTimeout(timer);
   current.removeAllListeners('message');
   current.removeAllListeners('error');
   current.removeAllListeners('exit');
   if(error){worker=null;void current.terminate();reject(error);}
   else{idle=setTimeout(()=>{worker=null;void current.terminate();},60000);idle.unref();resolve(result);}
  }
  current.once('error',finish);
  current.once('exit',()=>finish(new Error('Verificação interrompida.')));
  current.once('message',result=>finish(null,result));
  current.postMessage(files);
 });
}
export async function serveValidation(req,res,reply){
 try{
  let text='';req.setEncoding('utf8');
  for await(const chunk of req){
   text+=chunk;
   if(text.length>33554432)return reply(res,413,{error:'Projeto excede o limite da verificação.'});
  }
  const files=JSON.parse(text);
  if(!files||Array.isArray(files)||typeof files!=='object'||Object.entries(files).some(([p,v])=>
    typeof v!=='string'||p.includes('\\')||p.split('/').some(s=>!s||['..','.','node_modules'].includes(s))))
    return reply(res,400,{error:'Arquivos inválidos.'});
  const result=queue.then(()=>validate(files));
  queue=result.catch(()=>{});
  reply(res,200,await result);
 }catch{reply(res,500,{error:'Não foi possível concluir a verificação TypeScript.'});}
}
