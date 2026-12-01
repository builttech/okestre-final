import test from 'node:test';
import assert from 'node:assert/strict';
import {poolDefaults,poolSize,laneRect,assignLane,attachToPool,movePoolChildren,updatePool,poolGroups,restorePools} from './pools.mjs';
import {smartPath,intersects} from './routing.mjs';
const pool={id:'p',position:{x:0,y:0},type:'pool',data:{shape:'pool',label:'Compras',...poolDefaults()}};
const node=(id,x,y)=>({id,type:'shape',position:{x,y},data:{shape:'rect',label:id}});
test('partial overlap snaps to lane; moving legacy and assigned members preserves offsets',()=>{
  const a=attachToPool(node('a',80,155),[pool]);
  assert.equal(a.data.lane,1);assert.equal(a.position.y,192);
  const moved=movePoolChildren([pool,a,node('legacy',300,30)],[{...pool,position:{x:100,y:70}},a,node('legacy',300,30)]);
  assert.equal(moved[1].position.y,a.position.y+70);assert.equal(moved[2].position.x,400);assert.equal(moved[2].data.poolId,'p');
  assert.equal(attachToPool(node('outside',920,30),[pool]).data.poolId,undefined);
});
test('orientation preserves membership and contains members; removed lanes detach safely',()=>{
  const a=assignLane(node('a',350,390),pool,2);
  const vertical=updatePool([pool,a],'p',{orientation:'vertical'}),r=laneRect(vertical[0],2);
  assert.equal(vertical[1].data.lane,2);assert.ok(vertical[1].position.x>=r.x&&vertical[1].position.x+180<=r.x+r.width);
  assert.equal(poolSize(vertical[0].data).height,900);
  const restored=restorePools({nodes:[node('a',0,0)],edges:[]},JSON.parse(poolGroups({nodes:vertical},x=>x).split('\n')[0].slice('%% okestre-pools '.length)));
  assert.equal(restored.nodes.find(n=>n.id==='p').data.orientation,'vertical');
  assert.equal(updatePool(vertical,'p',{lanes:['Vendas']})[1].data.poolId,undefined);
});
const points=path=>path.match(/[ML][^ML ]+/g).map(s=>{const [x,y]=s.slice(1).split(',').map(Number);return {x,y};});
test('smart route avoids an intervening node and recomputes after movement',()=>{
  const a=node('a',0,0),b=node('b',600,0),c=node('c',300,-10);
  const props={source:'a',target:'b',sourceX:180,sourceY:44,targetX:600,targetY:44,sourcePosition:'right',targetPosition:'left',data:{nodes:[a,b,c]}};
  const route=smartPath(props);assert.ok(route);
  const ps=points(route[0]),obstacle={x:290,y:-20,width:200,height:108};
  for(let i=1;i<ps.length;i++){assert.ok(ps[i-1].x===ps[i].x||ps[i-1].y===ps[i].y);assert.equal(intersects(ps[i-1],ps[i],obstacle),false);}
  const moved=smartPath({...props,data:{nodes:[a,b,{...c,position:{x:300,y:250}}]}});
  assert.notEqual(moved[0],route[0]);
});
test('same-lane connections stay inside lane and cross-lane paths avoid headers',()=>{
  const a=assignLane(node('a',120,25),pool,0),b=assignLane(node('b',650,25),pool,0),c=node('c',380,25);
  const route=smartPath({source:'a',target:'b',sourceX:300,sourceY:69,targetX:650,targetY:69,sourcePosition:'right',targetPosition:'left',data:{nodes:[pool,a,b,c]}});
  assert.ok(route);for(const p of points(route[0]))assert.ok(p.x>=84&&p.x<=896&&p.y>=4&&p.y<=176);
  const target=assignLane(node('b',650,390),pool,2);
  const crossing=smartPath({source:'a',target:'b',sourceX:300,sourceY:69,targetX:650,targetY:434,sourcePosition:'right',targetPosition:'left',data:{nodes:[pool,a,target]}});
  assert.ok(crossing);for(const p of points(crossing[0]))assert.ok(p.x>=84);
});
test('blocked endpoint reports no safe route',()=>{
  assert.equal(smartPath({source:'a',target:'b',sourceX:180,sourceY:44,targetX:600,targetY:44,sourcePosition:'right',targetPosition:'left',data:{nodes:[node('a',0,0),node('b',600,0),node('block',185,0)]}}),null);
});
