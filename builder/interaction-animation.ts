import type { Transition } from 'framer-motion';
import { TEXT_ANIM_PRESETS, type TextAnimConfig } from '@/editor/tools/AnimationTool/motion/text-anim-presets';
export const EDGE_TEXT_PRESETS=TEXT_ANIM_PRESETS.filter(p=>p.name!=='None');
export type EdgeTextSplit=TextAnimConfig['animationType'];

export const EDGE_PRESETS = [
 ['inherit','Inherit (Styles)'],['instant','Instant'],['smart','Smart Animate'],
 ['fade','Fade'],['slide','Slide'],['scale','Scale'],['zoom','Zoom'],
 ['rotate','Rotate'],['flip','Flip 3D'],['blur','Blur'],['reveal','Reveal'],['wipe','Wipe'],['text','Text Animation'],
] as const;
export type EdgePreset = typeof EDGE_PRESETS[number][0];
export const EDGE_EFFECTS = [
 ['opacity','Opacity',0,1,.05,0],['x','Translate X',-1000,1000,1,40],['y','Translate Y',-1000,1000,1,40],['z','Translate Z',-1000,1000,1,0],
 ['scaleX','Scale X',.05,3,.05,.85],['scaleY','Scale Y',.05,3,.05,.85],
 ['rotate','Rotate Z',-360,360,1,30],['rotateX','Rotate X',-180,180,1,45],['rotateY','Rotate Y',-180,180,1,45],
 ['skewX','Skew X',-80,80,1,15],['skewY','Skew Y',-80,80,1,15],
 ['blur','Blur',0,80,.5,12],['brightness','Brightness',0,3,.05,.6],['saturate','Saturation',0,3,.05,0],['contrast','Contrast',0,3,.05,.5],['perspective','Perspective',100,2000,10,600],
] as const;
type EffectKey=typeof EDGE_EFFECTS[number][0];
export type EdgeTargetMode='component'|'trigger'|'element'|'multiple'|'children'|'descendants'|'changed-content'|'changed-elements'|'changed-styles'|'entering'|'exiting'|'shared'|'unmatched';
export const CONTENT_TRANSITIONS=[['crossfade','Crossfade'],['fade-through','Fade Through'],['slide-x','Slide Horizontal'],['slide-y','Slide Vertical'],['reveal','Text Reveal'],['blur-swap','Blur Swap'],['mask','Mask Reveal'],['flip','Flip Content'],['scale-swap','Scale Swap'],['instant','Instant'],['text-preset','Text Animation']] as const;
export type ContentTransition=typeof CONTENT_TRANSITIONS[number][0];
export type LayerMatching='automatic'|'id'|'name';
export const DIFF_TARGETS:EdgeTargetMode[]=['changed-content','changed-elements','changed-styles','entering','exiting','shared','unmatched'];
export const CONTENT_TARGETS:EdgeTargetMode[]=['changed-content','exiting','unmatched'];
export type EdgeTarget={mode:EdgeTargetMode;ids?:string[];matching?:LayerMatching};

export type EdgePlaybackMode='parallel'|'sequence'|'stagger'|'reverse-stagger'|'custom';
export interface EdgeTrack {
 preset:Exclude<EdgePreset,'inherit'>;
 transition:Record<string,string>;
 direction?:'left'|'right'|'top'|'bottom';
 distance?:number;
 effects?:Partial<Record<EffectKey,number>>;
 target?:EdgeTarget;
 contentTransition?:ContentTransition;
 textPreset?:string;
 textSplit?:EdgeTextSplit;
 textStagger?:number;
 textMask?:boolean;
}
export interface EdgeAnimation extends EdgeTrack {
 tracks?:EdgeTrack[];
 playback?:EdgePlaybackMode;
 stagger?:number;
 reuse?:string;
 override?:boolean;
 overrideFields?:string[];
}
export const EDGE_OVERRIDE_FIELDS=['preset','transition','direction','distance','effects','target','contentTransition','textPreset','textSplit','textStagger','textMask','tracks','playback','stagger'];
export type EdgePlayback={timing:Transition;frames:Keyframe[];exitFrames?:Keyframe[];text?:{split:EdgeTextSplit;stagger:number;mask:boolean;frames:Keyframe[]}};
const eases=['linear','easeIn','easeOut','easeInOut','circIn','circOut','backIn','backOut','anticipate'];
function bounded(v:unknown,min:number,max:number,fallback:number){const n=typeof v==='number'||typeof v==='string'&&v.trim()!==''?Number(v):NaN;return Number.isFinite(n)?Math.min(max,Math.max(min,n)):fallback;}
export function defaultEdgeAnimation(preset:Exclude<EdgePreset,'inherit'>='smart'):EdgeAnimation{
 return {preset,transition:{type:'tween',duration:'0.4',ease:'easeInOut',delay:'0'},direction:'right',distance:48,effects:{}};
}
export function normalizeEdgeTrack(raw:EdgeTrack|undefined):EdgeTrack|undefined{
 if(!raw)return undefined;
 if(!EDGE_PRESETS.some(([key])=>key!=='inherit'&&key===raw.preset))throw Error('Invalid animation preset');
 const t=raw.transition??{},out:Record<string,string>={};
 const n=(key:string,min:number,max:number,def:number)=>String(bounded(t[key],min,max,def));
 if(raw.preset==='instant'||t.type==='instant')out.type='instant';
 else if(t.type==='spring'){
  out.type='spring';out.delay=n('delay',0,10,0);
  if(t.stiffness!==undefined||t.damping!==undefined||t.mass!==undefined){
   out.stiffness=n('stiffness',1,1000,300);out.damping=n('damping',1,100,25);out.mass=n('mass',.1,10,1);
  }else{out.duration=n('duration',.05,5,.5);out.bounce=n('bounce',0,1,.25);}
 }else{
  out.type='tween';out.duration=n('duration',0,5,.4);out.delay=n('delay',0,10,0);
  let ease=String(t.ease??'easeInOut');
  if(!eases.includes(ease)){try{const a=JSON.parse(ease);if(!Array.isArray(a)||a.length!==4||!a.every((v:unknown)=>typeof v==='number'&&Number.isFinite(v))||a[0]<0||a[0]>1||a[2]<0||a[2]>1)throw Error();ease=JSON.stringify(a);}catch{ease='easeInOut';}}
  out.ease=ease;
 }
 const effects:EdgeAnimation['effects']={};
 for(const [key,,min,max,,def] of EDGE_EFFECTS)if(raw.effects?.[key]!==undefined)effects[key]=bounded(raw.effects[key],min,max,def);
 const result:EdgeTrack={preset:raw.preset,transition:out,direction:['left','right','top','bottom'].includes(raw.direction??'')?raw.direction:'right',distance:bounded(raw.distance,0,1000,48),effects};
 if(raw.target&&raw.target.mode!=='component'){
  const mode=raw.target.mode;
  if(!['trigger','element','multiple','children','descendants',...DIFF_TARGETS].includes(mode))throw Error('Invalid animation target');
  const ids=[...new Set((Array.isArray(raw.target.ids)?raw.target.ids:[]).filter(id=>typeof id==='string'&&id.length>0&&id.length<=256))].slice(0,100);
  if((mode==='element'||mode==='multiple')&&!ids.length)throw Error('Select an animation target');
  if((result.preset==='smart'||result.preset==='instant')&&!CONTENT_TARGETS.includes(mode))throw Error('Smart Animate and Instant require Entire Component or a content transition target');
  result.target={mode,...(mode==='element'?{ids:ids.slice(0,1)}:mode==='multiple'?{ids}:{}),...((DIFF_TARGETS.includes(mode)||['element','multiple'].includes(mode))?{matching:['automatic','id','name'].includes(raw.target.matching??'')?raw.target.matching:'automatic' as const}:{})};
  if(CONTENT_TARGETS.includes(mode))result.contentTransition=CONTENT_TRANSITIONS.some(([key])=>key===raw.contentTransition)?raw.contentTransition:'crossfade';
 }
 if(result.preset==='text'||result.contentTransition==='text-preset'){
  const preset=EDGE_TEXT_PRESETS.find(p=>p.name===raw.textPreset)??EDGE_TEXT_PRESETS.find(p=>p.name==='Editorial Wipe')!;
  result.textPreset=preset.name;
  result.textSplit=['character','word','line','full'].includes(raw.textSplit??'')?raw.textSplit:preset.config.animationType;
  result.textStagger=bounded(raw.textStagger,0,1,preset.config.delay??.05);
  result.textMask=raw.textMask??!!preset.config.mask;
 }
 return result;
}
export function normalizeEdgeAnimation(raw:EdgeAnimation|undefined):EdgeAnimation|undefined{
 const first=normalizeEdgeTrack(raw);if(!first||!raw)return undefined;
 const tracks=(Array.isArray(raw.tracks)?raw.tracks:[]).slice(0,15).map(t=>normalizeEdgeTrack(t)!);
 const playback=raw.playback??'parallel';
 if(!['parallel','sequence','stagger','reverse-stagger','custom'].includes(playback))throw Error('Invalid playback');
 return {...first,...(typeof raw.reuse==='string'&&raw.reuse.length<=1000?{reuse:raw.reuse,...(raw.override?{override:true,overrideFields:(raw.overrideFields??[]).filter(k=>EDGE_OVERRIDE_FIELDS.includes(k))}:{})}:{}),...(tracks.length?{tracks}:{}),...(raw.playback?{playback}:{}),...(raw.stagger!==undefined?{stagger:bounded(raw.stagger,0,5,.1)}:{})};
}
export function edgePlayback(raw:EdgeTrack|undefined):EdgePlayback|undefined{
 const a=normalizeEdgeTrack(raw);if(!a)return;
 const t=a.transition;
 const timing:Transition=t.type==='instant'?{duration:0,type:'tween'}:t.type==='spring'
  ? {type:'spring',delay:Number(t.delay),...(t.stiffness?{stiffness:Number(t.stiffness),damping:Number(t.damping),mass:Number(t.mass)}:{duration:Number(t.duration),bounce:Number(t.bounce)})}
  : {type:'tween',duration:Number(t.duration),delay:Number(t.delay),ease:(t.ease.startsWith('[')?JSON.parse(t.ease):t.ease) as any};
 if(t.type==='instant')return {timing,frames:[]};
 if(a.preset==='text'||a.contentTransition==='text-preset'){
  const p=EDGE_TEXT_PRESETS.find(p=>p.name===a.textPreset)!.config;
  const unit=(v:number|string|undefined)=>typeof v==='string'?v:(v??0)+'px';
  const transform='translate('+unit(p.x)+','+unit(p.y)+') rotateX('+(p.rotateX??0)+'deg) rotateY('+(p.rotateY??0)+'deg) rotate('+(p.rotateZ??0)+'deg) skew('+(p.skewX??0)+'deg,'+(p.skewY??0)+'deg) scale('+(p.scale??1)+')';
  return {timing,frames:[{filter:'opacity(0)'},{filter:'opacity(1)'}],...(a.contentTransition==='text-preset'?{exitFrames:[{opacity:1},{opacity:0}]}:{}),text:{split:a.textSplit??p.animationType,stagger:a.textStagger??p.delay??.05,mask:!!a.textMask,frames:[{transform,opacity:p.opacity??1,filter:'blur('+(p.blur??0)+'px)'},{transform:'translate(0px,0px) rotateX(0deg) rotateY(0deg) rotate(0deg) skew(0deg,0deg) scale(1)',opacity:1,filter:'blur(0px)'}]}};
 }
 if(a.target&&CONTENT_TARGETS.includes(a.target.mode))return contentPlayback(a,timing);
 const e:NonNullable<EdgeAnimation['effects']>={};
 const direction=a.direction??'right',d=a.distance??48;
 switch(a.preset){
  case 'fade':e.opacity=0;break;
  case 'slide':if(direction==='left'||direction==='right')e.x=direction==='left'?-d:d;else e.y=direction==='top'?-d:d;break;
  case 'scale':e.scaleX=e.scaleY=.82;break;
  case 'zoom':e.scaleX=e.scaleY=1.35;e.opacity=.15;break;
  case 'rotate':e.rotate=direction==='left'?-35:35;break;
  case 'flip':e.perspective=600;if(direction==='top'||direction==='bottom')e.rotateX=direction==='top'?-85:85;else e.rotateY=direction==='left'?-85:85;break;
  case 'blur':e.blur=16;e.opacity=.25;break;
 }
 Object.assign(e,a.effects);
 const start:Keyframe={},end:Keyframe={};
 const trans:string[]=[],neutral:string[]=[];
 if(e.perspective!==undefined||e.z!==undefined||e.rotateX!==undefined||e.rotateY!==undefined){const p=e.perspective??600;trans.push('perspective('+p+'px)');neutral.push('perspective('+p+'px)');}
 if(e.x!==undefined||e.y!==undefined||e.z!==undefined){trans.push('translate3d('+(e.x??0)+'px,'+(e.y??0)+'px,'+(e.z??0)+'px)');neutral.push('translate3d(0px,0px,0px)');}
 for(const key of ['rotate','rotateX','rotateY','skewX','skewY'] as const)if(e[key]!==undefined){trans.push(key+'('+e[key]+'deg)');neutral.push(key+'(0deg)');}
 if(e.scaleX!==undefined||e.scaleY!==undefined){trans.push('scale('+(e.scaleX??1)+','+(e.scaleY??1)+')');neutral.push('scale(1,1)');}
 if(trans.length){start.transform=trans.join(' ');end.transform=neutral.join(' ');}
 const filters:string[]=[],plain:string[]=[];
 for(const [key,unit,normal] of [['opacity','',1],['blur','px',0],['brightness','',1],['saturate','',1],['contrast','',1]] as const)if(e[key]!==undefined){filters.push(key+'('+e[key]+unit+')');plain.push(key+'('+normal+unit+')');}
 if(filters.length){start.filter=filters.join(' ');end.filter=plain.join(' ');}
 if(a.preset==='reveal'){start.clipPath='circle(0% at 50% 50%)';end.clipPath='circle(150% at 50% 50%)';}
 if(a.preset==='wipe'){start.clipPath=({left:'inset(0 0 0 100%)',right:'inset(0 100% 0 0)',top:'inset(100% 0 0 0)',bottom:'inset(0 0 100% 0)'})[direction];end.clipPath='inset(0 0 0 0)';}
 return {timing,frames:Object.keys(start).length?[start,end]:[]};
}

// Content tracks use paired keyframes: outgoing snapshot and incoming live layer.
function contentPlayback(a:EdgeTrack,timing:Transition):EdgePlayback{
 const mode=a.contentTransition??'crossfade';
 if(mode==='instant')return {timing,frames:[],exitFrames:[]};
 const i:Keyframe={filter:'opacity(0)'},end:Keyframe={filter:'opacity(1)'};
 const old:Keyframe={opacity:1},out:Keyframe={opacity:0};
 const d=Math.max(0,a.distance??48),sign=['left','top'].includes(a.direction??'right')?-1:1;
 switch(mode){
  case 'fade-through':return {timing,frames:[{...i,offset:0},{...i,offset:.5},{...end,offset:1}],exitFrames:[{...old,offset:0},{...out,offset:.5},{...out,offset:1}]};
  case 'slide-x':case 'slide-y':{const axis=mode==='slide-x'?'X':'Y';i.transform='translate'+axis+'('+sign*d+'px)';end.transform='translate'+axis+'(0px)';old.transform=end.transform;out.transform='translate'+axis+'('+(-sign*d)+'px)';break;}
  case 'reveal':i.clipPath='inset(0 100% 0 0)';end.clipPath='inset(0 0 0 0)';break;
  case 'mask':i.clipPath='circle(0% at 50% 50%)';end.clipPath='circle(150% at 50% 50%)';break;
  case 'blur-swap':i.filter='opacity(0) blur(12px)';end.filter='opacity(1) blur(0px)';old.filter='blur(0px)';out.filter='blur(12px)';break;
  case 'flip':i.transform='perspective(600px) rotateX(-85deg)';end.transform='perspective(600px) rotateX(0deg)';old.transform=end.transform;out.transform='perspective(600px) rotateX(85deg)';break;
  case 'scale-swap':i.transform='scale(.85)';end.transform='scale(1)';old.transform=end.transform;out.transform='scale(.85)';break;
 }
 return {timing,frames:[i,end],exitFrames:[old,out]};
}

export function edgePlaybackPlan(raw:EdgeAnimation|undefined,sourceNode?:string){
 const a=normalizeEdgeAnimation(raw);if(!a)return undefined;
 const tracks=[a,...(a.tracks??[])].map(t=>({...edgePlayback(t)!,target:t.target??{mode:'component'},preset:t.preset}));
 const global=tracks.find(t=>t.target.mode==='component'&&t.preset!=='text');
 return {tracks,playback:a.playback??'parallel',stagger:a.stagger??.1,sourceNode:sourceNode??'',timing:global?.timing};
}

export function selectEdgeTextPreset(track:EdgeTrack,name:string):EdgeTrack{
 const p=EDGE_TEXT_PRESETS.find(p=>p.name===name);if(!p)return track;
 const t=p.config.transition??{};
 return {...track,textPreset:p.name,textSplit:p.config.animationType,textStagger:p.config.delay??.05,textMask:!!p.config.mask,transition:Object.fromEntries(Object.entries(t).map(([k,v])=>[k,typeof v==='object'?JSON.stringify(v):String(v)]))};
}
