export async function* nativeAgentTurn(opts:any):AsyncGenerator<any> {
  const id=crypto.randomUUID(), queue:any[]=[];let wake:()=>void=()=>{},done=false;
  const origin=(window as any).__OKESTRE_BUILDER__.parentOrigin;
  const receive=(event:MessageEvent)=>{if(event.source!==parent||event.origin!==origin||event.data?.type!=='okestre:native-event'||event.data.id!==id)return;queue.push(event.data.event);wake();};
  window.addEventListener('message',receive);
  const stop=()=>{done=true;parent.postMessage({type:'okestre:native-cancel',id},origin);wake();};
  opts.signal?.addEventListener('abort',stop,{once:true});
  parent.postMessage({type:'okestre:native-run',id,messages:opts.messages,provider:opts.config.provider,model:opts.config.model},origin);
  try {while(!done){if(!queue.length)await new Promise<void>(resolve=>wake=resolve);while(queue.length){const event=queue.shift();yield event;if(event.type==='done'||event.type==='error')done=true;}}}
  finally {window.removeEventListener('message',receive);opts.signal?.removeEventListener('abort',stop);if(!done)stop();}
}
