import {laneRect,poolSize} from './pools.mjs';
const vectors={top:[0,-1],right:[1,0],bottom:[0,1],left:[-1,0]};
export function intersects(a,b,r) {
  return a.x===b.x ? a.x>r.x&&a.x<r.x+r.width&&Math.max(a.y,b.y)>r.y&&Math.min(a.y,b.y)<r.y+r.height
    : a.y>r.y&&a.y<r.y+r.height&&Math.max(a.x,b.x)>r.x&&Math.min(a.x,b.x)<r.x+r.width;
}
class Heap {
  items=[];
  push(item){const a=this.items;a.push(item);let i=a.length-1;while(i){const p=(i-1)>>1;if(a[p].f<=item.f)break;a[i]=a[p];i=p;}a[i]=item;}
  pop(){const a=this.items,first=a[0],last=a.pop();if(a.length){let i=0;while(i*2+1<a.length){let j=i*2+1;if(j+1<a.length&&a[j+1].f<a[j].f)j++;if(a[j].f>=last.f)break;a[i]=a[j];i=j;}a[i]=last;}return first;}
}
// Rectilinear A*: obstacle clearance, protected headers and lane-aware corridors.
// Returns null when no safe route exists, instead of drawing through an obstacle.
export function smartPath(props) {
  const nodes=props.data?.nodes||[], source=nodes.find(n=>n.id===props.source), target=nodes.find(n=>n.id===props.target);
  const start={x:props.sourceX,y:props.sourceY},end={x:props.targetX,y:props.targetY};
  const sv=vectors[props.sourcePosition]||vectors.right,tv=vectors[props.targetPosition]||vectors.left;
  const a={x:start.x+sv[0]*24,y:start.y+sv[1]*24},b={x:end.x+tv[0]*24,y:end.y+tv[1]*24};
  const obstacles=nodes.map(n=>{
    if(n.data.shape==='pool'){
      const size=poolSize(n.data);
      if(source?.data.poolId!==n.id&&target?.data.poolId!==n.id)return {id:n.id,x:n.position.x-4,y:n.position.y-4,width:size.width+8,height:size.height+8};
      return {id:n.id,x:n.position.x-2,y:n.position.y-2,width:n.data.orientation==='vertical'?size.width+4:84,height:n.data.orientation==='vertical'?84:size.height+4};
    }
    return {id:n.id,x:n.position.x-10,y:n.position.y-10,width:200,height:108};
  });
  let bounds;
  if(source?.data.poolId&&source.data.poolId===target?.data.poolId){
    const pool=nodes.find(n=>n.id===source.data.poolId);
    if(pool){const first=laneRect(pool,Math.min(source.data.lane,target.data.lane)),last=laneRect(pool,Math.max(source.data.lane,target.data.lane));bounds={x:first.x+4,y:first.y+4,width:last.x+last.width-first.x-8,height:last.y+last.height-first.y-8};}
  }
  const within=p=>!bounds||(p.x>=bounds.x&&p.x<=bounds.x+bounds.width&&p.y>=bounds.y&&p.y<=bounds.y+bounds.height);
  if(!within(a)||!within(b)||obstacles.some(r=>r.id!==props.source&&intersects(start,a,r))||obstacles.some(r=>r.id!==props.target&&intersects(b,end,r)))return null;
  let minX=bounds?.x??Math.min(a.x,b.x,...obstacles.map(r=>r.x))-60;
  let minY=bounds?.y??Math.min(a.y,b.y,...obstacles.map(r=>r.y))-60;
  let maxX=bounds?bounds.x+bounds.width:Math.max(a.x,b.x,...obstacles.map(r=>r.x+r.width))+60;
  let maxY=bounds?bounds.y+bounds.height:Math.max(a.y,b.y,...obstacles.map(r=>r.y+r.height))+60;
  const step=Math.max(24,Math.ceil(Math.sqrt((maxX-minX)*(maxY-minY)/18000)));
  const axis=(min,max,extra)=>{const values=[min,max,...extra];for(let v=min;v<max;v+=step)values.push(v);return [...new Set(values.filter(v=>v>=min&&v<=max))].sort((a,b)=>a-b);};
  const xs=axis(minX,maxX,[a.x,b.x]),ys=axis(minY,maxY,[a.y,b.y]);
  const nx=xs.length,ny=ys.length,index=(x,y)=>y*nx+x;
  const startIndex=index(xs.indexOf(a.x),ys.indexOf(a.y)),endIndex=index(xs.indexOf(b.x),ys.indexOf(b.y));
  const point=i=>({x:xs[i%nx],y:ys[Math.floor(i/nx)]});
  const blocked=new Map(),clear=(i,j)=>{const key=Math.min(i,j)+':'+Math.max(i,j);if(!blocked.has(key))blocked.set(key,!obstacles.some(r=>intersects(point(i),point(j),r)));return blocked.get(key);};
  // Penalize crossing unrelated lane separators; all crossings are perpendicular.
  const boundaries=[];
  for(const p of nodes.filter(n=>n.data.shape==='pool'))for(let i=1;i<p.data.lanes.length;i++){
    const r=laneRect(p,i);boundaries.push(p.data.orientation==='vertical'?{axis:'x',value:r.x,lo:r.y,hi:r.y+r.height}:{axis:'y',value:r.y,lo:r.x,hi:r.x+r.width});
  }
  const crossingCost=(p,q)=>boundaries.reduce((cost,r)=>{
    const other=r.axis==='x'?'y':'x';
    if(p[r.axis]===q[r.axis]&&Math.abs(p[r.axis]-r.value)<4&&Math.max(p[other],q[other])>r.lo&&Math.min(p[other],q[other])<r.hi)return cost+1000;
    return cost+(Math.min(p[r.axis],q[r.axis])<r.value&&Math.max(p[r.axis],q[r.axis])>=r.value&&p[other]>=r.lo&&p[other]<=r.hi?40:0);
  },0);
  const heap=new Heap(),dist=new Map(),previous=new Map();
  const initial=startIndex*3;dist.set(initial,0);heap.push({key:initial,f:0,cost:0});let found=null,visited=0;
  while(heap.items.length&&visited++<60000){
    const cur=heap.pop();if(cur.cost!==dist.get(cur.key))continue;
    const i=Math.floor(cur.key/3),dir=cur.key%3;if(i===endIndex){found=cur.key;break;}
    const x=i%nx,y=Math.floor(i/nx),p=point(i);
    for(const [dx,dy,direction] of [[1,0,1],[-1,0,1],[0,1,2],[0,-1,2]]){
      if(x+dx<0||x+dx>=nx||y+dy<0||y+dy>=ny)continue;
      const j=index(x+dx,y+dy);if(!clear(i,j))continue;
      const q=point(j),cost=cur.cost+Math.abs(p.x-q.x)+Math.abs(p.y-q.y)+(dir&&dir!==direction?24:0)+crossingCost(p,q),key=j*3+direction;
      if(cost>=(dist.get(key)??Infinity))continue;
      dist.set(key,cost);previous.set(key,cur.key);heap.push({key,cost,f:cost+Math.abs(q.x-b.x)+Math.abs(q.y-b.y)});
    }
  }
  if(found===null)return null;
  const points=[];for(let k=found;k!==undefined;k=previous.get(k))points.push(point(Math.floor(k/3)));points.reverse();points.unshift(start);points.push(end);
  const simple=points.filter((p,i)=>!i||i===points.length-1||!((points[i-1].x===p.x&&points[i+1].x===p.x)||(points[i-1].y===p.y&&points[i+1].y===p.y)));
  let total=0;for(let i=1;i<simple.length;i++)total+=Math.abs(simple[i].x-simple[i-1].x)+Math.abs(simple[i].y-simple[i-1].y);
  let remaining=total/2,label=start;for(let i=1;i<simple.length;i++){const p=simple[i-1],q=simple[i],len=Math.abs(q.x-p.x)+Math.abs(q.y-p.y);if(remaining<=len){const t=len?remaining/len:0;label={x:p.x+(q.x-p.x)*t,y:p.y+(q.y-p.y)*t};break;}remaining-=len;}
  return [simple.map((p,i)=>(i?'L':'M')+p.x+','+p.y).join(' '),label.x,label.y];
}
