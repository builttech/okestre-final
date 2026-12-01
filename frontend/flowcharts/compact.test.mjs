import test from 'node:test';
import assert from 'node:assert/strict';
import {compactSource,extractGroups,mergeEditor} from './compact.mjs';
import {poolDefaults} from './pools.mjs';
const pool={id:'n4',type:'pool',position:{x:300,y:200},data:{...poolDefaults(),shape:'pool',label:'Piscina',orientation:'vertical',lanes:['Login','Cadastro']}};
const member={id:'n1',type:'shape',position:{x:320,y:300},data:{shape:'rect',label:'Entrar',poolId:'n4',lane:0}};
const graph={direction:'TB',nodes:[pool,member],edges:[]};
const declare=n=>`${n.id}["${n.data.label}"]`;
test('compact Mermaid contains nested declarations without metadata or duplicate nodes',()=>{
  const text=compactSource(graph,x=>x,declare);
  assert.ok(text.includes('subgraph r1["Login"]'));assert.equal(text.match(/n1\[/g).length,1);assert.ok(!text.includes('%%'));assert.ok(!text.includes('position'));
  const groups=extractGroups(text,x=>x,graph);
  const restored=mergeEditor({direction:'TB',nodes:[{...member,position:{x:0,y:0},data:{shape:'rect',label:'Entrar editado'}}],edges:[]},groups,graph);
  assert.deepEqual(restored.nodes[0].position,member.position);assert.equal(restored.nodes[0].data.label,'Entrar editado');assert.equal(restored.nodes[1].data.orientation,'vertical');
});
test('clean file imports pool structure and empty lanes without a sidecar',()=>{
  const groups=extractGroups(compactSource(graph,x=>x,declare),x=>x);
  const restored=mergeEditor({direction:'TB',nodes:[{...member,data:{shape:'rect',label:'Entrar'}}],edges:[]},groups);
  assert.equal(restored.nodes[0].data.poolId,'n4');assert.equal(restored.nodes[0].data.lane,0);assert.deepEqual(restored.nodes[1].data.lanes,['Login','Cadastro']);
  assert.ok(restored.nodes[0].position.x>=restored.nodes[1].position.x+80);
});
test('moving a node between code groups changes membership; ambiguous groups are rejected',()=>{
  const text='flowchart TB\nsubgraph n4["Piscina"]\nsubgraph r1["Login"]\nend\nsubgraph r2["Cadastro"]\nn1["Entrar"]\nend\nend';
  const restored=mergeEditor({direction:'TB',nodes:[member],edges:[]},extractGroups(text,x=>x,graph),graph);
  assert.equal(restored.nodes[0].data.lane,1);
  assert.throws(()=>extractGroups(text.replace('subgraph r2','subgraph r1'),x=>x));
  assert.throws(()=>extractGroups(text.replace(/end$/,''),x=>x));
});
