import dagre from '@dagrejs/dagre';
import {laneRect,poolSize} from './pools.mjs';

export function topologyKey(g){return JSON.stringify([g.direction,g.nodes.map(n=>[n.id,n.data.poolId,n.data.lane,n.data.shape==='pool'?[n.data.orientation,n.data.lanes.length]:null]),g.edges.map(e=>[e.id,e.source,e.target])]);}

export function arrangeGraph(g){
  const shapes=g.nodes.filter(n=>n.data.shape!=='pool'),ids=new Set(shapes.map(n=>n.id));
  const d=new dagre.graphlib.Graph({multigraph:true});
  d.setGraph({rankdir:g.direction,nodesep:65,ranksep:95,marginx:24,marginy:24});d.setDefaultEdgeLabel(()=>({}));
  for(const n of shapes)d.setNode(n.id,{width:180,height:88});
  for(const e of g.edges)if(ids.has(e.source)&&ids.has(e.target))d.setEdge(e.source,e.target,{},e.id);
  dagre.layout(d);
  const positions=new Map(shapes.map(n=>[n.id,{x:d.node(n.id).x-90,y:d.node(n.id).y-44}]));
  const pools=g.nodes.filter(n=>n.data.shape==='pool'),result=new Map(),placed=[];
  const horizontalFlow=['LR','RL'].includes(g.direction);
  for(const original of pools){
    const pool={...original,position:{...original.position},data:{...original.data}};
    const layouts=pool.data.lanes.map((_,i)=>{
      const members=shapes.filter(n=>n.data.poolId===pool.id&&n.data.lane===i);
      // Keep the rank axis shared across lanes; compact the other axis per lane.
      const offsetX=horizontalFlow||!members.length?0:Math.min(...members.map(n=>positions.get(n.id).x-24));
      const offsetY=horizontalFlow&&members.length?Math.min(...members.map(n=>positions.get(n.id).y-24)):0;
      const local=members.map(n=>({node:n,x:positions.get(n.id).x-offsetX,y:positions.get(n.id).y-offsetY}));
      return {local,width:Math.max(0,...local.map(n=>n.x+204)),height:Math.max(0,...local.map(n=>n.y+112))};
    });
    const contentWidth=Math.max(0,...layouts.map(l=>l.width)),contentHeight=Math.max(0,...layouts.map(l=>l.height));
    if(pool.data.orientation==='vertical'){
      pool.data.laneHeight=Math.max(220,pool.data.laneHeight,contentWidth);
      pool.data.width=Math.max(400,pool.data.width,contentHeight+80);
    }else{
      pool.data.width=Math.max(400,pool.data.width,contentWidth+80);
      pool.data.laneHeight=Math.max(120,pool.data.laneHeight,contentHeight);
    }
    const size=poolSize(pool.data);
    for(const prior of placed){const p=poolSize(prior.data);if(pool.position.x<prior.position.x+p.width+60&&pool.position.x+size.width+60>prior.position.x&&pool.position.y<prior.position.y+p.height+60&&pool.position.y+size.height+60>prior.position.y)pool.position.y=prior.position.y+p.height+120;}
    placed.push(pool);result.set(pool.id,pool);
    layouts.forEach((l,lane)=>{const rect=laneRect(pool,lane);for(const item of l.local)result.set(item.node.id,{...item.node,position:{x:rect.x+item.x,y:rect.y+item.y}});});
  }
  const bottom=placed.length?Math.max(...placed.map(p=>p.position.y+poolSize(p.data).height))+160:36;
  for(const n of shapes)if(!result.has(n.id)){const p=positions.get(n.id);result.set(n.id,{...n,position:{x:p.x+36,y:p.y+bottom}});}
  return {...g,nodes:g.nodes.map(n=>result.get(n.id)||n)};
}

export function insertOnEdge(g,edgeId){
  if(g.nodes.length>=300||g.edges.length>=600)throw Error('Limite de nós ou conexões atingido.');
  const edge=g.edges.find(e=>e.id===edgeId),a=g.nodes.find(n=>n.id===edge?.source),b=g.nodes.find(n=>n.id===edge?.target);
  if(!a||!b||a.data.shape==='pool'||b.data.shape==='pool')throw Error('Selecione uma conexão entre dois nós.');
  const unused=(items,prefix)=>{let i=1;while(items.some(n=>n.id===prefix+i))i++;return prefix+i;};
  const id=unused(g.nodes,'n'),sameLane=a.data.poolId&&a.data.poolId===b.data.poolId&&a.data.lane===b.data.lane;
  const data={shape:'rect',label:'Novo processo',...(sameLane?{poolId:a.data.poolId,lane:a.data.lane}:a.data.poolId?{poolId:a.data.poolId,lane:a.data.lane}:{})};
  const node={id,type:'shape',position:{x:(a.position.x+b.position.x)/2,y:(a.position.y+b.position.y)/2},data};
  const horizontal=['LR','RL'].includes(g.direction),reverse=['RL','BT'].includes(g.direction);
  const source=horizontal?(reverse?'left':'right'):(reverse?'top':'bottom'),target=horizontal?(reverse?'right':'left'):(reverse?'bottom':'top');
  const first={...edge,target:id,targetHandle:target};
  const second={id:unused(g.edges,'e'),source:id,target:edge.target,sourceHandle:source,targetHandle:edge.targetHandle,data:{routing:edge.data?.routing||'smart',line:edge.data?.line||'normal'}};
  return {graph:arrangeGraph({...g,nodes:[...g.nodes,node],edges:[...g.edges.map(e=>e.id===edgeId?first:e),second]}),nodeId:id};
}
