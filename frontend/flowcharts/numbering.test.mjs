import test from 'node:test';
import assert from 'node:assert/strict';
import {numberGraph,restoreIdentities} from './numbering.mjs';
const node=(id,label=id)=>({id,type:'shape',position:{x:0,y:0},data:{shape:'rect',label,poolId:'n4',lane:0}});
function fixture(){return {direction:'TB',nodes:[node('n1','Início'),node('n2','Etapa anterior'),node('n3','Fim'),{id:'n4',type:'pool',position:{x:0,y:0},data:{shape:'pool',label:'Piscina',lanes:['Cadastro']}},node('n22','Nova etapa')],edges:[{id:'e1',source:'n1',target:'n22'},{id:'e2',source:'n2',target:'n3'},{id:'e22',source:'n22',target:'n2'}],rules:[{id:'regra1',nodeId:'n2',title:'Regra existente',text:'Não perder o vínculo'}]};}
test('inserting the 22nd node after the start numbers it n2 without gaps or pool collisions',()=>{
  const g=fixture(),n=numberGraph(g);
  assert.equal(n.mapping.get('n22'),'n2');assert.equal(n.mapping.get('n2'),'n3');assert.equal(n.mapping.get('n3'),'n4');assert.equal(n.mapping.get('n4'),'p1');
  assert.deepEqual(n.graph.nodes.filter(n=>n.data.shape!=='pool').map(n=>n.id),['n1','n2','n3','n4']);
  assert.deepEqual(n.graph.edges.map(e=>[e.source,e.target]),[['n1','n2'],['n2','n3'],['n3','n4']]);
  assert.equal(n.graph.rules[0].nodeId,'n3');assert.equal(g.rules[0].nodeId,'n2');
  assert.equal(n.graph.nodes.find(n=>n.id==='n2').data.poolId,'p1');
});
test('editing numbered code restores identities, rule references and positions',()=>{
  const g=fixture(),numbered=numberGraph(g),parsed=structuredClone(numbered.graph);
  parsed.nodes.find(n=>n.id==='n2').data.label='Editada';
  const restored=restoreIdentities(parsed,numbered,g);
  assert.equal(restored.nodes.find(n=>n.id==='n22').data.label,'Editada');assert.equal(restored.rules[0].nodeId,'n2');
  assert.deepEqual(restored.edges.map(e=>[e.source,e.target]),[['n1','n22'],['n22','n2'],['n2','n3']]);
  assert.equal(new Set(restored.nodes.map(n=>n.id)).size,restored.nodes.length);
});
test('branches, merges and return loops produce deterministic complete numbering',()=>{
  const g=fixture();g.nodes.push(node('n8'));g.edges.push({id:'branch',source:'n22',target:'n8',label:'Não'},{id:'merge',source:'n8',target:'n2'},{id:'loop',source:'n3',target:'n22'});
  const a=numberGraph(g),b=numberGraph(g);
  assert.deepEqual([...a.mapping],[...b.mapping]);assert.equal(a.graph.nodes.length,g.nodes.length);assert.equal(a.graph.edges.length,g.edges.length);
  assert.ok(Number(a.mapping.get('n8').slice(1))<Number(a.mapping.get('n2').slice(1)));
});
test('a disconnected node comes after the connected flow; adding a new start renumbers the old start',()=>{
  const g=fixture();g.nodes.unshift(node('n99'));assert.equal(numberGraph(g).mapping.get('n99'),'n5');
  g.edges.push({id:'newstart',source:'n99',target:'n1'});assert.equal(numberGraph(g).mapping.get('n99'),'n1');assert.equal(numberGraph(g).mapping.get('n1'),'n2');
});
