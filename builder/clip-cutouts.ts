/** Responsive subtractive contours, expressed using the native CSS polygon format. */
export type Point = [number, number];
export const CUTOUT_EDGES = ['bottom', 'left', 'top', 'right'] as const;
export type CutoutEdge = typeof CUTOUT_EDGES[number];
export type CutoutStyle = 'step' | 'bevel' | 'smooth';
export type Cutout = {
  edge: CutoutEdge; offset: number; width: number; depth: number;
  style: CutoutStyle; transition: number; radius?: number;
};
export const DEFAULT_CUTOUT: Cutout = {
  edge: 'bottom', offset: 0, width: 32, depth: 9, style: 'smooth', transition: 35, radius: 0,
};
const clamp = (v: number, min: number, max: number) =>
  Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : min;
const round = (v: number) => Math.round(v * 100) / 100;
const EPS = .025;
const eq = (a: number, b: number) => Math.abs(a-b) <= EPS;
const same = (a: Point, b: Point) => eq(a[0],b[0]) && eq(a[1],b[1]);

export function normalizeCutout(c: Cutout): Cutout {
  return {
    edge: CUTOUT_EDGES.includes(c.edge) ? c.edge : 'bottom',
    offset: clamp(c.offset,0,100), width: clamp(c.width,5,95),
    depth: clamp(c.depth,1,95),
    style: ['step','bevel','smooth'].includes(c.style) ? c.style : 'smooth',
    transition: clamp(c.transition,5,100),
    radius: clamp(c.radius ?? 0,0,100),
  };
}
function rotate([x,y]: Point, turns: number): Point {
  let p: Point = [x,y];
  for (let i=0;i<turns;i++) p = [100-p[1], p[0]];
  return p;
}

/** Offset is measured along the physical edge: left-to-right or top-to-bottom.
 * A 0/100 offset makes a corner cut; intermediate values make an edge recess.
 * Depth and width use the element's own dimensions, never the canvas zoom.
 */
export function cutoutPoints(input: Cutout): Point[] {
  const c = normalizeCutout(input);
  const reversed = c.edge === 'right' || c.edge === 'top';
  const physicalOffset = Math.round(c.offset * 100) / 100;
  const offset = reversed ? 100-physicalOffset : physicalOffset;
  const start = (100-c.width)*offset/100, end = start+c.width;
  const atLeft = start < 1e-8, atRight = end > 100-1e-8;
  const y = 100-c.depth;
  const active = Number(!atLeft)+Number(!atRight);
  const t = c.style === 'step' ? 0 : c.width*c.transition/100/active;
  const points: Point[] = [[0,0],[100,0]];
  const push = (x: number, yy: number) => {
    const p: Point = [round(x),round(yy)];
    if (!points.length || p[0] !== points.at(-1)![0] || p[1] !== points.at(-1)![1]) points.push(p);
  };
  const connect = (from: Point, to: Point) => {
    if (c.style !== 'smooth') { push(...to); return; }
    // Cubic S transition, horizontal tangents at both ends. Sampling keeps
    // native CSS polygon compatibility, including exported responsive pages.
    for (let i=1;i<=12;i++) {
      const u=i/12, inv=1-u;
      const x=from[0]+(to[0]-from[0])*u;
      const yy=from[1]*inv*inv*(1+2*u)+to[1]*u*u*(3-2*u);
      push(x,yy);
    }
  };
  if (atRight) push(100,y);
  else { push(100,100); push(end,100); connect([end,100],[end-t,y]); }
  if (atLeft) push(0,y);
  else { push(start+t,y); connect([start+t,y],[start,100]); push(0,100); }
  const contour = (c.radius ?? 0)>0 ? roundCutoutCorners(points,c,atLeft,atRight) : points;
  return contour.map(p=>rotate(p,CUTOUT_EDGES.indexOf(c.edge)).map(round) as Point);
}

/** Round the cut's junctions, not the unrelated outer corners of the layer.
 * Radius is relative to cut depth; clamp trims against adjacent segments so
 * neighboring fillets never cross. Smooth S transitions retain their shape. */
function roundCutoutCorners(points:Point[],c:Cutout,atLeft:boolean,atRight:boolean):Point[] {
  const distance=c.depth*(c.radius ?? 0)/100;
  const out:Point[]=[];
  const push=(p:Point)=>{const q:Point=[round(p[0]),round(p[1])];if(!out.length||q[0]!==out.at(-1)![0]||q[1]!==out.at(-1)![1])out.push(q);};
  for(let i=0;i<points.length;i++){
    const p=points[i],a=points[(i+points.length-1)%points.length],b=points[(i+1)%points.length];
    const outer=i<2||same(p,[0,100])||same(p,[100,100]);
    const smoothInterior=c.style==='smooth'&&!(atRight&&i===2)&&!(atLeft&&i===points.length-1);
    const l1=Math.hypot(a[0]-p[0],a[1]-p[1]),l2=Math.hypot(b[0]-p[0],b[1]-p[1]);
    const cross=(a[0]-p[0])*(b[1]-p[1])-(a[1]-p[1])*(b[0]-p[0]);
    if(outer||smoothInterior||l1<.01||l2<.01||Math.abs(cross)<1e-6){push(p);continue;}
    const trim=Math.min(distance,l1/2,l2/2);
    const start:Point=[p[0]+(a[0]-p[0])*trim/l1,p[1]+(a[1]-p[1])*trim/l1];
    const end:Point=[p[0]+(b[0]-p[0])*trim/l2,p[1]+(b[1]-p[1])*trim/l2];
    for(let j=0;j<=12;j++){
      const t=j/12,u=1-t;
      push([u*u*start[0]+2*u*t*p[0]+t*t*end[0],u*u*start[1]+2*u*t*p[1]+t*t*end[1]]);
    }
  }
  return out;
}

// A retraced zero-area walk stores the parameters in the native CSS polygon.
// No extra style or project schema is needed. The contour alone is used by
// the point editor and the conversion to freely positioned holes.
const RADIUS_MARK:Point=[-1,-1];
const STYLES:CutoutStyle[]=['step','bevel','smooth'];
export function encodeCutout(input:Cutout):Point[] {
  const c=normalizeCutout(input);
  if(!c.radius)return cutoutPoints(c);
  const q:Cutout={...c,offset:round(c.offset),width:round(c.width),depth:round(c.depth),transition:round(c.transition),radius:round(c.radius)};
  const contour=cutoutPoints(q);
  const metadata:Point[]=[RADIUS_MARK,[CUTOUT_EDGES.indexOf(q.edge),STYLES.indexOf(q.style)],[q.offset,q.width],[q.depth,q.transition],[q.radius!,0]];
  return [contour[0],...metadata,...metadata.slice(0,-1).reverse(),contour[0],...contour.slice(1)];
}
function decodeRoundedCutout(points:Point[]):Cutout|null {
  if(points.length<14||!same(points[1],RADIUS_MARK))return null;
  const [edgeIndex,styleIndex]=points[2];
  if(!Number.isInteger(edgeIndex)||!Number.isInteger(styleIndex)||!CUTOUT_EDGES[edgeIndex]||!STYLES[styleIndex])return null;
  const c=normalizeCutout({edge:CUTOUT_EDGES[edgeIndex],style:STYLES[styleIndex],offset:points[3][0],width:points[3][1],depth:points[4][0],transition:points[4][1],radius:points[5][0]});
  if(!c.radius)return null;
  const encoded=encodeCutout(c);
  return encoded.length===points.length&&encoded.every((p,i)=>same(p,points[i]))?c:null;
}

/** Recover only our canonical geometry. Arbitrarily edited polygons remain
 * ordinary polygons; never silently replace a hand-drawn contour. */
export function inferCutout(points: Point[]): Cutout | null {
  if(points[1]&&same(points[1],RADIUS_MARK))return decodeRoundedCutout(points);
  if (points.length < 4 || points.length > 32 ||
      points.some(p=>p.some(n=>!Number.isFinite(n)||n<0||n>100))) return null;
  for (const edge of CUTOUT_EDGES) {
    const turns=CUTOUT_EDGES.indexOf(edge);
    const ps=points.map(p=>rotate(p,(4-turns)%4));
    if (!same(ps[0],[0,0]) || !same(ps[1],[100,0])) continue;
    const right=same(ps[2],[100,100]), left=same(ps.at(-1)!,[0,100]);
    const end=right ? ps[3]?.[0] : 100;
    const start=left ? ps.at(-2)?.[0] : 0;
    if (end===undefined || start===undefined) continue;
    const width=end-start;
    if(width<5-EPS||width>95+EPS) continue;
    const inner=ps.slice(2).filter(p=>p[1]>EPS && p[1]<100-EPS);
    if(!inner.length)continue;
    const y=Math.min(...inner.map(p=>p[1]));
    const depth=100-y;
    const floor=inner.filter(p=>eq(p[1],y));
    const active=Number(left)+Number(right);
    if(!active)continue;
    // The 12th cubic sample lands exactly on the floor. Earlier samples
    // may round close to it for shallow cuts; try exact rounded extrema first.
    const exactFloor=inner.filter(p=>Math.abs(p[1]-y)<1e-6);
    const shifts=[right?end-Math.max(...exactFloor.map(p=>p[0])):Math.min(...exactFloor.map(p=>p[0]))-start,
      right?end-Math.max(...floor.map(p=>p[0])):Math.min(...floor.map(p=>p[0]))-start];
    const canonicalOffset=100*start/(100-width);
    const offset=edge==='right'||edge==='top'?100-canonicalOffset:canonicalOffset;
    for(const shift of shifts)for(const style of ['step','bevel','smooth'] as const) {
      const candidate=normalizeCutout({edge,offset,width,depth,style,
        transition:style==='step'?35:100*shift*active/width});
      const generated=cutoutPoints(candidate);
      if(generated.length===points.length && generated.every((p,i)=>same(p,points[i])))return candidate;
    }
  }
  return null;
}


// General subtractive clipping. The retraced bridges have zero area; evenodd
// leaves the outer rectangle visible and removes every non-overlapping ring.
export type CutRing = Point[];
/** Convert the removed part of the original edge preset, not its retained
 * contour. This keeps the appearance when moving into free placement. */
export function edgeCutoutRing(c:Cutout):CutRing {
  const turns=CUTOUT_EDGES.indexOf(c.edge);
  const p=cutoutPoints(c).map(q=>rotate(q,(4-turns)%4));
  let side=p.slice(2);
  if(same(side[0],[100,100]))side=side.slice(1);
  else side=[[100,100],...side];
  if(same(side.at(-1)!,[0,100]))side=side.slice(0,-1);
  else side=[...side,[0,100]];
  return side.map(q=>rotate(q,turns).map(round) as Point);
}
export type RingBox = {x:number;y:number;width:number;height:number};
export const MAX_RINGS=12;
export const MAX_RING_POINTS=128;
export const RECT_RING:Point[]=[[0,0],[100,0],[100,100],[0,100]];
export function ringBox(ring:CutRing):RingBox {
  const xs=ring.map(p=>p[0]),ys=ring.map(p=>p[1]);
  const x=Math.min(...xs),y=Math.min(...ys);
  return {x,y,width:Math.max(...xs)-x,height:Math.max(...ys)-y};
}
export function ellipseRing():CutRing {
  return Array.from({length:64},(_,i)=>[round(50+50*Math.cos(i*Math.PI/32)),round(50+50*Math.sin(i*Math.PI/32))]);
}
export function roundedRing(radius:number):CutRing {
  const r=clamp(radius,0,50);
  if(r===0)return RECT_RING.map(p=>[...p]);
  const centers:Point[]=[[100-r,r],[100-r,100-r],[r,100-r],[r,r]];
  return centers.flatMap(([x,y],i)=>Array.from({length:13},(_,j)=>{
    const a=(-90+i*90+j*90/12)*Math.PI/180;
    return [round(x+r*Math.cos(a)),round(y+r*Math.sin(a))] as Point;
  }));
}
export function fitRing(ring:CutRing,box:RingBox):CutRing {
  const old=ringBox(ring);
  if(old.width<=0||old.height<=0)return [];
  const width=clamp(box.width,1,10000),height=clamp(box.height,1,10000);
  const x=clamp(box.x,-10000,10000),y=clamp(box.y,-10000,10000);
  const fitted:CutRing=ring.map(p=>[round(x+(p[0]-old.x)/old.width*width),round(y+(p[1]-old.y)/old.height*height)]);
  const clean=fitted.filter((p,i)=>i===0||p[0]!==fitted[i-1][0]||p[1]!==fitted[i-1][1]);
  while(clean.length>1&&same(clean[0],clean.at(-1)!))clean.pop();
  return clean;
}
// Clip the subtractive geometry to the layer rectangle, never the editable coordinates.
function visibleRing(ring:CutRing):CutRing {
  let points=ring;
  for(const [axis,edge,sign] of [[0,0,1],[0,100,-1],[1,0,1],[1,100,-1]] as const){
    const out:CutRing=[];
    const inside=(p:Point)=>(p[axis]-edge)*sign>=0;
    for(let i=0;i<points.length;i++){
      const a=points[i],b=points[(i+1)%points.length];
      if(inside(a)!==inside(b)){
        const t=(edge-a[axis])/(b[axis]-a[axis]);
        const point:Point=[round(a[0]+(b[0]-a[0])*t),round(a[1]+(b[1]-a[1])*t)];
        point[axis]=edge;out.push(point);
      }
      if(inside(b))out.push(b);
    }
    points=out.filter((p,i)=>i===0||!same(p,out[i-1]));
    if(points.length>1&&same(points[0],points.at(-1)!))points.pop();
  }
  return points.length>=3?points:[];
}
const extended=(r:CutRing)=>r.some(p=>p.some(v=>v<0||v>100));
const MARK:Point=[-20001,-20001];
const ANCHOR:Point=[0,0];
export function validRings(rings:CutRing[]):boolean {
  if(!rings.length||rings.length>MAX_RINGS)return false;
  const boxes:RingBox[]=[];
  for(const ring of rings){
    if(ring.length<3||ring.length>MAX_RING_POINTS||ring.some(p=>p.length!==2||p.some(v=>!Number.isFinite(v)||v < -10000 || v > 20000)))return false;
    if(ring.slice(1).some(p=>same(p,ring[0])))return false;
    const raw=ringBox(ring);
    if(raw.width<1||raw.height<1||raw.width>10000||raw.height>10000)return false;
    const visible=extended(ring)?visibleRing(ring):ring;
    if(!visible.length)continue;
    const box=ringBox(visible);
    if(boxes.some(b=>box.x<round(b.x+b.width)&&round(box.x+box.width)>b.x&&box.y<round(b.y+b.height)&&round(box.y+box.height)>b.y))return false;
    boxes.push(box);
  }
  return true;
}
export function encodeRings(rings:CutRing[]):Point[] {
  if(!validRings(rings))throw Error('Recortes inválidos ou sobrepostos.');
  if(!rings.some(extended))return [...RECT_RING,ANCHOR,...rings.flatMap(r=>[...r,r[0],ANCHOR] as Point[])];
  // Raw coordinates are stored as zero-area retraced walks. The actual holes
  // are separately intersected with the rectangle. This preserves position
  // after reload even when a shape is entirely outside the layer.
  const metadata:Point[]=[MARK,[rings.length,-20001]];
  for(const ring of rings)metadata.push([ring.length,-20001],...ring);
  return [...RECT_RING,ANCHOR,...metadata,...metadata.slice(0,-1).reverse(),ANCHOR,
    ...rings.flatMap(r=>{const v=visibleRing(r);return v.length?[...v,v[0],ANCHOR]:[];})];
}
export function decodeRings(points:Point[]):CutRing[]|null {
  if(points.length<10||!RECT_RING.every((p,i)=>points[i]&&same(p,points[i]))||!same(points[4],[0,0]))return null;
  const rings:CutRing[]=[];
  let i=5;
  if(same(points[i],MARK)){
    const count=points[++i]?.[0];i++;
    if(!Number.isInteger(count)||count<1||count>MAX_RINGS)return null;
    for(let j=0;j<count;j++){
      const n=points[i++]?.[0];
      if(!Number.isInteger(n)||n<3||n>MAX_RING_POINTS||i+n>points.length)return null;
      rings.push(points.slice(i,i+n));i+=n;
    }
    if(!validRings(rings))return null;
    const canonical=encodeRings(rings);
    return canonical.length===points.length&&canonical.every((p,j)=>same(p,points[j]))?rings:null;
  }
  while(i<points.length){
    const first=points[i], ring:CutRing=[first];
    i++;
    while(i<points.length&&!same(points[i],first)){ring.push(points[i++]);}
    if(i+1>=points.length||!same(points[i+1],[0,0]))return null;
    rings.push(ring);i+=2;
  }
  return validRings(rings)?rings:null;
}
export function defaultRing(rings:CutRing[]):CutRing|null {
  for(const size of [25,15,8])for(let y=0;y<=100-size;y+=size+2)for(let x=0;x<=100-size;x+=size+2){
    const candidate=fitRing(ellipseRing(),{x,y,width:size,height:size});
    if(validRings([...rings,candidate]))return candidate;
  }
  return null;
}
