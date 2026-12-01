import test from 'node:test';
import assert from 'node:assert/strict';
import {arrangeGraph,insertOnEdge,topologyKey} from './auto-layout.mjs';
import {poolDefaults,laneRect,poolSize} from './pools.mjs';
const shape=id=>({id,type:'shape',position:{x:0,y:0},data:{shape:'rect',label:id,poolId:'pool',lane:0}});
function fixture(){const pairs=[['n1','n2'],['n2','n3'],['n3','n5'],['n5','n6'],['n6','n7'],['n7','n8'],['n8','n11'],['n11','n9'],['n9','n10'],['n10','n12'],['n12','n13'],['n13','n14'],['n14','n15'],['n14','n16'],['n16','n12'],['n15','n17'],['n17','n18'],['n18','n19'],['n11','n20']];return {direction:'TB',nodes:[{id:'pool',type:'pool',position:{x:60,y:60},data:{...poolDefaults(),shape:'pool',label:'Profissional',lanes:['Novo Cadastro','Login','Recuperar acesso']}},...[...new Set(pairs.flat())].map(shape)],edges:pairs.map(([source,target],i)=>({id:'e'+i,source,target,...(i===13?{label:'Não',data:{line:'dotted',labelColor:'red'}}:{})})),rules:[{id:'regra1',nodeId:'n2',text:'Preservar regra'}]};}
test('insert in the supplied flow preserves branches, loops, rules and identifiers',()=>{
  const original=fixture(),{graph,nodeId}=insertOnEdge(original,'e0');
  assert.equal(graph.nodes.length,original.nodes.length+1);assert.equal(graph.edges.length,original.edges.length+1);
  const get=id=>graph.nodes.find(n=>n.id===id);
  assert.ok(graph.edges.some(e=>e.source==='n1'&&e.target===nodeId));assert.ok(graph.edges.some(e=>e.source===nodeId&&e.target==='n2'));
  assert.ok(!graph.edges.some(e=>e.source==='n1'&&e.target==='n2'));
  assert.ok(get('n1').position.y<get(nodeId).position.y&&get(nodeId).position.y<get('n2').position.y);
  assert.deepEqual(graph.rules,original.rules);assert.deepEqual(graph.edges.find(e=>e.source==='n16'&&e.target==='n12'),original.edges.find(e=>e.source==='n16'&&e.target==='n12'));
  assert.equal(get(nodeId).data.poolId,'pool');assert.equal(get(nodeId).data.lane,0);
  const branch=insertOnEdge(original,'e13');assert.equal(branch.graph.edges.find(e=>e.id==='e13').label,'Não');assert.equal(branch.graph.edges.find(e=>e.id==='e13').data.labelColor,'red');
});
test('layout respects lanes, fits every node and works in four directions and both orientations',()=>{
  for(const direction of ['TB','BT','LR','RL'])for(const orientation of ['horizontal','vertical']){
    const g=fixture();g.direction=direction;g.nodes[0].data.orientation=orientation;g.nodes.at(-1).data.lane=1;
    const arranged=arrangeGraph(g),pool=arranged.nodes[0],shapes=arranged.nodes.slice(1);
    for(const n of shapes){const r=laneRect(pool,n.data.lane);assert.ok(n.position.x>=r.x&&n.position.y>=r.y);assert.ok(n.position.x+180<=r.x+r.width&&n.position.y+88<=r.y+r.height);}
    for(let i=0;i<shapes.length;i++)for(let j=i+1;j<shapes.length;j++){const a=shapes[i].position,b=shapes[j].position;assert.ok(a.x+180<=b.x||b.x+180<=a.x||a.y+88<=b.y||b.y+88<=a.y);}
    assert.ok(Number.isFinite(poolSize(pool.data).height));
  }
});
test('topology ignores text/drag edits but detects connection changes',()=>{
  const g=fixture(),key=topologyKey(g),moved=structuredClone(g);moved.nodes[1].position.x=900;moved.nodes[1].data.label='Editar texto';assert.equal(topologyKey(moved),key);
  moved.edges[0].target='n3';assert.notEqual(topologyKey(moved),key);
});
