import {test,expect,describe} from 'vitest';
import {parseConnections,serializeConnections,generateConnectionCode,removeConnectionsForVariantInCode,saveDirectConnection,type Connection} from './connection-config';
import {edgePlayback,edgePlaybackPlan,normalizeEdgeAnimation,defaultEdgeAnimation} from './interaction-animation';
import {matchContentLayers,diffContentLayers,type ContentLayer} from './interaction-content-runtime';
import {CONTENT_TRANSITIONS,EDGE_TEXT_PRESETS,selectEdgeTextPreset} from './interaction-animation';
import {connectionKey,resolveConnectionAnimation,effectiveConnections,multiFrom,fromMatches} from './interaction-reuse';
import {edgeLayers} from './interaction-animation-codegen';
import {parseJSX} from '@/code/parsing/ast-utils';
import {parseJSXToNodes} from '@/code/parsing/parser';
import {checkFile} from '@/code/oracle/check-file';
import {projectFS,resetProjectFS} from '@/code/project/project-fs';
import {updateMotionConfigTransition} from '@/code/generation/generator-motion-transition';
const source= "'use client';\n"+`import React from 'react';
import {motion,MotionConfig} from 'framer-motion';
import {withResponsiveProps} from '@revyme/runtime';
const variantConfig=[{name:'default',label:'Default',x:0,y:0,isPrimary:true},{name:'open',label:'Open',x:300,y:0},{name:'third',label:'Third',x:600,y:0}];
const rootVariants={default:{opacity:1,width:120},open:{opacity:.8,width:200},third:{opacity:1,width:160}};
function Card({initialVariant='default', selected=false, style, ...rest}:any){
 return <MotionConfig transition={{duration:0.2}}><motion.div data-id="root" data-variant={initialVariant} {...rest} variants={rootVariants} animate={initialVariant} initial={initialVariant} style={{width:120,height:60,...style}}><motion.div data-id="child" style={{width:30,height:30}}/></motion.div></MotionConfig>;
}
export default withResponsiveProps(Card);
`;
const forward:Connection={from:'default',to:'open',trigger:'click',animation:{...defaultEdgeAnimation('slide'),effects:{blur:12,opacity:0.1}}};
const reverse:Connection={from:'open',to:'default',trigger:'click',animation:{...defaultEdgeAnimation('fade'),transition:{type:'spring',stiffness:'240',damping:'20',mass:'1',delay:'0'}}};
describe('connection-scoped animation',()=>{
 test('roundtrips settings and creates combined non-destructive frames',()=>{
  const a=parseConnections(serializeConnections([forward,reverse]));
  expect(a).toHaveLength(2);expect(a[0].animation).toEqual(forward.animation);expect(a[1].animation).toEqual(reverse.animation);
  const p=edgePlayback(a[0].animation)!;
  expect(p.frames[0].transform).toContain('48px');expect(p.frames[0].filter).toContain('blur(12px)');
  expect(p.frames[1].filter).toContain('blur(0px)');
  expect(edgePlayback(reverse.animation)?.timing.type).toBe('spring');
 });
 test('generated component remains editable and base styles can still change',()=>{
  const code=generateConnectionCode(source,[forward,reverse]);
  expect(parseJSX(code)).toBeTruthy();
  expect(parseJSXToNodes(code).has('root')).toBe(true);
  expect(code).toContain('__okestreGo(_n,');
  expect(code).toContain('data-okestre-edge-root');
  expect(checkFile(code,{kind:'component'}).filter(v=>v.severity==='error')).toEqual([]);
  const regenerated=generateConnectionCode(code,[forward,reverse]);
  expect(regenerated.match(/@okestre-edge-motion:start/g)).toHaveLength(1);
  expect(regenerated.match(/data-okestre-edge-root=/g)).toHaveLength(2); // JSX attribute + selector in runtime
  const changed=updateMotionConfigTransition(regenerated,{type:'tween',duration:'0.7'});
  expect(changed).toContain('duration: 0.7');
  expect(parseJSX(changed)).toBeTruthy();
  const noBase=updateMotionConfigTransition(changed,null);
  expect(parseJSX(noBase)).toBeTruthy();
  expect(noBase).toContain('<MotionConfig {...__okestreEdgeMotion}>');
 });
 test('conditional and timed paths preserve their chosen animation',()=>{
  const condition:Connection={...forward,condition:{variable:'selected',operator:'true',value:true,elseTo:'third',actions:[{kind:'toggle',variable:'selected'}]}};
  const timed:Connection={from:'open',to:'third',trigger:'afterDelay',delay:1,animation:reverse.animation};
  const viewed:Connection={from:'third',to:'default',trigger:'inView',animation:forward.animation};
  const code=generateConnectionCode(source,[condition,timed,viewed]);
  expect(parseJSX(code)).toBeTruthy();
  expect(code).toContain('__okestreGo(__target,');
  expect(code.match(/__okestreGo\(next.to, next.spec\)/g)).toHaveLength(2);
 });
 test('atomic save rejects conflicts and removal clears generated runtime',()=>{
  const file='components/Card.tsx';resetProjectFS(new Map([[file,source]]));
  expect(saveDirectConnection(file,forward)).toBe(true);
  expect(saveDirectConnection(file,reverse)).toBe(true);
  const current=projectFS.readFile(file)!;
  expect(parseConnections(current)).toHaveLength(2);
  expect(saveDirectConnection(file,{...forward,to:'third'})).toBe(false);
  expect(projectFS.readFile(file)).toBe(current);
  const removed=removeConnectionsForVariantInCode(current,'open');
  expect(parseConnections(removed)).toEqual([]);
  expect(removed).not.toContain('@okestre-edge-motion:start');
  expect(removed).not.toContain('data-okestre-edge-root=');
  expect(parseJSX(removed)).toBeTruthy();
 });
});

describe('animation targets and playback',()=>{
 test('persists per-layer tracks with independent timing and no global override',()=>{
  const animation={...defaultEdgeAnimation('slide'),target:{mode:'element' as const,ids:['child']},tracks:[{...defaultEdgeAnimation('fade'),target:{mode:'trigger' as const}},{...defaultEdgeAnimation('blur'),target:{mode:'multiple' as const,ids:['child','child','root']}}],playback:'sequence' as const,stagger:.2};
  const normalized=normalizeEdgeAnimation(animation)!;
  expect(normalized.tracks?.[1].target?.ids).toEqual(['child','root']);
  expect(parseConnections(serializeConnections([{...forward,animation}]))[0].animation).toEqual(normalized);
  const plan=edgePlaybackPlan(animation,'child')!;
  expect(plan.timing).toBeUndefined();
  expect(plan.sourceNode).toBe('child');
  expect(plan.tracks).toHaveLength(3);
  expect(plan.playback).toBe('sequence');
  expect(plan.tracks[0].frames[0].transform).toContain('48px');
  expect(edgeLayers(source)).toEqual([{id:'root',parentId:null,label:'div',depth:0},{id:'child',parentId:'root',label:'div',depth:1}]);
  const code=generateConnectionCode(source,[{...forward,animation}]);
  expect(parseJSX(code)).toBeTruthy();
  expect(checkFile(code,{kind:'component'}).filter(v=>v.severity==='error')).toEqual([]);
  expect(code).toContain('"parentId":"root"');
  expect(code).toContain('"playback":"sequence"');
 });
 test('legacy root animation and invalid targets',()=>{
  expect(edgePlaybackPlan(forward.animation)?.timing).toEqual(edgePlayback(forward.animation)?.timing);
  expect(()=>normalizeEdgeAnimation({...defaultEdgeAnimation('fade'),target:{mode:'element',ids:[]}})).toThrow();
  expect(()=>normalizeEdgeAnimation({...defaultEdgeAnimation('smart'),target:{mode:'trigger'}})).toThrow();
  for(const mode of ['children','descendants','trigger'] as const)expect(edgePlaybackPlan({...defaultEdgeAnimation('fade'),target:{mode}})?.tracks[0].target.mode).toBe(mode);
 });
});

describe('smart content matching',()=>{
 const row=(id:string,parentId:string|null,name:string,tag='div')=>({id,parentId,name,tag});
 test('ID first, unique same-name siblings under corresponding parents, never guess duplicates',()=>{
  const before=[row('root',null,'Card'),row('left','root','Frame'),row('old-title','left','Title','span'),row('same','left','Old name','span'),row('a','left','Duplicate','span'),row('b','left','Duplicate','span')];
  const after=[row('root',null,'Card'),row('new-left','root','Frame'),row('new-title','new-left','Title','span'),row('same','new-left','New name','span'),row('c','new-left','Duplicate','span'),row('d','new-left','Duplicate','span')];
  const auto=matchContentLayers(before,after);
  expect(auto.pairs.map(p=>[p.before.id,p.after.id])).toEqual(expect.arrayContaining([['root','root'],['left','new-left'],['old-title','new-title'],['same','same']]));
  expect(auto.pairs).toHaveLength(4);
  expect(auto.entering.map(l=>l.id)).toEqual(['c','d']);
  expect(auto.exiting.map(l=>l.id)).toEqual(['a','b']);
  expect(matchContentLayers(before,after,'id').pairs).toHaveLength(2);
  expect(matchContentLayers(before,after,'name').pairs).toHaveLength(3);
 });
 test('content diff ignores unchanged frames and unchanged text, and distinguishes styles',()=>{
  const snap=(id:string,parentId:string|null,name:string,value?:string,visual='stable'):ContentLayer=>({...row(id,parentId,name,value===undefined?'div':'span'),node:{} as Element,content:value===undefined?undefined:{kind:'text',value},visual,box:{left:0,top:0,width:100,height:20},appearance:{}});
  const before=[snap('root',null,'Card'),snap('title','root','Title','Builtt Strategy'),snap('button','root','Button','Read more'),snap('border','root','Border')];
  const after=[snap('root',null,'Card'),snap('title','root','Title','Teste'),snap('button','root','Button','Read more'),snap('border','root','Border',undefined,'changed')];
  const diff=diffContentLayers(before,after);
  expect(diff.changedContent.map(p=>p.after.id)).toEqual(['title']);
  expect(diff.changedStyles.map(p=>p.after.id)).toEqual(['border']);
  expect(diff.changedElements.map(p=>p.after.id)).toEqual(['title','border']);
 });
 test('all content transition presets roundtrip and produce paired animation frames',()=>{
  for(const [mode] of CONTENT_TRANSITIONS){
   const animation={...defaultEdgeAnimation('smart'),target:{mode:'changed-content' as const,matching:'automatic' as const},contentTransition:mode};
   expect(parseConnections(serializeConnections([{...forward,animation}]))[0].animation).toEqual(normalizeEdgeAnimation(animation));
   const p=edgePlaybackPlan(animation)!;
   expect(p.timing).toBeUndefined();
   expect(p.tracks[0].frames.length).toBeGreaterThanOrEqual(mode==='instant'?0:2);
   expect(p.tracks[0].exitFrames?.length).toBe(mode==='instant'?0:mode==='fade-through'?3:2);
   expect(parseJSX(generateConnectionCode(source,[{...forward,animation}]))).toBeTruthy();
  }
 });
});

describe('native text animation presets on interactions',()=>{
 test('all existing animated text presets are available, normalized and serializable',()=>{
  expect(EDGE_TEXT_PRESETS).toHaveLength(25);
  for(const p of EDGE_TEXT_PRESETS){
   const selected=selectEdgeTextPreset({...defaultEdgeAnimation('smart'),target:{mode:'changed-content'},contentTransition:'text-preset'},p.name);
   const animation=normalizeEdgeAnimation(selected)!;
   const track=edgePlaybackPlan(animation)!.tracks[0];
   expect(track.text?.split).toBe(p.config.animationType);
   expect(track.text?.mask).toBe(!!p.config.mask);
   expect(track.text?.stagger).toBe(p.config.delay);
   expect(track.text?.frames).toHaveLength(2);
   expect(parseConnections(serializeConnections([{...forward,animation}]))[0].animation).toEqual(animation);
  }
 });
 test('supports all split choices, no global timing override and instant/reduced fallback',()=>{
  const selected=selectEdgeTextPreset({...defaultEdgeAnimation('text'),target:{mode:'element',ids:['child']}},'Editorial Wipe');
  for(const split of ['character','word','line','full'] as const){
   const plan=edgePlaybackPlan({...selected,textSplit:split})!;
   expect(plan.timing).toBeUndefined();
   expect(plan.tracks[0].text?.split).toBe(split);
   expect(plan.tracks[0].text?.frames[0].transform).toContain('100%');
  }
  expect(edgePlayback({...selected,transition:{type:'instant'}})?.text).toBeUndefined();
  const code=generateConnectionCode(source,[{...forward,animation:selected}]);
  expect(parseJSX(code)).toBeTruthy();
  expect(code).toContain('makeEdgeTextUnits');
  expect(checkFile(code,{kind:'component'}).filter(v=>v.severity==='error')).toEqual([]);
 });
});

describe('shared animation and variant origin scope',()=>{
 test('reference follows source changes; only explicit override fields win',()=>{
  const source={...forward,animation:defaultEdgeAnimation('fade')};
  const linked={...reverse,animation:{...source.animation,reuse:connectionKey(source)}};
  expect(resolveConnectionAnimation(linked.animation,[source,linked])?.preset).toBe('fade');
  const changed={...source,animation:{...defaultEdgeAnimation('slide'),distance:120}};
  expect(resolveConnectionAnimation(linked.animation,[changed,linked])?.distance).toBe(120);
  const custom={...linked.animation,override:true,overrideFields:['distance'],distance:20};
  expect(resolveConnectionAnimation(custom,[changed,linked])?.distance).toBe(20);
  expect(resolveConnectionAnimation(custom,[changed,linked])?.preset).toBe('slide');
  expect(parseConnections(serializeConnections([source,linked]))[1].animation?.reuse).toBe(connectionKey(source));
 });
 test('exact rules precede multiple origins and global fallback',()=>{
  const group:Connection={...forward,from:multiFrom(['default','third']),to:'open'};
  const any:Connection={...reverse,from:'*',to:'default'};
  const expanded=effectiveConnections([any,group,forward],['default','open','third']);
  expect(expanded.map(c=>[c.from,c.to])).toEqual([['default','open'],['third','open'],['*','default']]);
  expect(fromMatches('*','default','default')).toBe(false);
  const code=generateConnectionCode(source,[any,group,forward]);
  expect(parseJSX(code)).toBeTruthy();
  expect(code).toContain('variant !== "default"');
  expect(code.indexOf('variant === "third"')).toBeLessThan(code.indexOf('variant !== "default"'));
 });
 test('saves shared scopes and updates generated plans when original changes',()=>{
  const file='components/Card.tsx';resetProjectFS(new Map([[file,source]]));
  expect(saveDirectConnection(file,forward)).toBe(true);
  const any:Connection={...reverse,from:'*',animation:{...forward.animation!,reuse:connectionKey(forward)}};
  expect(saveDirectConnection(file,any)).toBe(true);
  const changed={...forward,animation:{...defaultEdgeAnimation('slide'),distance:123}};
  expect(saveDirectConnection(file,changed,forward)).toBe(true);
  const code=projectFS.readFile(file)!;
  expect(parseConnections(code)[1].animation?.reuse).toBe(connectionKey(forward));
  expect(code.match(/translate3d\(123px/g)?.length).toBeGreaterThanOrEqual(2);
  expect(parseJSX(code)).toBeTruthy();
 });
});
