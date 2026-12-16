/* Native chat-only mention picker; no changes to the upstream Builder composer. */
(() => {
 const origin=window.__OKESTRE_BUILDER__?.parentOrigin;
 if(!origin||parent===window)return;
 let versions=[], enabled=false, menu=null, active=0, matches=[], input=null, range=null;
 const selector='[data-testid="agent-composer"] textarea';
 const anchorObserver=new ResizeObserver(()=>{
  if(!input||!menu)return;
  const bounds=input.getBoundingClientRect();
  menu.style.maxHeight=Math.max(0,Math.min(300,bounds.top-16))+'px';
  menu.style.top=Math.max(8,bounds.top-menu.offsetHeight-8)+'px';
  menu.style.left=Math.max(8,Math.min(bounds.left,innerWidth-menu.offsetWidth-8))+'px';
 });
 function close(){anchorObserver.disconnect();menu?.remove();menu=null;matches=[];input=null;range=null;}
 function pick(i){
  const v=matches[i];if(!v||!input||!range)return;
  const field=input,token='@'+v.agent_id+':'+v.revision+' ';
  const value=field.value.slice(0,range.start)+token+field.value.slice(range.end);
  const pos=range.start+token.length;
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(field,value);
  close();field.focus();field.setSelectionRange(pos,pos);field.dispatchEvent(new Event('input',{bubbles:true}));
 }
 function draw(){
  if(!menu)return;
  menu.replaceChildren();
  matches.forEach((v,i)=>{
   const button=document.createElement('button');button.type='button';button.setAttribute('role','option');button.setAttribute('aria-selected',String(i===active));button.textContent=v.name+' · v'+v.revision;
   button.style.cssText='display:block;width:100%;border:0;border-radius:5px;text-align:left;padding:8px;color:inherit;background:'+(i===active?'var(--shell-active,#334155)':'transparent')+';cursor:pointer;overflow:hidden;text-overflow:ellipsis;white-space:nowrap';
   button.addEventListener('mousedown',e=>e.preventDefault());button.addEventListener('click',()=>pick(i));menu.append(button);
  });
 }
 function refresh(field){
  if(!enabled||!field.matches(selector)||field.disabled){close();return;}
  const before=field.value.slice(0,field.selectionStart);
  // Only leading @ tokens are invocation syntax; ignore ordinary emails and prose.
  const match=/^\s*(?:(?:@(?:[a-f0-9]{32}:\d+|"[^"]+"|[^\s@]+))\s+)*@([^\s@"]*)$/.exec(before);
  if(!match){close();return;}
  const q=match[1].toLocaleLowerCase();
  const found=versions.filter(v=>v.name.toLocaleLowerCase().includes(q)).slice(0,8);
  if(!found.length){close();return;}
  close();input=field;matches=found;active=0;range={start:before.lastIndexOf('@'),end:field.selectionStart};
  const rect=field.getBoundingClientRect();menu=document.createElement('div');menu.setAttribute('role','listbox');menu.setAttribute('aria-label','Sugestões de agentes');menu.dataset.okestreAgentMentions='true';
  const height=Math.min(300,found.length*36+12),width=Math.max(160,Math.min(rect.width,360,innerWidth-16));
  menu.style.cssText='position:fixed;z-index:999999;left:'+Math.max(8,Math.min(rect.left,innerWidth-width-8))+'px;top:'+Math.max(8,rect.top-height-6)+'px;width:'+width+'px;max-height:300px;overflow:auto;padding:5px;border:1px solid var(--shell-border,#64748b);border-radius:8px;background:var(--shell-panel,#1f2937);color:var(--shell-text,#f8fafc);box-shadow:0 8px 20px #0004;font:13px system-ui';
  document.body.append(menu);draw();
  if(field.closest('[data-workspace-chat]'))anchorObserver.observe(field);
 }
 // Compact controls in the existing composer footer. The parent owns selection state.
 let configuration=null,signature='',toolbar=null,trigger=null,popover=null,teamOpen=false,searchText='',pending=false;
 const style=document.createElement('style');
 style.textContent=`
 .ok-agent-toolbar{display:flex;align-items:center;min-width:0;max-width:52%;flex:0 1 auto;}
 .ok-agent-trigger{display:flex;align-items:center;gap:6px;min-width:0;max-width:100%;height:28px;padding:0 8px;border:1px solid transparent;border-radius:6px;color:var(--shell-muted,var(--text-secondary,#a3a3a3));background:transparent;font:500 12px/1.4 var(--shell-font,system-ui);cursor:pointer}
 .ok-agent-trigger svg{flex:none;width:14px;height:14px}
 .ok-agent-trigger span{overflow:hidden;white-space:nowrap;text-overflow:ellipsis;min-width:0}
 .ok-agent-trigger:hover,.ok-agent-trigger[aria-expanded=true]{background:var(--shell-hover,#ffffff12);color:var(--shell-text,#eee)}
 .ok-agent-trigger[data-active=true]{border-color:var(--shell-border,#555);color:var(--shell-text,#eee)}
 .ok-agent-trigger:disabled{opacity:.5;cursor:default}
 .ok-agent-popover{position:fixed;z-index:999998;box-sizing:border-box;width:min(350px,calc(100vw - 16px));max-height:min(410px,calc(100vh - 16px));overflow:auto;overscroll-behavior:contain;border:1px solid var(--shell-border,#555);border-radius:10px;padding:14px;display:grid;gap:10px;background:var(--shell-panel,#252525);color:var(--shell-text,#eee);box-shadow:0 12px 36px #0004;font:400 12px/1.45 var(--shell-font,system-ui)}
 .ok-agent-popover h3{font-size:13px;font-weight:600;margin:0}
 .ok-agent-popover header{display:flex;align-items:center;justify-content:space-between;gap:8px}
 .ok-agent-popover label{display:grid;gap:5px;font-weight:500}
 .ok-agent-popover small{display:block;color:var(--shell-muted,#aaa);font-size:11px;font-weight:400;overflow-wrap:anywhere}
 .ok-agent-popover select,.ok-agent-popover input[type=search]{box-sizing:border-box;width:100%;min-width:0;padding:8px;border:1px solid var(--shell-border,#555);border-radius:6px;background:var(--shell-bg,#161616);color:inherit;font:inherit;outline:none}
 .ok-agent-popover input[type=checkbox]{width:15px;height:15px;flex:none;margin:1px 0;accent-color:var(--shell-text,#eee)}
 .ok-agent-popover .ok-agent-check{display:flex;align-items:flex-start;gap:8px;font-weight:400}
 .ok-agent-popover button{border:0;border-radius:6px;background:transparent;color:inherit;font:inherit;padding:6px;cursor:pointer}
 .ok-agent-popover button:hover{background:var(--shell-hover,#ffffff12)}
 .ok-agent-popover :is(button,select,input,summary):focus-visible,.ok-agent-trigger:focus-visible{outline:2px solid var(--shell-muted,#aaa);outline-offset:2px}
 .ok-agent-popover details{border-top:1px solid var(--shell-border,#555);padding-top:10px;min-width:0}
 .ok-agent-popover details summary{cursor:pointer;font-weight:600}
 .ok-agent-popover details[open]{display:grid;gap:8px}
 .ok-agent-members,.ok-agent-suggestions{display:grid;gap:4px}
 .ok-agent-members>div{display:flex;align-items:center;justify-content:space-between;gap:8px;min-width:0;border-radius:6px;background:var(--shell-hover,#ffffff12);padding:4px 8px}
 .ok-agent-members span{min-width:0;overflow-wrap:anywhere}
 .ok-agent-suggestions button{text-align:left;overflow-wrap:anywhere}
 .ok-agent-popover :disabled{opacity:.5;cursor:default}
 @media(max-width:480px){.ok-agent-toolbar{max-width:50%}.ok-agent-trigger{gap:4px;padding:0 5px;font-size:11px}.ok-agent-trigger svg{width:12px;height:12px}}
 `;
 document.head.append(style);
 const refOf=v=>v.agent_id+':'+v.revision;
 const nameOf=ref=>{const v=versions.find(v=>refOf(v)===ref);return v?v.name+' · v'+v.revision:'Revisão indisponível';};
 function element(tag,cls,content){const e=document.createElement(tag);if(cls)e.className=cls;if(content!=null)e.textContent=content;return e;}
 function closePopover(restore=false){popover?.remove();popover=null;trigger?.setAttribute('aria-expanded','false');if(restore)trigger?.focus();}
 function placePopover(){
  if(!popover||!trigger)return;
  const rect=trigger.getBoundingClientRect(),w=popover.offsetWidth,h=popover.offsetHeight;
  popover.style.left=Math.max(8,Math.min(rect.left,innerWidth-w-8))+'px';
  popover.style.top=Math.max(8,Math.min(rect.top-h-8,innerHeight-h-8))+'px';
 }
 function intent(action,values={}){
  if(!configuration?.ready||configuration.running||pending)return;
  pending=true;parent.postMessage({type:'okestre:agent-configure',action,...values},origin);
 }
 function toggle(label,value,action){
  const row=element('label','ok-agent-check'),input=element('input');input.type='checkbox';input.checked=!!value;input.disabled=configuration.running;
  input.onchange=()=>intent(action,{value:input.checked});row.append(input,document.createTextNode(label));return row;
 }
 function renderPopover(){
  if(!popover||!configuration)return;
  const c=configuration,refs=c.teamRefs||[],scroll=popover.scrollTop;
  const focused=document.activeElement,focusSearch=focused?.getAttribute('aria-label')==='Buscar agente para equipe';
  popover.replaceChildren();
  const head=element('header'),title=element('h3','','Agente da conversa'),dismiss=element('button','','×');
  dismiss.type='button';dismiss.setAttribute('aria-label','Fechar configuração de agentes');dismiss.onclick=()=>closePopover(true);head.append(title,dismiss);popover.append(head);
  const label=element('label','','Assistente ou agente');
  const select=element('select');select.setAttribute('aria-label','Agente da conversa');select.add(new Option('Assistente padrão',''));
  for(const v of versions)select.add(new Option(nameOf(refOf(v)),refOf(v)));
  select.value=c.selectedAgent||'';select.disabled=c.running;select.onchange=()=>intent('select',{ref:select.value});label.append(select);popover.append(label);
  const execLabel=element('label','','Ambiente de execução'),execution=element('select');execution.setAttribute('aria-label','Ambiente de execução');
  for(const [value,label] of [['backend','Backend · ferramentas do projeto'],['frontend','Frontend · operação visual'],['auto','Automático · roteamento inicial']])execution.add(new Option(label,value));
  execution.value=c.executionMode||'backend';execution.disabled=c.running;execution.onchange=()=>intent('execution',{value:execution.value});execLabel.append(execution);popover.append(execLabel);
  if(execution.value!=='backend')popover.append(element('small','','Frontend: assistente ou agentes versionados, com ações visuais confirmadas. Equipes operam em sequência na mesma interface. Automático decide antes da execução.'));
  popover.append(toggle('Planejamento automático',c.autoPlan,'auto'));
  if(c.autoPlan)popover.append(element('small','','Propõe um plano de até 3 agentes. Você confirma antes da execução.'));
  if(!c.contextual&&c.selectedAgent&&!c.autoPlan)popover.append(toggle('Permitir escrita com aprovação por arquivo',c.agentWrite,'write'));
  const team=element('details');team.open=teamOpen||refs.length>0;
  team.append(element('summary','','Equipe de agentes'+(refs.length?' ('+refs.length+')':'')));
  team.ontoggle=()=>{teamOpen=team.open;placePopover();};
  const members=element('div','ok-agent-members');
  refs.forEach(ref=>{const row=element('div'),name=element('span','',nameOf(ref)),remove=element('button','','Remover');remove.type='button';remove.disabled=c.running;remove.setAttribute('aria-label','Remover '+nameOf(ref));remove.onclick=()=>intent('remove',{ref});row.append(name,remove);members.append(row);});
  team.append(members);
  const search=element('input');search.type='search';search.placeholder='Buscar agente por nome';search.setAttribute('aria-label','Buscar agente para equipe');search.value=searchText;search.disabled=c.running||refs.length>=3;team.append(search);
  const suggestions=element('div','ok-agent-suggestions');team.append(suggestions);
  function suggest(){
   suggestions.replaceChildren();const q=search.value.replace(/^@/,'').trim().toLocaleLowerCase();if(!q)return;
   const found=versions.filter(v=>v.name.toLocaleLowerCase().includes(q)&&!refs.some(r=>r.split(':')[0]===v.agent_id)).slice(0,8);
   for(const v of found){const button=element('button','','@'+nameOf(refOf(v)));button.type='button';button.disabled=c.running||refs.length>=3;button.onclick=()=>{searchText='';intent('add',{ref:refOf(v)});};suggestions.append(button);}
   if(!found.length)suggestions.append(element('small','','Nenhum agente encontrado.'));
   placePopover();
  }
  search.oninput=()=>{searchText=search.value;suggest();};
  const modeLabel=element('label','','Modo da equipe'),mode=element('select');mode.setAttribute('aria-label','Modo da equipe');
  for(const [value,label] of [['sequential','Sequencial · handoff'],['parallel','Paralelo · independente'],['supervisor','Supervisor · último consolida']])mode.add(new Option(label,value));
  mode.value=c.teamMode||'sequential';mode.disabled=c.running;mode.onchange=()=>intent('mode',{value:mode.value});modeLabel.append(mode);team.append(modeLabel,element('small','','Até 3 agentes, na ordem adicionada.'));popover.append(team);
  popover.append(element('small','',c.contextual?'Consulta restrita à página, sem memória persistente.':'Use @ no início da mensagem para mencionar agentes com revisão fixa.'));
  suggest();popover.scrollTop=scroll;if(focusSearch&&!search.disabled)search.focus({preventScroll:true});placePopover();
 }
 function mountComposer(){
  const field=document.querySelector(selector),composer=field?.closest('[data-testid="agent-composer"]');
  if(!composer||!configuration?.ready)return;
  const send=composer.querySelector('[data-testid="agent-send"],[data-testid="agent-stop"]');
  const footer=send?.parentElement;
  const group=footer?.firstElementChild;
  if(!group||group===send)return;
  if(toolbar?.parentElement!==group){
   toolbar?.remove();closePopover();
   toolbar=element('div','ok-agent-toolbar');toolbar.dataset.okestreAgentToolbar='true';
   trigger=element('button','ok-agent-trigger');trigger.type='button';trigger.setAttribute('aria-label','Configurar agente da conversa');trigger.setAttribute('aria-haspopup','dialog');trigger.setAttribute('aria-expanded','false');
   trigger.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="7" width="14" height="12" rx="3"/><path d="M12 7V4m-2 0h4M9 12h.01M15 12h.01M9 16h6"/></svg><span></span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
   trigger.onclick=()=>{
    if(popover){closePopover();return;}
    close();teamOpen=(configuration.teamRefs||[]).length>0;searchText='';
    popover=element('section','ok-agent-popover');popover.setAttribute('role','dialog');popover.setAttribute('aria-label','Configuração de agentes');document.body.append(popover);
    trigger.setAttribute('aria-expanded','true');renderPopover();popover.querySelector('select')?.focus({preventScroll:true});
   };
   toolbar.append(trigger);group.append(toolbar);
  }
  const c=configuration,refs=c.teamRefs||[];
  const label=c.autoPlan?'Planejamento automático':refs.length?'Equipe · '+refs.length:c.selectedAgent?nameOf(c.selectedAgent):'Assistente padrão';
  const mode=c.executionMode||'backend',shown=label+(mode==='frontend'?' · Frontend':mode==='auto'?' · Auto':'');
  const textNode=trigger.querySelector('span');if(textNode.textContent!==shown)textNode.textContent=shown;
  trigger.title='Agente da conversa: '+shown;trigger.dataset.active=String(!!(c.selectedAgent||c.autoPlan||refs.length||mode!=='backend'));trigger.disabled=c.running;
  if(c.running)closePopover();
 }
 const observer=new MutationObserver(mountComposer);observer.observe(document.body,{childList:true,subtree:true});
 document.addEventListener('pointerdown',e=>{if(popover&&!popover.contains(e.target)&&!trigger?.contains(e.target))closePopover();},true);
 document.addEventListener('keydown',e=>{if(popover&&e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();closePopover(true);}},true);
 addEventListener('resize',placePopover);
 addEventListener('scroll',placePopover,true);
 addEventListener('message',e=>{
  if(e.source!==parent||e.origin!==origin||e.data?.type!=='okestre:agent-mentions')return;
  versions=Array.isArray(e.data.versions)?e.data.versions.filter(v=>typeof v.name==='string'&&/^[a-f0-9]{32}$/.test(v.agent_id)&&Number.isInteger(v.revision)&&v.revision>=1&&v.revision<=30):[];
  const nextSignature=JSON.stringify([versions,e.data.enabled,e.data.configuration]);
  const changed=nextSignature!==signature;signature=nextSignature;
  enabled=!!e.data.enabled;configuration=e.data.configuration||null;
  const wasPending=pending;pending=false;
  if(changed){close();mountComposer();}
  if((changed||wasPending)&&popover)renderPopover();
 });
 document.addEventListener('input',e=>{if(e.target instanceof HTMLTextAreaElement&&e.target.matches(selector))refresh(e.target);},true);
 document.addEventListener('keydown',e=>{
  if(!menu||e.target!==input||e.isComposing)return;
  if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();close();}
  else if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();e.stopImmediatePropagation();active=(active+(e.key==='ArrowDown'?1:matches.length-1))%matches.length;draw();}
  else if((e.key==='Enter'&&!e.shiftKey)||e.key==='Tab'){e.preventDefault();e.stopImmediatePropagation();pick(active);}
 },true);
 document.addEventListener('pointerdown',e=>{if(menu&&!menu.contains(e.target)&&e.target!==input)close();},true);
 addEventListener('resize',close);
 parent.postMessage({type:'okestre:agent-mentions-request'},origin);
})();
