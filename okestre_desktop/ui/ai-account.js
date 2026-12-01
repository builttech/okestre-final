(()=>{
 const provider=document.getElementById('agent-provider');
 if(!provider||!window.OKESTRE_DESKTOP_KEY)return;
 const panel=document.createElement('section');panel.className='ok-ai-account';panel.id='ok-ai-account';
 panel.innerHTML='<div class="ok-ai-account-heading"><strong>Codex · Conta ChatGPT</strong><span class="ok-ai-account-badge" role="status"></span></div><div class="ok-ai-account-identity" hidden><strong></strong><p></p></div><p class="ok-ai-account-message" role="status"></p><div class="ok-ai-account-actions"></div><div class="ok-ai-account-install" hidden><p>Instale o Codex CLI oficial com Node.js/npm, ou consulte a documentação. Depois, clique em Verificar conexão.</p><code>npm install -g @openai/codex</code><a href="https://developers.openai.com/codex/cli" target="_blank" rel="noopener noreferrer">Documentação de instalação</a></div><p>O login é feito no navegador oficial. Este perfil é independente do Codex usado fora do Okestre. O consumo pertence à sua conta ChatGPT, sujeito aos limites e elegibilidade do plano.</p>';
 provider.closest('.form-group').after(panel);
 const badge=panel.querySelector('.ok-ai-account-badge'),identity=panel.querySelector('.ok-ai-account-identity'),message=panel.querySelector('.ok-ai-account-message'),actions=panel.querySelector('.ok-ai-account-actions'),install=panel.querySelector('.ok-ai-account-install');
 const apiNote=document.createElement('p');apiNote.className='ok-ai-account';apiNote.textContent='OpenAI API: utilize sua própria chave. As requisições são cobradas separadamente do plano ChatGPT. Não há troca automática de provedor.';document.getElementById('agent-apikey-group').after(apiNote);
 let state={status:'unknown'},busy=false,timer;
 const names={unknown:'Não verificado',checking:'Verificando',connected:'Conectado',disconnected:'Não conectado',different_auth:'Outra autenticação',missing:'CLI não encontrado',pending:'Aguardando login',failed:'Login não concluído',error:'Indisponível'};
 function button(label,action,primary=false){const b=document.createElement('button');b.type='button';b.className='btn '+(primary?'btn-primary':'btn-secondary');b.textContent=label;b.disabled=busy;b.onclick=action;actions.append(b);}
 function render(){
  panel.hidden=false;apiNote.hidden=provider.value!=='openai';apiNote.style.display=apiNote.hidden?'none':'';
  badge.textContent=busy?'Verificando…':names[state.status]||'Indisponível';badge.dataset.state=state.status;
  identity.hidden=state.status!=='connected';identity.querySelector('strong').textContent=state.email||'Conta ChatGPT conectada';identity.querySelector('p').textContent=state.plan?'Plano: '+state.plan:'Plano não informado pelo Codex.';
  message.textContent=state.message||({pending:'Conclua a autenticação no navegador. A conexão será reconhecida automaticamente.',connected:'Conta reconhecida pelo Codex. O acesso aos modelos depende do seu plano.',disconnected:'Conecte sua conta para utilizar o agente.',unknown:'Verifique a instalação e a conexão.'}[state.status]||'');
  install.hidden=state.status!=='missing';actions.replaceChildren();
  if(state.status==='pending'){button('Abrir navegador novamente',()=>run('codex_reopen'));button('Cancelar',()=>run('codex_cancel'));}
  else if(state.status==='connected'){button('Verificar conexão',()=>run('codex_status'));button('Desconectar',()=>{if(confirm('Desconectar a conta do Okestre? Encerre antes as operações de IA em andamento.'))run('codex_disconnect');});}
  else {if(state.status!=='missing')button('Conectar Codex',()=>run('codex_connect'),true);button('Verificar conexão',()=>run('codex_status'));}
  window.dispatchEvent(new CustomEvent('okestre:codex-account',{detail:{status:state.status}}));
 }
 async function run(action){
  if(busy)return;
  clearTimeout(timer);busy=true;render();
  try{
   const response=await fetch('/desktop/action',{method:'POST',headers:{'Content-Type':'application/json','X-Desktop-Key':window.OKESTRE_DESKTOP_KEY},body:JSON.stringify({action})});
   const result=await response.json();if(!response.ok||!result.ok)throw Error('Falha na operação de conta.');
   state=result.data;
  }catch{state={status:'error',message:'Não foi possível consultar a conexão local. Tente novamente.'};}
  finally{busy=false;render();if(state.status==='pending')timer=setTimeout(()=>run('codex_status'),2000);}
 }
 provider.addEventListener('change',()=>{render();if(provider.value==='codex-cli'&&state.status!=='pending')run('codex_status');});
 const settings=document.getElementById('tab-settings');
 if(settings)new MutationObserver(()=>{if(settings.classList.contains('active')&&state.status!=='pending')run('codex_status');}).observe(settings,{attributes:true,attributeFilter:['class']});
 document.querySelector('[data-settings-tab-target="agent-config"]')?.addEventListener('click',()=>{if(state.status!=='pending')run('codex_status');});
 window.okestreCodexAccount={open(){switchTab('tab-settings');document.querySelector('[data-settings-tab-target="agent-config"]')?.click();panel.scrollIntoView({block:'nearest'});if(state.status!=='pending')run('codex_status');},status:()=>state.status};
 render();
 if(settings?.classList.contains('active'))run('codex_status');
})();
