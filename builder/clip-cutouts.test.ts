import {describe,it,expect} from 'vitest';
import {CUTOUT_EDGES, DEFAULT_CUTOUT, cutoutPoints, inferCutout, type Cutout} from './okestre-clip-cutouts';
import {formatClipPath, parseClipPath, createDefaultClipPath,presetToPoints} from './clippath-utils';

function area(points:number[][]){
  return Math.abs(points.reduce((sum,p,i)=>{const q=points[(i+1)%points.length];return sum+p[0]*q[1]-p[1]*q[0];},0))/2;
}
describe('localized subtractive clips',()=>{
  for(const edge of CUTOUT_EDGES)for(const offset of [0,25,50,100])for(const style of ['step','bevel','smooth'] as const){
    it(`${edge} / ${offset} / ${style}: responsive contour and native CSS round trip`,()=>{
      const value:Cutout={...DEFAULT_CUTOUT,edge,offset,style};
      const points=cutoutPoints(value);
      expect(points.every(p=>p.every(n=>n>=0&&n<=100))).toBe(true);
      expect(area(points)).toBeLessThan(10000);
      expect(area(points)).toBeGreaterThan(9600);
      const css=formatClipPath({...createDefaultClipPath('polygon'),points:presetToPoints(points)});
      const parsed=parseClipPath(css)!;
      const restored=inferCutout(parsed.points.map(([x,y])=>[x.v,y.v]));
      expect(restored).not.toBeNull();
      expect(restored?.edge).toBe(edge);
      expect(restored?.style).toBe(style);
      expect(restored?.offset).toBeCloseTo(offset,0);
      expect(restored?.depth).toBeCloseTo(value.depth,1);
      expect(restored?.width).toBeCloseTo(value.width,1);
      expect(cutoutPoints(restored!)).toEqual(points);
    });
  }
  it('uses physical edge directions',()=>{
    expect(cutoutPoints({...DEFAULT_CUTOUT,edge:'left',offset:0,style:'step'})).toContainEqual([9,0]);
    expect(cutoutPoints({...DEFAULT_CUTOUT,edge:'right',offset:0,style:'step'})).toContainEqual([91,0]);
    expect(cutoutPoints({...DEFAULT_CUTOUT,edge:'top',offset:0,style:'step'})).toContainEqual([0,9]);
  });
  it('leaves arbitrary polygons and edited vertices untouched',()=>{
    expect(inferCutout([[50,0],[0,100],[100,100]])).toBeNull();
    const p=cutoutPoints(DEFAULT_CUTOUT);p[4]=[p[4][0]+2,p[4][1]];
    expect(inferCutout(p)).toBeNull();
  });
  it('bounds invalid input',()=>{
    const p=cutoutPoints({...DEFAULT_CUTOUT,width:NaN,depth:999,offset:-200,transition:Infinity});
    expect(p.every(q=>q.every(n=>Number.isFinite(n)&&n>=0&&n<=100))).toBe(true);
  });
});

import {ellipseRing,roundedRing,fitRing,encodeRings,decodeRings,validRings,defaultRing} from './okestre-clip-cutouts';
import {CLIPPATH_PRESETS} from './clippath-utils';
describe('general shape subtraction',()=>{
  for(const preset of CLIPPATH_PRESETS)it('subtracts '+preset.name,()=>{
    const ring=fitRing(preset.points,{x:10,y:15,width:30,height:35});
    expect(validRings([ring])).toBe(true);
    const points=encodeRings([ring]);
    const css=formatClipPath({...createDefaultClipPath(),fillRule:'evenodd',points:presetToPoints(points)});
    expect(css.startsWith('polygon(evenodd,')).toBe(true);
    const parsed=parseClipPath(css)!;
    expect(parsed.fillRule).toBe('evenodd');
    expect(decodeRings(parsed.points.map(([x,y])=>[x.v,y.v]))).toEqual([ring]);
    expect(formatClipPath(parsed)).toBe(css);
  });
  it('persists independent curved and corner cutouts',()=>{
    const rings=[fitRing(ellipseRing(),{x:0,y:0,width:25,height:30}),fitRing(roundedRing(20),{x:75,y:75,width:25,height:25})];
    expect(decodeRings(encodeRings(rings))).toEqual(rings);
    expect(defaultRing(rings)).not.toBeNull();
    expect(validRings([...rings,rings[0]])).toBe(false);
    expect(()=>encodeRings([...rings,rings[0]])).toThrow();
  });
  it('does not interpret a normal polygon as inverse geometry',()=>{
    expect(decodeRings([[0,0],[100,0],[100,100],[0,100]])).toBeNull();
    expect(formatClipPath(parseClipPath('polygon(evenodd, 0% 0%, 100% 0%, 50% 100%)')!)).toBe('polygon(evenodd, 0% 0%, 100% 0%, 50% 100%)');
  });
});

import {edgeCutoutRing,ringBox} from './okestre-clip-cutouts';
describe('unrestricted relative positioning',()=>{
  for(const edge of CUTOUT_EDGES)for(const offset of [0,50,100])for(const style of ['step','bevel','smooth'] as const){
    it('preserves edge appearance '+edge+' '+offset+' '+style,()=>{
      const c={...DEFAULT_CUTOUT,edge,offset,style};
      const ring=edgeCutoutRing(c);
      expect(validRings([ring])).toBe(true);
      expect(area(ring)+area(cutoutPoints(c))).toBeCloseTo(10000,0);
    });
  }
  it('keeps signed X/Y and large sizes on CSS roundtrip',()=>{
    for(const box of [{x:-20,y:-15,width:40,height:50},{x:120,y:140,width:50,height:40},{x:70,y:-30,width:160,height:60}]){
      const ring=fitRing(ellipseRing(),box);
      expect(ringBox(ring)).toEqual(box);
      const points=encodeRings([ring]);
      const css=formatClipPath({...createDefaultClipPath(),fillRule:'evenodd',points:presetToPoints(points)});
      const parsed=parseClipPath(css)!;
      expect(decodeRings(parsed.points.map(([x,y])=>[x.v,y.v]))).toEqual([ring]);
    }
  });
});

import {encodeCutout} from './okestre-clip-cutouts';
describe('edge fillets',()=>{
  for(const edge of CUTOUT_EDGES)for(const offset of [0,50,100])for(const style of ['step','bevel','smooth'] as const){
    it('rounds and persists '+edge+' '+offset+' '+style,()=>{
      const c:Cutout={...DEFAULT_CUTOUT,edge,offset,style,radius:40};
      const contour=cutoutPoints(c);
      if(style!=='smooth'||offset!==50)expect(contour).not.toEqual(cutoutPoints({...c,radius:0}));
      expect(contour.every(p=>p.every(v=>v>=0&&v<=100))).toBe(true);
      const encoded=encodeCutout(c);
      expect(area(encoded)).toBeCloseTo(area(contour),6);
      const css=formatClipPath({...createDefaultClipPath(),points:presetToPoints(encoded)});
      const parsed=parseClipPath(css)!;
      const restored=inferCutout(parsed.points.map(([x,y])=>[x.v,y.v]));
      expect(restored).toEqual(c);
      expect(encodeCutout(restored!)).toEqual(encoded);
      expect(area(edgeCutoutRing(c))+area(contour)).toBeCloseTo(10000,0);
    });
  }
  it('retains the legacy contour when radius is zero',()=>{
    expect(encodeCutout(DEFAULT_CUTOUT)).toEqual(cutoutPoints(DEFAULT_CUTOUT));
    expect(inferCutout(encodeCutout(DEFAULT_CUTOUT))?.radius).toBe(0);
  });
  it('rejects modified encoded geometry',()=>{
    const p=encodeCutout({...DEFAULT_CUTOUT,radius:50});
    p[p.length-1]=[40,40];
    expect(inferCutout(p)).toBeNull();
  });
});
