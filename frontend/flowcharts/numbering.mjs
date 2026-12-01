// Code identifiers follow the directed flow. Canvas identities remain stable so
// selections, dragging, undo, and references keep pointing to the same objects.
export function numberGraph(g){
  const shapes=g.nodes.filter(n=>n.data.shape!=='pool'),ids=new Set(shapes.map(n=>n.id));
  const outgoing=new Map(shapes.map(n=>[n.id,[]])),incoming=new Map(shapes.map(n=>[n.id,0]));
  const edges=g.edges.filter(e=>ids.has(e.source)&&ids.has(e.target));
  for(const e of edges){outgoing.get(e.source).push(e);incoming.set(e.target,incoming.get(e.target)+1);}
  const priority=e=>/^(não|nao|no|false)$/i.test((e.label||'').trim())||e.data?.line==='dotted'?1:0;
  for(const list of outgoing.values())list.sort((a,b)=>priority(a)-priority(b));
  const state=new Map(),rank=new Map(),back=new Set();let index=0;
  function walk(id){state.set(id,1);rank.set(id,index++);for(const e of outgoing.get(id)){if(state.get(e.target)===1)back.add(e.id);else if(!state.has(e.target))walk(e.target);}state.set(id,2);}
  const roots=shapes.filter(n=>incoming.get(n.id)===0).sort((a,b)=>Number(outgoing.get(b.id).length>0)-Number(outgoing.get(a.id).length>0));
  for(const n of [...roots,...shapes])if(!state.has(n.id))walk(n.id);
  const degree=new Map(shapes.map(n=>[n.id,0]));for(const e of edges)if(!back.has(e.id))degree.set(e.target,degree.get(e.target)+1);
  const ready=shapes.filter(n=>degree.get(n.id)===0).map(n=>n.id),ordered=[];
  while(ready.length){ready.sort((a,b)=>rank.get(a)-rank.get(b));const id=ready.shift();ordered.push(id);for(const e of outgoing.get(id))if(!back.has(e.id)){degree.set(e.target,degree.get(e.target)-1);if(degree.get(e.target)===0)ready.push(e.target);}}
  const mapping=new Map(),inverse=new Map();
  ordered.forEach((id,i)=>mapping.set(id,'n'+(i+1)));
  g.nodes.filter(n=>n.data.shape==='pool').forEach((n,i)=>mapping.set(n.id,'p'+(i+1)));
  for(const r of g.rules||[])if(r.nodeId&&!mapping.has(r.nodeId))mapping.set(r.nodeId,'removed_'+r.nodeId);
  for(const [id,alias] of mapping)inverse.set(alias,id);
  const byId=new Map(g.nodes.map(n=>[n.id,n]));
  const nodes=[...g.nodes.filter(n=>n.data.shape==='pool'),...ordered.map(id=>byId.get(id))].map(n=>({...n,id:mapping.get(n.id),data:{...n.data,...(n.data.poolId?{poolId:mapping.get(n.data.poolId)||n.data.poolId}:{})}}));
  const order=new Map(ordered.map((id,i)=>[id,i]));
  const numberedEdges=g.edges.map((e,i)=>({e,i})).sort((a,b)=>(order.get(a.e.source)??Infinity)-(order.get(b.e.source)??Infinity)||priority(a.e)-priority(b.e)||a.i-b.i).map(({e})=>({...e,source:mapping.get(e.source)||e.source,target:mapping.get(e.target)||e.target}));
  const graph={...g,nodes,edges:numberedEdges,...(g.rules?{rules:g.rules.map(r=>({...r,nodeId:r.nodeId?mapping.get(r.nodeId):null}))}:{})};
  return {graph,mapping,inverse};
}

export function restoreIdentities(g,numbered,existing){
  if(!numbered)return g;
  const mapping=new Map(numbered.inverse),used=new Set(existing.nodes.map(n=>n.id));let next=1;
  for(const n of g.nodes)if(!mapping.has(n.id)){let id=n.id;if(used.has(id)){while(used.has('n'+next))next++;id='n'+next++;}mapping.set(n.id,id);used.add(id);}
  return {...g,nodes:g.nodes.map(n=>({...n,id:mapping.get(n.id),data:{...n.data,...(n.data.poolId?{poolId:mapping.get(n.data.poolId)||n.data.poolId}:{})}})),edges:g.edges.map(e=>({...e,source:mapping.get(e.source)||e.source,target:mapping.get(e.target)||e.target})),rules:g.rules.map(r=>({...r,nodeId:r.nodeId?(mapping.get(r.nodeId)||r.nodeId):null}))};
}
