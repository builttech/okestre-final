import fs from 'node:fs';
import path from 'node:path';
(function(root,fs,path){
function patch(file,edit){const f=path.join(root,'src',file),old=fs.readFileSync(f,'utf8').replace(/\r\n/g,'\n');const next=edit(old);if(next===old)throw Error('State contract changed: '+file);fs.writeFileSync(f,next);}
function rep(s,a,b){if(s.split(a).length!==2)throw Error('Expected unique anchor: '+a);return s.replace(a,()=>b);}
patch('code/variants/connection-config.ts',s=>{
 s=rep(s,'conditionExpression, conditionVariables, conditionValid,','conditionExpression, ruleVariables, conditionValid, statefulBranch, CURRENT_VARIANT,');
 s=rep(s,'const vars=conditionVariables(','const vars=ruleVariables(');
 s=rep(s,'!conditionValid(next.condition,vars,variants))','!conditionValid(next.condition,vars,variants)||(next.condition.actionOnly&&(!next.condition.actions?.length||next.to!==next.from)))');
 s=rep(s,'function rebuildConnections(code: string, connections: Connection[]): string {','function rebuildConnections(code: string, connections: Connection[]): string {\n  code=stripLocalState(code);');
 s=rep(s,'export function generateConnectionCode(code: string, connections: Connection[]): string {',String.raw`// Generated local state is private to each instance; preserve public props.
function stripLocalState(code:string):string {
 return code.replace(/\/\* @okestre-local-state:start \*\/[\s\S]*?\/\* @okestre-local-state:end \*\//g,'');
}
export function generateConnectionCode(code: string, connections: Connection[]): string {
  code=stripLocalState(code);`);
 s=rep(s,'  // 2b. (Re)build the inView chain effect from the current connection list.',String.raw`  const localNames=[...new Set(connections.flatMap(c=>(c.condition?.actions??[]).map(a=>a.variable)))];
  if(localNames.length){
    const available=ruleVariables(parseComponentInfoFromSource('components/Local.tsx',result,'state-codegen')?.props??[]);
    if(localNames.some(n=>!available.some(v=>v.name===n)||n===CURRENT_VARIANT||n.startsWith('__')||['constructor','prototype'].includes(n)))throw Error('Invalid local variable');
    if(connections.some(c=>c.condition&&!conditionValid(c.condition,available,parseVariantConfig(result).map(v=>v.name))))throw Error('Invalid state rule');
    const anchor=result.match(/const\s*\[variant,\s*setVariant\]\s*=\s*useState\(initialVariant\);/);
    if(!anchor)throw Error('Local state requires a standard component master');
    const at=result.indexOf(anchor[0])+anchor[0].length;
    const block='\n  /* @okestre-local-state:start */\n  const [__okestreLocal, __okestreSetLocal] = useState<Record<string, any>>({});\n'+
      localNames.map(n=>'  if (Object.prototype.hasOwnProperty.call(__okestreLocal, '+JSON.stringify(n)+')) '+n+' = __okestreLocal['+JSON.stringify(n)+'];').join('\n')+
      '\n  /* @okestre-local-state:end */\n';
    result=result.slice(0,at)+block+result.slice(at);
  }

  // 2b. (Re)build the inView chain effect from the current connection list.`);
 s=rep(s,'  const cases = conns.map(c => {',`  if(conns.some(c=>c.condition?.actions?.length)){
    const branches=conns.map(c=>{
      const body=c.condition?.actions?.length?statefulBranch(c.condition,c.to):
        '{ const _n = '+(c.condition?'('+conditionExpression(c.condition)+') ? '+JSON.stringify(c.to)+' : '+(c.condition.elseTo?JSON.stringify(c.condition.elseTo):'null'):JSON.stringify(c.to))+
        '; if (_n) '+((c.delay??0)>0?'setTimeout(() => setVariant(_n), '+Math.round((c.delay??0)*1000)+')':'setVariant(_n)')+'; return; }';
      return 'if (variant === '+JSON.stringify(c.from)+') '+body;
    }).join(' ');
    return (trigger==='blur'?'(event: React.FocusEvent<HTMLElement>) => { if (event.currentTarget.contains(event.relatedTarget as Node)) return; ':'() => { ')+branches+' }';
  }
  const cases = conns.map(c => {`);
 return s;
});
patch('editor/ui/ConnectionTypeModal.tsx',s=>{
 s=rep(s,'conditionVariables, conditionValid, operatorOptions,','conditionVariables, ruleVariables, actionsValid, CURRENT_VARIANT, type StateAction, conditionValid, operatorOptions,');
 s=rep(s,'  const variables=conditionVariables(props);','  const variables=ruleVariables(props);\n  const writable=variables.filter(v=>v.name!==CURRENT_VARIANT&&actionsValid([{kind:"set",variable:v.name,value:v.type==="boolean"?false:v.type==="number"?0:""}],variables));');
 s=rep(s,"useState(existing?.condition?'conditional':'transition')","useState(existing?.condition?.actionOnly?'state':existing?.condition?'conditional':'transition')");
 s=rep(s,"existing?.condition?.variable??variables[0]?.name??''","existing?.condition?.variable??conditionVariables(props)[0]?.name??''");
 s=rep(s,"  const [error,setError]=useState('');",`  const [error,setError]=useState('');
  const [actions,setActions]=useState<StateAction[]>(existing?.condition?.actions??[]);
  function addAction(){
    const v=writable[0];if(!v||actions.length>=8)return;
    setActions(a=>[...a,v.type==='boolean'?{kind:'toggle',variable:v.name}:{kind:'set',variable:v.name,value:v.type==='number'?0:''}]);
  }
  function updateAction(i:number,next:StateAction){setActions(a=>a.map((v,j)=>j===i?next:v));}
  const conditionalMode=mode!=='transition';`);
 s=rep(s,'  const condition:VariantCondition={variable,operator,value:variableType===','  const condition:VariantCondition=mode==="state"?{variable:CURRENT_VARIANT,operator:"eq",value:from,actionOnly:true,actions}:{variable,operator,value:variableType===');
 s=rep(s,"...(otherwise?{elseTo:otherwise}:{})};","...(otherwise?{elseTo:otherwise}:{}),...(actions.length?{actions}:{})};\n  const destination=mode==='state'?from:target;");
 s=rep(s,"otherwise!==target&&variants.some(v=>v.value===target)","(mode==='state'?actions.length>0:otherwise!==target)&&variants.some(v=>v.value===destination)");
 s=rep(s,"!(variableType==='number'&&value.trim()==='')","(mode==='state'||!(variableType==='number'&&value.trim()===''))");
 s=rep(s,"if(mode==='conditional'){","if(conditionalMode){");
 s=rep(s,"{from,to:target,trigger,sourceNode:sourceNodeId,condition}","{from,to:destination,trigger,sourceNode:sourceNodeId,condition}");
 s=rep(s,"existing, replaceDirect]);","existing, replaceDirect, destination, conditionalMode]);");
 s=rep(s,"if(v==='conditional'&&!CONDITIONAL_TRIGGERS","if(v!=='transition'&&!CONDITIONAL_TRIGGERS");
 s=rep(s,"{value:'conditional',label:'If / Else'}]","{value:'conditional',label:'If / Else'},{value:'state',label:'State actions'}]");
 s=rep(s,"options={mode==='conditional'?TRIGGER_OPTIONS","options={conditionalMode?TRIGGER_OPTIONS");
 s=rep(s,"{mode==='conditional'&&<>","{conditionalMode&&<>");
 s=rep(s,"mode==='conditional'?300:244","conditionalMode?340:244");
 s=rep(s,"mode==='conditional'?(creating?620:480):300","conditionalMode?Math.min(720,creating?650:520+actions.length*90):300");
 s=rep(s,"          <ToolRow label=\"If\">",`          <div className="flex flex-col gap-2 p-2 rounded-md border border-[var(--border-default)]">
            <div className="flex justify-between items-center"><span className="text-xs font-medium">{mode==='state'?'Actions':'Before condition'}</span><button type="button" disabled={!writable.length||actions.length>=8} className="text-xs text-[var(--text-primary)] disabled:opacity-40" onClick={addAction}>+ Add action</button></div>
            {(!writable.length||mode==='state')&&<button type="button" onClick={openCreateVariable} className="text-xs text-[var(--text-secondary)]">+ Create state variable</button>}
            {actions.map((a,i)=>{const v=writable.find(v=>v.name===a.variable);return <div key={i} className="flex flex-col gap-1 border-t border-[var(--border-default)] pt-2">
              <div className="flex justify-between items-center"><span className="text-xs text-[var(--text-secondary)]">Action {i+1}</span><div className="flex gap-2"><button type="button" aria-label={'Move action '+(i+1)+' up'} disabled={i===0} onClick={()=>setActions(prev=>{if(i===0)return prev;const next=[...prev];[next[i-1],next[i]]=[next[i],next[i-1]];return next;})}>↑</button><button type="button" aria-label={'Remove action '+(i+1)} onClick={()=>setActions(prev=>prev.filter((_,j)=>j!==i))}>×</button></div></div>
              <ToolRow label="Variable"><ToolSelect ariaLabel={'Action '+(i+1)+' variable'} value={a.variable} options={writable.map(v=>({value:v.name,label:v.label}))} onChange={n=>{const t=writable.find(v=>v.name===n);if(t)updateAction(i,t.type==='boolean'?{kind:'toggle',variable:n}:{kind:'set',variable:n,value:t.type==='number'?0:''});}}/></ToolRow>
              <ToolRow label="Action"><ToolSelect ariaLabel={'Action '+(i+1)+' type'} value={a.kind} options={[{value:'set',label:'Set variable'},...(v?.type==='boolean'?[{value:'toggle',label:'Toggle variable'}]:[])]} onChange={k=>updateAction(i,k==='toggle'?{kind:'toggle',variable:a.variable}:{kind:'set',variable:a.variable,value:v?.type==='boolean'?false:v?.type==='number'?0:''})}/></ToolRow>
              {a.kind==='set'&&<ToolRow label="Value">{v?.type==='boolean'?<ToolSelect ariaLabel={'Action '+(i+1)+' value'} value={String(a.value)} onChange={x=>updateAction(i,{...a,value:x==='true'})} options={[{value:'true',label:'True'},{value:'false',label:'False'}]}/>:<ToolInput ariaLabel={'Action '+(i+1)+' value'} text={v?.type!=='number'} value={String(a.value)} onChange={x=>updateAction(i,{...a,value:v?.type==='number'?Number(x):x})}/>}</ToolRow>}
            </div>;})}
          </div>
          {mode!=='state'&&<ToolRow label="If">`);
 s=rep(s,"setError('');}}/></ToolRow>\n          {creating&&","setError('');}}/></ToolRow>}\n          {creating&&");
 s=rep(s,'          <ToolRow label="Operator">','          {mode!==\'state\'&&<><ToolRow label="Operator">');
 s=rep(s,"          {!!conflict.length&&!conditionalConflict","          </>}\n          {!!conflict.length&&!conditionalConflict");
 s=rep(s,"value={operator} disabled={!variable||creating} options={operatorOptions(variableType)}","value={operator} disabled={!variable||creating} options={variable===CURRENT_VARIANT?operatorOptions('string').filter(o=>['eq','neq'].includes(o.value)):operatorOptions(variableType)}");
 s=rep(s,"setValue(variables.find(x=>x.name===v)?.type==='boolean'?'true':'');","setValue(v===CURRENT_VARIANT?from:variables.find(x=>x.name===v)?.type==='boolean'?'true':'');");
 s=rep(s,"{variableType==='boolean'?<ToolSelect ariaLabel=\"Condition value\"","{variable===CURRENT_VARIANT?<ToolSelect ariaLabel=\"Condition value\" value={value} onChange={setValue} options={variants}/>:variableType==='boolean'?<ToolSelect ariaLabel=\"Condition value\"");
 s=rep(s,"!variables.length?'Create a variable to enable this connection.':!variable?","mode==='state'&&!actions.length?'Add at least one action.':mode!=='state'&&!variable?");
 return s;
});
patch('canvas/ui/ArrowConnectors.tsx',s=>rep(s,'<strong>If / Else</strong>','<strong>{p.conditionNode.conn.condition?.actionOnly?"State actions":p.conditionNode.conn.condition?.actions?.length?"Actions + If / Else":"If / Else"}</strong>'));
})(process.argv[2],fs,path);
