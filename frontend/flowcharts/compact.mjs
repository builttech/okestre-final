import {rulesSource} from './rules.mjs';
import {poolDefaults,laneRect} from './pools.mjs';

export function compactSource(g,quote,declare) {
  const lines=['flowchart '+g.direction],used=new Set(g.nodes.map(n=>n.id));let counter=1;
  const pools=g.nodes.filter(n=>n.data.shape==='pool'),members=new Set();
  for(const pool of pools){
    lines.push(`    subgraph ${pool.id}["${quote(pool.data.label)}"]`);
    pool.data.lanes.forEach((label,lane)=>{
      let id;do{id='r'+counter++;}while(used.has(id));used.add(id);
      lines.push(`        subgraph ${id}["${quote(label)}"]`);
      for(const n of g.nodes.filter(n=>n.data.poolId===pool.id&&n.data.lane===lane)){lines.push('            '+declare(n));members.add(n.id);}
      lines.push('        end');
    });
    lines.push('    end');
  }
  for(const n of g.nodes.filter(n=>n.data.shape!=='pool'&&!members.has(n.id)))lines.push('    '+declare(n));
  lines.push('');
  for(const e of g.edges)lines.push(`    ${e.source} ${e.data?.line==='dotted'?'-.->':e.data?.line==='thick'?'==>':'-->'}${e.label?'|"'+quote(e.label)+'"|':''} ${e.target}`);
  for(const n of g.nodes){const styles=[];for(const [key,prop] of [['fill','fill'],['stroke','border']])if(/^#[0-9a-f]{6}$/i.test(n.data[prop]||''))styles.push(key+':'+n.data[prop]);if(styles.length)lines.push('    style '+n.id+' '+styles.join(','));}
  return lines.join('\n')+'\n'+rulesSource(g.rules);
}

// Deliberately accept the two-level pool/lane structure; reject deeper or ambiguous groups.
export function extractGroups(source,decode,existing){
  const pools=[],stack=[],ids=new Set(),members=new Map(),lines=[];
  for(const line of source.split('\n')){
    const match=line.match(/^\s*subgraph\s+([A-Za-z_][A-Za-z0-9_]*)\s*\["([^"\n]*)"\]\s*$/);
    if(match){
      const [,id,title]=match;if(ids.has(id)||stack.length>=2)throw Error('Use piscinas com um único nível de raias e IDs únicos.');ids.add(id);
      if(!stack.length){const old=existing?.nodes.find(n=>n.id===id&&n.data.shape==='pool');const pool={id,type:'pool',zIndex:-1,position:old?.position||{x:60,y:60+pools.length*700},data:{...poolDefaults(old?.data),...old?.data,shape:'pool',label:decode(title),lanes:[]}};pools.push(pool);stack.push(pool);}
      else{const pool=stack[0];pool.data.lanes.push(decode(title));stack.push({id,lane:pool.data.lanes.length-1});}
      continue;
    }
    if(/^\s*end\s*$/.test(line)){if(!stack.length)throw Error('Fim de grupo sem início.');stack.pop();continue;}
    if(stack.length&&line.trim()&&!line.trim().startsWith('%%')){
      const node=line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)(?:\s*$|\s*[\[({@])/);
      if(stack.length!==2||!node)throw Error('Declare os nós dentro das raias e as conexões fora das piscinas.');
      if(members.has(node[1]))throw Error('Um nó não pode pertencer a duas raias.');members.set(node[1],{poolId:stack[0].id,lane:stack[1].lane});
    }
    lines.push(line);
  }
  if(stack.length)throw Error('Feche cada piscina e raia com end.');
  return {source:lines.join('\n'),pools,members,ids};
}

export function mergeEditor(graph,groups,existing){
  const nodes=graph.nodes.map(n=>{
    if(groups.ids.has(n.id))throw Error('O ID de um grupo não pode ser usado por um nó.');
    const old=existing?.nodes.find(p=>p.id===n.id&&p.data.shape!=='pool'),member=groups.members.get(n.id);
    let position=old?.position||n.position;
    if(member){const pool=groups.pools.find(p=>p.id===member.poolId);const prior=old?.data;
      if(!old||prior.poolId!==member.poolId||prior.lane!==member.lane){const siblings=[...groups.members].filter(([,v])=>v.poolId===member.poolId&&v.lane===member.lane);const index=siblings.findIndex(([id])=>id===n.id),r=laneRect(pool,member.lane),columns=Math.max(1,Math.floor((r.width-24)/204));position={x:r.x+12+(index%columns)*204,y:r.y+12+Math.floor(index/columns)*112};}
    }
    return {...n,position,data:{...n.data,...(old?.data.shape==='flowLink'&&n.data.shape==='subroutine'?{shape:'flowLink',targetFlow:old.data.targetFlow}:{}),poolId:member?.poolId,lane:member?.lane}};
  });
  const available=[...(existing?.edges||[])];
  const edges=graph.edges.map(e=>{const i=available.findIndex(old=>old.source===e.source&&old.target===e.target);if(i<0)return e;const old=available.splice(i,1)[0];return {...e,id:old.id,sourceHandle:old.sourceHandle,targetHandle:old.targetHandle,data:{...e.data,routing:old.data?.routing||'smart',...(old.data?.labelColor?{labelColor:old.data.labelColor}:{})}};});
  const edgeIds=new Set();for(const edge of edges){if(edgeIds.has(edge.id)){let i=1;while(edgeIds.has('e'+i)||edges.some(e=>e.id==='e'+i))i++;edge.id='e'+i;}edgeIds.add(edge.id);}
  // Imported pools get sufficient room for their members; the editor sidecar keeps exact dimensions.
  for(const pool of groups.pools)if(!existing?.nodes.some(n=>n.id===pool.id&&n.data.shape==='pool')){
    const max=Math.max(0,...pool.data.lanes.map((_,i)=>nodes.filter(n=>n.data.poolId===pool.id&&n.data.lane===i).length));
    pool.data.laneHeight=Math.max(180,Math.ceil(max/3)*112+24);
    nodes.filter(n=>n.data.poolId===pool.id).forEach(n=>{const index=nodes.filter(p=>p.data.poolId===pool.id&&p.data.lane===n.data.lane).findIndex(p=>p.id===n.id);const r=laneRect(pool,n.data.lane);n.position={x:r.x+12+(index%3)*204,y:r.y+12+Math.floor(index/3)*112};});
  }
  return {...graph,nodes:[...nodes,...groups.pools],edges};
}
