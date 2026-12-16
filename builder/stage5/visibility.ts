import {parse} from '@babel/parser';
import traverse from '@babel/traverse';
import * as t from '@babel/types';

// An initially absent target has no DOM address. Let the owning component
// handle only these static visibility guards. Keep dynamic conditions intact.
export function visibilityProjection(source:string):string{
 if(!source.includes('useRevymeComponentLogic')||!source.includes('false')||source.includes('__rvVisible'))return source;
 const ast=parse(source,{sourceType:'module',plugins:['typescript','jsx']});
 const edits:{at:number;end:number;text:string}[]=[];
 traverse(ast,{VariableDeclarator(p){
  const {id,init}=p.node;
  if(!t.isCallExpression(init)||!t.isIdentifier(init.callee,{name:'useRevymeComponentLogic'})||!t.isIdentifier(id))return;
  const stmt=p.parentPath,owner=stmt.parentPath;
  if(!owner?.isBlockStatement()||!owner.parentPath.isFunction()||stmt.node.end==null)return;
  const targets=new Set<string>(),deferred=new Set<string>();
  p.traverse({ObjectExpression(q){
   const props=new Map<string,string>();
   for(const prop of q.node.properties){
    if(t.isObjectProperty(prop)&&t.isStringLiteral(prop.value)){
     if(t.isIdentifier(prop.key))props.set(prop.key.name,prop.value.value);
     if(t.isStringLiteral(prop.key))props.set(prop.key.value,prop.value.value);
    }
   }
   if(props.get('kind')==='show'&&props.get('targetId'))targets.add(props.get('targetId')!);
  }});
  owner.traverse({Function(q){q.skip();},LogicalExpression(q){
   const {left,right,operator}=q.node;
   if(operator!=='&&'||!t.isBooleanLiteral(left,{value:false})||!t.isJSXElement(right)||left.start==null||left.end==null)return;
   for(const attr of right.openingElement.attributes){
    if(!t.isJSXAttribute(attr)||!['data-id','data-revyme-logic-id','__revymeLogicId'].includes(String(attr.name.name))||!t.isStringLiteral(attr.value))continue;
    const key=attr.value.value;
    if(!targets.has(key))continue;
    deferred.add(key);
    edits.push({at:left.start,end:left.end,text:'__rvVisible.has('+JSON.stringify(key)+')'});
    break;
   }
  }});
  if(!deferred.size)return;
  const scope=id.name;
  const hook=`
  const [__rvVisible,setRvVisible]=__rvVisibilityReact.useState(()=>new Set<string>());
  __rvVisibilityReact.useLayoutEffect(()=>{
   const __rvOwner=Array.from(document.querySelectorAll('[data-revyme-logic-scope]')).find(n=>n.getAttribute('data-revyme-logic-scope')===${scope});
   if(!__rvOwner)return;
   const ids=new Set(${JSON.stringify([...deferred])});
   const receive=(event:Event)=>{
    const {targetId,kind}=(event as CustomEvent).detail;
    if(!ids.has(targetId))return;
    event.preventDefault();
    setRvVisible(current=>{
     if(current.has(targetId)===(kind==='show'))return current;
     const next=new Set(current);
     if(kind==='show')next.add(targetId);else next.delete(targetId);
     return next;
    });
   };
   __rvOwner.addEventListener('revyme:visibility',receive);
   return ()=>__rvOwner.removeEventListener('revyme:visibility',receive);
  },[${scope}]);
`;
  edits.push({at:stmt.node.end,end:stmt.node.end,text:hook});
 }});
 if(!edits.length)return source;
 const pos=ast.program.directives.slice(-1)[0]?.end??0;
 edits.push({at:pos,end:pos,text:"\nimport * as __rvVisibilityReact from 'react';\n"});
 for(const edit of edits.sort((a,b)=>b.at-a.at))source=source.slice(0,edit.at)+edit.text+source.slice(edit.end);
 return source;
}

export function visibilityRuntime(source:string){
 if(source.includes('revyme:visibility'))return source;
 return source.replace(/const\s+el\s*=\s*host\(\s*a\.targetId\s*\)\s*;\s*if\s*\(\s*!el\s*\)/,anchor=>
  "if((a.kind==='show'||a.kind==='hide')&&!scope.dispatchEvent(new CustomEvent('revyme:visibility',{cancelable:true,detail:a})))return;\n"+anchor)
 .replace(/else\s+el\.style\.removeProperty\(['"]display['"]\);/,m=>m+
  "if(!hidden&&getComputedStyle(el).display==='none')el.style.setProperty('display','revert','important');");
}
