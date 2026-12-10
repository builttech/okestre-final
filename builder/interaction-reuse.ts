import type {Connection} from './connection-config';
import {normalizeEdgeAnimation,EDGE_OVERRIDE_FIELDS,type EdgeAnimation} from './interaction-animation';
export const ANY_VARIANT='*';
export const MULTI_PREFIX='@multi:';
export const multiFrom=(ids:string[])=>MULTI_PREFIX+ids.map(encodeURIComponent).join(',');
export function fromIds(from:string):string[]{
 if(!from.startsWith(MULTI_PREFIX))return [from];
 try{return [...new Set(from.slice(MULTI_PREFIX.length).split(',').filter(Boolean).map(decodeURIComponent))];}catch{return [];}
}
export const fromMatches=(from:string,current:string,to:string)=>from===ANY_VARIANT?current!==to:fromIds(from).includes(current);
export const connectionKey=(c:Connection)=>[c.from,c.to,c.trigger,c.sourceNode??''].map(encodeURIComponent).join('|');
export function resolveConnectionAnimation(animation:EdgeAnimation|undefined,connections:Connection[]):EdgeAnimation|undefined{
 if(!animation?.reuse)return animation;
 const source=connections.find(c=>connectionKey(c)===animation.reuse&&c.animation&&!c.animation.reuse)?.animation;
 if(!source){const {reuse,override,overrideFields,...fallback}=animation;return normalizeEdgeAnimation(fallback);}
 const result={...source};
 if(animation.override)for(const k of animation.overrideFields??[])if(EDGE_OVERRIDE_FIELDS.includes(k))(result as any)[k]=(animation as any)[k];
 return normalizeEdgeAnimation(result);
}
// Specific rules always win, followed by selected origins, then the global fallback.
export function effectiveConnections(connections:Connection[],variants:string[]):Connection[]{
 const expanded:Connection[]=[];
 const ordered=[...connections].sort((a,b)=>rank(a.from)-rank(b.from));
 const owns=(a:Connection,b:Connection)=>a.from===b.from&&a.trigger===b.trigger&&(a.sourceNode??'')===(b.sourceNode??'');
 for(const c of ordered){
  const animation=resolveConnectionAnimation(c.animation,connections);
  const from=c.from.startsWith(MULTI_PREFIX)?fromIds(c.from).filter(v=>variants.includes(v)&&v!==c.to):[c.from];
  for(const id of from){
   const edge={...c,from:id,animation};
   // Preserve existing legacy exact rules as authored; do not overwrite them with a group.
   if(rank(c.from)===0||!expanded.some(x=>owns(x,edge)))expanded.push(edge);
  }
 }
 return expanded;
}
function rank(from:string){return from===ANY_VARIANT?2:from.startsWith(MULTI_PREFIX)?1:0;}
export function remapAnimationReferences(connections:Connection[],old:Connection,next:Connection):Connection[]{
 const a=connectionKey(old),b=connectionKey(next);
 return a===b?connections:connections.map(c=>c.animation?.reuse===a?{...c,animation:{...c.animation,reuse:b}}:c);
}
