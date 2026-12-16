import {parse} from '@babel/parser';
import traverse from '@babel/traverse';
import * as t from '@babel/types';
import {ensureExclusiveVariantSync} from '../generation/component-logic';
import {repairLegacyMasterInstanceProps} from './legacy-master-instance-props';
import {parseVariantConfig} from '../variants/variant-config';

const controls = new Set(['div','span','p','li','section','article','header','footer','figure','strong','small','h1','h2','h3','h4','h5','h6']);
const guard = "if(e.defaultPrevented || e.target!==e.currentTarget || e.altKey || e.ctrlKey || e.metaKey || e.currentTarget.closest('[inert],[disabled],[aria-disabled=true]'))return;";

// Motion handles Enter through its built-in press gesture. Space must reach
// the same pointer handlers, including onTapStart, without a second click.
function keyboardAttributes(tap:boolean, click:boolean) {
  const keys=tap&&!click ? "e.key===' '" : "e.key===' ' || e.key==='Enter'";
  const down=tap ? "if(e.key===' ')e.currentTarget.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,isPrimary:true}));"+(click?"else e.currentTarget.click();":"") : "if(e.key==='Enter')e.currentTarget.click();";
  const up=(tap ? "e.currentTarget.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,isPrimary:true}));" : '')+(click?'e.currentTarget.click();':'');
  return ' onKeyDown={e=>{'+guard+'if('+keys+'){e.preventDefault();if(e.repeat)return;'+down+'}}}'+
    ' onKeyUp={e=>{'+guard+"if(e.key===' '){e.preventDefault();"+up+'}}}';
}

/** Shared, non-mutating projection of editable JSX for preview and delivery. */
export function projectInteractiveSource(path:string, input:string):string {
  if(path==='components/__RevymeComponentLogicV2.tsx')return projectLogicKeyboard(input);
  if(!/^(app|components)\/.*\.tsx$/.test(path))return input;
  let code=path.startsWith('components/')?repairLegacyMasterInstanceProps(input):input;
  if(code.includes('useRevymeLogicProps')&&code.includes('setVariant'))code=ensureExclusiveVariantSync(code);
  if(!code.includes('data-id')||!/(onClick|onTap|data-revyme-action)/.test(code))return code;
  let ast;
  try {ast=parse(code,{sourceType:'module',plugins:['typescript','jsx']});}catch{return code;}
  if(!ast.program.directives.some(d=>d.value.value==='use client'))return code;
  const edits:{start:number;end:number;text:string}[]=[];
  const activeParents=path.startsWith('components/')
    ? parseVariantConfig(code).filter(v=>v.interactionType==='active'&&v.parentVariant).map(v=>[v.name,v.parentVariant])
    : [];
  // Each compiled master owns a separate registry. The DOM parent separates
  // independent rows even when repeated instances share their design IDs.
  if(activeParents.length)traverse(ast,{VariableDeclarator(p){
    const {id,init}=p.node;
    if(!t.isArrayPattern(id)||!t.isIdentifier(id.elements[0],{name:'variant'})||
       !t.isIdentifier(id.elements[1],{name:'setVariant'})||!t.isCallExpression(init))return;
    const statement=p.parentPath;
    if(!statement.isVariableDeclaration()||!statement.parentPath.isBlockStatement()||
       !statement.parentPath.parentPath.isFunction()||statement.node.end==null)return;
    let pos:number|undefined;
    let logicRef:t.JSXAttribute|undefined;
    const projected=code.includes('__rvActiveOwners');
    statement.parentPath.traverse({
      Function(q){q.skip();},
      JSXOpeningElement({node}){
        if(pos!=null||!node.attributes.some(a=>t.isJSXAttribute(a)&&a.name.name==='data-id'))return;
        const ref=node.attributes.find((a):a is t.JSXAttribute=>t.isJSXAttribute(a)&&a.name.name==='ref');
        if(ref&&!projected){
          if(!t.isJSXExpressionContainer(ref.value)||!t.isMemberExpression(ref.value.expression)||
            !t.isIdentifier(ref.value.expression.object,{name:'_logic'})||
            !t.isIdentifier(ref.value.expression.property,{name:'ref'})){pos=-1;return;}
          logicRef=ref;
        }
        // Already exported masters may still carry the original Active -> parent tap.
        // Keep the selection, including on native Motion buttons and keyboard taps.
        for(const a of node.attributes){
          if(!t.isJSXAttribute(a)||!['onTap','onClick'].includes(String(a.name.name))||
             !t.isJSXExpressionContainer(a.value)||!t.isArrowFunctionExpression(a.value.expression))continue;
          const body=a.value.expression.body;
          if(body.start==null||body.end==null)continue;
          const text=code.slice(body.start,body.end);
          if(!/\bsetVariant\s*\(/.test(text)||text.includes('__rvActiveParents.has'))continue;
          const guard='if(__rvActiveParents.has(variant))return;';
          if(t.isBlockStatement(body))edits.push({start:body.start+1,end:body.start+1,text:guard});
          else edits.push({start:body.start,end:body.end,text:'{'+guard+text+';}'});
        }
        if(!node.attributes.some(a=>t.isJSXAttribute(a)&&a.name.name==='aria-pressed')&&node.name.end!=null)
          edits.push({start:node.name.end,end:node.name.end,text:' aria-pressed={__rvActiveParents.has(variant)}'});
        pos=node.name.end??undefined;
      }
    });
    if(pos==null||pos<0||projected)return;
    const top=ast.program.directives[ast.program.directives.length-1].end!;
    edits.push({start:top,end:top,text:`
import * as __rvReact from 'react';
const __rvActiveOwners=new WeakMap<Element,()=>void>();
const __rvActiveParents=new Map<string,string>(${JSON.stringify(activeParents)});
`});
    const controlled=p.scope.hasBinding('_logic')&&code.includes('_logic.exclusive')?'_logic.exclusive || ':'';
    const logicEnd=p.scope.getBinding('_logic')?.path.getStatementParent()?.node.end;
    const anchor=Math.max(statement.node.end,logicEnd??0);
    edits.push({start:anchor,end:anchor,text:`
  const __rvActiveRoot=__rvReact.useRef<HTMLElement|null>(null);
  ${logicRef?'const __rvActiveRef=__rvReact.useCallback((node:HTMLElement|null)=>{__rvActiveRoot.current=node;return _logic.ref(node);},[_logic.ref]);':''}
  __rvReact.useLayoutEffect(()=>{
    const normal=__rvActiveParents.get(variant);
    let parent=__rvActiveRoot.current?.parentElement;
    while(parent?.tagName==='SPAN'&&parent.style.display==='contents'&&!parent.hasAttribute('data-id'))parent=parent.parentElement;
    if(${controlled}!parent||!normal)return;
    const reset=()=>setVariant(current=>current===variant?normal:current);
    __rvActiveOwners.get(parent)?.();
    __rvActiveOwners.set(parent,reset);
    return ()=>{if(__rvActiveOwners.get(parent)===reset)__rvActiveOwners.delete(parent);};
  },[variant${controlled?',_logic.exclusive':''}]);
`});
    if(logicRef)edits.push({start:logicRef.start!,end:logicRef.end!,text:'ref={__rvActiveRef}'});
    else edits.push({start:pos,end:pos,text:' ref={node=>{__rvActiveRoot.current=node;}}'});
    p.stop();
  }});
  let needsMotion=false;
  let alias='__RvInteractionMotion';
  while(code.includes(alias))alias+='_';
  traverse(ast,{JSXElement({node}){
    const opening=node.openingElement;
    const tag=opening.name;
    const motion=t.isJSXMemberExpression(tag)&&t.isJSXIdentifier(tag.object)&&
      (tag.object.name==='motion'||tag.object.name.startsWith('__RvInteractionMotion'));
    const name=t.isJSXIdentifier(tag)?tag.name:motion&&t.isJSXMemberExpression(tag)?tag.property.name:'';
    if(!controls.has(name)&&name!=='button'&&name!=='a')return;
    const attrs=new Map(opening.attributes.filter((a):a is t.JSXAttribute=>t.isJSXAttribute(a)).map(a=>[a.name.name,a]));
    if(!attrs.has('data-id'))return;
    const tap=attrs.has('onTap')||attrs.has('onTapStart');
    const click=attrs.has('onClick')||attrs.has('data-revyme-action');
    if(!tap&&!click)return;
    if(tap&&!motion){
      needsMotion=true;
      for(const n of [tag,node.closingElement?.name]){
        if(n?.start!=null&&n.end!=null)edits.push({start:n.start,end:n.end,text:alias+'.'+name});
      }
    }
    const last=opening.attributes[opening.attributes.length-1];
    if(last?.end==null)return;
    // Release the previous Motion keyboard press before pointerdown reaches
    // its target. Native pointer focus then uses the browser's input modality.
    const capture=attrs.get('onPointerDownCapture');
    const previous='e.currentTarget.ownerDocument.activeElement';
    const release='{const prior='+previous+';if(prior instanceof HTMLElement&&prior.matches("[data-id]:is(button,[tabindex])")&&(prior!==e.currentTarget||prior.matches(":focus-visible")))prior.blur();}';
    const pointerGuard='e.isPrimary&&e.pointerType&&e.button===0&&!e.defaultPrevented&&!e.currentTarget.closest("[inert],[disabled],[aria-disabled=true]")&&(e.target as Element).closest("button,a[href],input,textarea,select,[contenteditable=true],[tabindex]")===e.currentTarget';
    const handler='onPointerDownCapture={e=>{if('+pointerGuard+')'+release+'}}';
    const focus=tap&&!capture?' '+handler:'';
    // Upgrade only the exact handler generated by previous exports.
    if(tap&&capture?.start!=null&&capture.end!=null){
      const old='onPointerDownCapture={e=>{if('+pointerGuard+')e.currentTarget.focus({preventScroll:true});}}';
      const compact=(s:string)=>s.replace(/\s+/g,'').replace(/'/g,'"');
      if(compact(code.slice(capture.start,capture.end))===compact(old))
        edits.push({start:capture.start,end:capture.end,text:handler});
    }
    if(name==='button'&&tap){
      const keys=click||attrs.has('onKeyDown')||attrs.has('onKeyUp')?'':keyboardAttributes(true,false);
      if(focus||keys)edits.push({start:last.end,end:last.end,text:focus+keys});
      return;
    }
    if(name==='button'||(name==='a'&&attrs.has('href'))||attrs.has('contentEditable')||
       attrs.has('onKeyDown')||attrs.has('onKeyUp')||attrs.has('data-visibility-trigger-for'))return;
    const role=attrs.get('role');
    if(role&&(!t.isStringLiteral(role.value)||!['button','tab','switch','menuitem'].includes(role.value.value)))return;
    const extra=(role?'':' role="button"')+(attrs.has('tabIndex')?'':' tabIndex={0}')+focus+keyboardAttributes(tap,click);
    edits.push({start:last.end,end:last.end,text:extra});
  }});
  if(needsMotion){
    const pos=ast.program.directives[ast.program.directives.length-1].end!;
    edits.push({start:pos,end:pos,text:"\nimport {motion as "+alias+"} from 'framer-motion';\n"});
  }
  for(const edit of edits.sort((a,b)=>b.start-a.start))code=code.slice(0,edit.start)+edit.text+code.slice(edit.end);
  return code;
}

// A rule on a component instance is delegated to its owner. The instance
// itself has no JSX click handler. Reuse its scoped address resolver so a
// repeated master never activates a sibling with the same internal IDs.
function projectLogicKeyboard(source:string):string {
  if(!source.includes('function mountComponentLogic(')||source.includes('__rvRuleKeyboard')||
     !source.includes('addressCache')||!source.includes('const host'))return source;
  const mount=/scope\.addEventListener\(\s*['"]click['"]\s*,\s*interact\s*,\s*true\s*\);/;
  const cleanup=/scope\.removeEventListener\(\s*['"]click['"]\s*,\s*interact\s*,\s*true\s*\);/;
  if(!mount.test(source)||!cleanup.test(source))return source;
  const keyboard=`
  const __rvRuleKeyboard = new Map<HTMLElement,()=>void>();
  const clickIds = new Set(rules.filter(r=>r.trigger==='click').map(r=>r.sourceId));
  const wireKeys = () => {
    addressCache=null;
    const current = new Set<HTMLElement>();
    for(const id of clickIds){
      const el=host(id);
      if(!el)continue;
      current.add(el);
      if(__rvRuleKeyboard.has(el)||el.matches('button,input,textarea,select,a[href],summary,[contenteditable],[role],[tabindex]')||
         el.querySelector('a[href],button,input,select,textarea,[contenteditable=true],[tabindex]'))continue;
      el.setAttribute('role','button');
      el.tabIndex=0;
      let space=false;
      const cancel=()=>{space=false;};
      const key=(event:KeyboardEvent)=>{
        if(event.target!==el||event.defaultPrevented||event.altKey||event.metaKey||event.ctrlKey||
           el.closest('[disabled],[aria-disabled=true],[inert]')){cancel();return;}
        if(event.key!=='Enter'&&event.key!==' ')return;
        event.preventDefault();
        if(event.repeat)return;
        if(event.type==='keydown'){
          if(event.key==='Enter')el.click();else space=true;
        }else if(event.key===' '&&space){cancel();el.click();}
      };
      el.addEventListener('keydown',key);
      el.addEventListener('keyup',key);
      el.addEventListener('blur',cancel);
      __rvRuleKeyboard.set(el,()=>{
        el.removeEventListener('keydown',key);
        el.removeEventListener('keyup',key);
        el.removeEventListener('blur',cancel);
        if(el.getAttribute('role')==='button')el.removeAttribute('role');
        if(el.getAttribute('tabindex')==='0')el.removeAttribute('tabindex');
      });
    }
    for(const [el,remove] of __rvRuleKeyboard)if(!current.has(el)){remove();__rvRuleKeyboard.delete(el);}
  };
  const keyObserver = new MutationObserver(wireKeys);
  if(clickIds.size){
    wireKeys();
    keyObserver.observe(scope,{childList:true,subtree:true,attributes:true,attributeFilter:['data-revyme-logic-id','data-revyme-logic-owner-id']});
  }
  `;
  return source.replace(mount,m=>m+keyboard).replace(cleanup,m=>m+
    'keyObserver.disconnect();for(const remove of __rvRuleKeyboard.values())remove();__rvRuleKeyboard.clear();');
}
