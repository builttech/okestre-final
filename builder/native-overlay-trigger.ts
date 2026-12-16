import {parseJSX,findFirstElementByDataId} from '../parsing/ast-utils';
import {parseOverlayCalls,parseOverlayTriggerCalls} from '../parsing/overlay-parser';
import {nodeIdToVarName} from '@/shared/id-utils';
import type {OverlayTriggerConfig} from '@/shared/types';
const START='const cleanupNativeTrigger =',END='const cleanupOverlay =';
function runtime(triggerId:string,overlayId:string,config:OverlayTriggerConfig,scoped:boolean){
 const name=nodeIdToVarName(overlayId)+'Open',setter='set'+name[0].toUpperCase()+name.slice(1);
 const lookup=(id:string)=>scoped?'ovFind('+JSON.stringify(id)+')':'document.querySelector('+JSON.stringify('[data-id="'+id+'"]')+')';
 return `const cleanupNativeTrigger = (() => {
      const trigger = () => ${lookup(triggerId)};
      const surface = () => ${lookup(overlayId)};
      const config = ${JSON.stringify(config)};
      let timer;
      const contains = (el, target) => !!el && target instanceof Node && el.contains(target);
      const inTrigger = target => contains(trigger(), target) && !contains(surface(), target);
      const inSurface = target => contains(surface(), target);
      const inside = target => inTrigger(target) || inSurface(target);
      const cancel = () => { clearTimeout(timer); };
      const closeSoon = () => { cancel(); timer = setTimeout(() => ${setter}(false), 220); };
      const onClick = e => {
        if (config.trigger !== 'click' || !inTrigger(e.target) || (typeof e.button==='number'&&e.button !== 0)) return;
        if (e.target instanceof Element && e.target.closest(':disabled,[aria-disabled="true"]')) return;
        // A label forwards its activation to the associated input. Process
        // the control click only when it will also reach this trigger.
        const label = e.target instanceof Element ? e.target.closest('label') : null;
        const control = label?.control;
        if (control && inTrigger(control) && !contains(control, e.target) &&
            !(e.target instanceof Element && e.target.closest('a[href],button,select,textarea,input'))) return;
        cancel();
        // Defer the parent render until React has committed the form control's change.
        if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement) {
          timer = setTimeout(() => ${setter}(!${name}), 0);
        } else ${setter}(!${name});
      };
      const onOver = e => {
        if (config.trigger !== 'hover' || !inside(e.target)) return;
        cancel(); if (!${name} && inTrigger(e.target)) ${setter}(true);
      };
      const onOut = e => {
        if (config.trigger === 'hover' && inside(e.target) && !inside(e.relatedTarget)) closeSoon();
      };
      const onKey = e => {
        if (e.key === 'Escape' && ${name} && config.dismiss !== 'click') {
          const el=surface();
          if (el && JSON.parse(el.getAttribute('data-overlay') || '{}').dismissible !== false) ${setter}(false);
        }
      };
      document.addEventListener('click', onClick, true);
      document.addEventListener('mouseover', onOver, true);
      document.addEventListener('mouseout', onOut, true);
      document.addEventListener('keydown', onKey);
      return () => { cancel(); document.removeEventListener('click', onClick, true); document.removeEventListener('mouseover', onOver, true); document.removeEventListener('mouseout', onOut, true); document.removeEventListener('keydown', onKey); };
    })();\n    `;
}
function removeGeneratedCallbacks(code:string,nodeId:string,overlayId:string):string{
 const ast=parseJSX(code);if(!ast)return code;
 const state=nodeIdToVarName(overlayId)+'Open',setter='set'+state[0].toUpperCase()+state.slice(1);
 const spans:{start:number;end:number}[]=[];
 findFirstElementByDataId(ast,nodeId,(_,el)=>{
  for(const a of el.openingElement.attributes){
   if(a.type!=='JSXAttribute'||a.name.type!=='JSXIdentifier'||!['onClick','onMouseEnter','onMouseLeave'].includes(a.name.name)||a.value?.type!=='JSXExpressionContainer'||a.start==null||a.end==null)continue;
   const expr=a.value.expression;
   if(expr.type!=='ArrowFunctionExpression')continue;
   const raw=code.slice(expr.start!,expr.end!);
   const simple=expr.body.type==='CallExpression'&&expr.body.callee.type==='Identifier'&&expr.body.callee.name===setter;
   const hover=a.name.name!=='onClick'&&raw.includes(setter+'(')&&(raw.includes('ovGrace')||raw.includes('__ovGrace'))&&(raw.includes('clearTimeout(')||raw.includes('setTimeout('));
   if(simple||hover)spans.push({start:a.start,end:a.end});
  }
 });
 for(const {start,end} of spans.sort((a,b)=>b.start-a.start))code=code.slice(0,start)+code.slice(end);
 return code;
}
/** Upgrade generated native surfaces in place; retain existing authored contents and effects. */
export function healNativeOverlayTriggersInCode(code:string):string{
 if(!code.includes('data-overlay=')||!code.includes('nativeSurface'))return code;
 let next=code;
 for(const ov of parseOverlayCalls(code)){
  if(!ov.config.nativeSurface)continue;
  const pair=parseOverlayTriggerCalls(next).find(t=>t.config.targetId===ov.overlayId);
  if(!pair)continue;
  const state=nodeIdToVarName(ov.overlayId)+'Open',dep=', ['+state+']);';
  const end=next.indexOf(dep);if(end<0)continue;
  const before=next.slice(0,end),start=Math.max(before.lastIndexOf('useEffect('),before.lastIndexOf('useLayoutEffect('));
  if(start<0)continue;
  const block=next.slice(start,end);
  if(!block.includes("getAttribute('data-overlay')")||!block.includes('showPopover'))continue;
  const scoped=block.includes('ovFind(');
  const prefix=runtime(pair.triggerId,ov.overlayId,pair.config,scoped);
  let replacement=block;
  if(block.includes(START)){
   const from=block.indexOf(START),to=block.indexOf(END,from);
   if(to<0)continue;
   replacement=block.slice(0,from)+prefix+block.slice(to);
  }else{
   const open=block.indexOf('=> {');if(open<0||!block.trimEnd().endsWith('}'))continue;
   const close=block.lastIndexOf('}');
   replacement=block.slice(0,open+4)+'\n'+prefix+'const cleanupOverlay = (() => {'+block.slice(open+4,close)+'})();\n    return () => { cleanupNativeTrigger(); if (typeof cleanupOverlay === "function") cleanupOverlay(); };\n  }';
  }
  next=next.slice(0,start)+replacement+next.slice(end);
  if(pair.config.trigger!=='event'){
   next=removeGeneratedCallbacks(next,pair.triggerId,ov.overlayId);
   next=removeGeneratedCallbacks(next,ov.overlayId,ov.overlayId);
  }
 }
 return next===code||parseJSX(next)?next:code;
}
