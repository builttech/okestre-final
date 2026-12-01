export const poolDefaults = (data = {}) => ({
  orientation: data.orientation === 'vertical' ? 'vertical' : 'horizontal',
  lanes: Array.isArray(data.lanes) && data.lanes.length > 0 && data.lanes.length <= 12 && data.lanes.every(x => typeof x === 'string' && x.length <= 100) ? [...data.lanes] : ['Vendas', 'Compras', 'Financeiro'],
  width: Number.isFinite(data.width) ? Math.max(400, data.width) : 900,
  laneHeight: Number.isFinite(data.laneHeight) ? Math.max(120, data.laneHeight) : 180,
});
export const poolSize = data => data.orientation === 'vertical'
  ? {width: data.lanes.length * Math.max(220,data.laneHeight), height:data.width}
  : {width: data.width, height: data.lanes.length * data.laneHeight};
export function laneRect(pool, lane) {
  const {x,y}=pool.position, d=pool.data;
  return d.orientation === 'vertical'
    ? {x:x+lane*Math.max(220,d.laneHeight),y:y+80,width:Math.max(220,d.laneHeight),height:d.width-80}
    : {x:x+80,y:y+lane*d.laneHeight,width:d.width-80,height:d.laneHeight};
}
export function assignLane(node,pool,lane) {
  if(!pool)return {...node,data:{...node.data,poolId:undefined,lane:undefined}};
  const r=laneRect(pool,lane);
  return {...node,position:{x:Math.max(r.x+12,Math.min(node.position.x,r.x+r.width-192)),y:Math.max(r.y+12,Math.min(node.position.y,r.y+r.height-100))},data:{...node.data,poolId:pool.id,lane}};
}
export function updatePool(nodes,id,data) {
  const old=nodes.find(n=>n.id===id), pool={...old,data:{...old.data,...data}};
  return nodes.map(n=>{
    if(n.id===id)return pool;
    if(n.data.poolId!==id)return n;
    if(n.data.lane>=pool.data.lanes.length)return assignLane(n,null);
    const a=laneRect(old,n.data.lane), b=laneRect(pool,n.data.lane);
    const rotated=(old.data.orientation||'horizontal')!==(pool.data.orientation||'horizontal');
    const px=(n.position.x-a.x-12)/Math.max(1,a.width-204), py=(n.position.y-a.y-12)/Math.max(1,a.height-112);
    const position=rotated?{x:b.x+12+py*(b.width-204),y:b.y+12+px*(b.height-112)}:{x:n.position.x+b.x-a.x,y:n.position.y+b.y-a.y};
    return assignLane({...n,position},pool,n.data.lane);
  });
}
export function attachToPool(node, nodes) {
  if (node.data.shape === 'pool') return node;
  const cx=node.position.x+90,cy=node.position.y+44;
  for(const pool of [...nodes].reverse().filter(p=>p.data.shape==='pool')) {
    for(let lane=0;lane<pool.data.lanes.length;lane++) {
      const r=laneRect(pool,lane);
      if(cx>=r.x&&cx<=r.x+r.width&&cy>=r.y&&cy<=r.y+r.height)return assignLane(node,pool,lane);
    }
  }
  return assignLane(node,null);
}
export function movePoolChildren(before, after) {
  const moves = new Map(after.filter(n => n.data.shape === 'pool').map(n => {
    const old = before.find(p => p.id === n.id) || n;
    return [n.id, {x: n.position.x - old.position.x, y: n.position.y - old.position.y}];
  }));
  return after.map(n => {
    // Older documents can contain unassigned activities already inside a lane.
    const member=n.data.shape!=='pool'&&!n.data.poolId?attachToPool(before.find(p=>p.id===n.id)||n,before):n;
    const delta = moves.get(member.data.poolId);
    return delta && (delta.x || delta.y) ? {...n,data:member.data, position: {x: n.position.x + delta.x, y: n.position.y + delta.y}} : n;
  });
}
export function poolGroups(graph, quote) {
  if (!Array.isArray(graph?.nodes) || graph.nodes.length > 300) throw Error('Metadados de piscinas inválidos.');
  const pools = graph.nodes.filter(n => n.data?.shape === 'pool');
  if (!pools.length) return '';
  const metadata = {nodes: graph.nodes.map(n => n.data.shape === 'pool' ? {id:n.id,type:'pool',zIndex:-1,position:n.position,data:n.data} : {id:n.id,position:n.position,data:{poolId:n.data.poolId,lane:n.data.lane}})};
  const ids = new Set(graph.nodes.map(n => n.id));
  let groups = '';
  for (const pool of pools) {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(pool.id) || !Array.isArray(pool.data.lanes) || pool.data.lanes.length > 12) throw Error('Piscina inválida.');
    groups += `subgraph ${pool.id}["${quote(pool.data.label)}"]\n`;
    pool.data.lanes.forEach((label, index) => {
      let id = `${pool.id}_lane_${index}`;
      while (ids.has(id)) id += '_';
      ids.add(id);
      groups += `subgraph ${id}["${quote(label)}"]\n`;
      groups += graph.nodes.filter(n => n.data.poolId === pool.id && n.data.lane === index).map(n => `    ${n.id}\n`).join('');
      groups += 'end\n';
    });
    groups += 'end\n';
  }
  return '%% okestre-pools ' + JSON.stringify(metadata) + '\n' + groups;
}
export function restorePools(graph, metadata) {
  if (!metadata) return graph;
  const nodes = graph.nodes.map(n => {
    const saved = metadata.nodes.find(x => x.id === n.id);
    return saved ? {...n, position:saved.position, data:{...n.data,poolId:saved.data.poolId,lane:saved.data.lane}} : n;
  });
  for (const pool of metadata.nodes.filter(n => n.data.shape === 'pool')) nodes.push({...pool,type:'pool',zIndex:-1});
  for (const n of nodes) if (n.data.poolId) {
    const pool = nodes.find(p => p.id === n.data.poolId && p.data.shape === 'pool');
    if (!pool || !Number.isInteger(n.data.lane) || n.data.lane < 0 || n.data.lane >= pool.data.lanes.length) throw Error('Raia inválida.');
  }
  return {...graph,nodes};
}
export function poolSvg(node, xml) {
  const {width,height} = poolSize(node.data), {x,y} = node.position;
  const fill = /^#[0-9a-f]{6}$/i.test(node.data.fill) ? node.data.fill : '#f8fafc';
  const border = /^#[0-9a-f]{6}$/i.test(node.data.border) ? node.data.border : '#64748b';
  if(node.data.orientation==='vertical')return `<g transform="translate(${x},${y})"><rect width="${width}" height="${height}" fill="${fill}" stroke="${border}"/><path d="M0 40H${width} M0 80H${width}" stroke="${border}"/><text x="${width/2}" y="25" text-anchor="middle" fill="${border}" font-size="14">${xml(node.data.label)}</text>${node.data.lanes.map((label,i)=>`<path d="M${i*Math.max(220,node.data.laneHeight)} 40V${height}" stroke="${border}"/><text x="${(i+.5)*Math.max(220,node.data.laneHeight)}" y="65" text-anchor="middle" fill="${border}" font-size="12">${xml(label)}</text>`).join('')}</g>`;
  return `<g transform="translate(${x},${y})"><rect width="${width}" height="${height}" fill="${fill}" stroke="${border}"/><path d="M40 0V${height} M80 0V${height}" stroke="${border}"/><text transform="translate(25,${height/2}) rotate(-90)" text-anchor="middle" fill="${border}" font-size="14">${xml(node.data.label)}</text>${node.data.lanes.map((label,i)=>`<path d="M40 ${i*node.data.laneHeight}H${width}" stroke="${border}"/><text transform="translate(65,${(i+.5)*node.data.laneHeight}) rotate(-90)" text-anchor="middle" fill="${border}" font-size="12">${xml(label)}</text>`).join('')}</g>`;
}
