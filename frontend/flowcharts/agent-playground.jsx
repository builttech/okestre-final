import React,{useEffect,useRef,useState} from 'react';
import './agent-playground.css';

async function request(project,path,body,signal){
 const response=await fetch('/api/projects/'+encodeURIComponent(project)+'/agent-playground'+path,{headers:{...getHeaders(),'Content-Type':'application/json'},cache:'no-store',signal,...(body===undefined?{}:{method:'POST',body:JSON.stringify(body)})});
 const data=await response.json();
 if(!response.ok)throw Error(typeof data.detail==='string'?data.detail:'Não foi possível executar o teste.');
 return data;
}
const money=n=>n==null?'—':new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL',maximumFractionDigits:6}).format(n/1e6);
const duration=n=>n==null?'—':(n/1000).toLocaleString('pt-BR',{maximumFractionDigits:2})+' s';
const count=n=>n==null?'—':n.toLocaleString('pt-BR');
const costs={unknown:'Não conhecido',fx_missing:'Configure o câmbio no FinOps',estimated:'Estimado',reconciled:'Reconciliado',codex_account:'Consumo da conta Codex'};
export function AgentPlayground({project,versions,onBack}){
 const [ref,setRef]=useState(''),[prompt,setPrompt]=useState(''),[expected,setExpected]=useState(''),[jsonRequired,setJsonRequired]=useState(false),[plan,setPlan]=useState(null),[report,setReport]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [learn,setLearn]=useState(false);
 const controller=useRef(null);
 useEffect(()=>()=>controller.current?.abort(),[]);
 const selected=versions.find(v=>v.agent_id+':'+v.revision===ref);
 function change(value){setRef(value);setPlan(null);setReport(null);setError('');setLearn(false);}
 async function check(){
  if(!ref||busy)return;setBusy(true);setError('');setReport(null);setPlan(null);const ac=new AbortController();controller.current=ac;
  try{const result=await request(project,'?agent_ref='+encodeURIComponent(ref),undefined,ac.signal);if(!ac.signal.aborted)setPlan(result.stages);}
  catch(e){if(!ac.signal.aborted)setError(e.message);}
  finally{if(!ac.signal.aborted)setBusy(false);}
 }
 async function run(){
  if(!plan||busy||!prompt.trim())return;
  if(!confirm('Executar este teste real sem alterar arquivos ou Workflow? Pode consumir créditos do provedor.'+(learn?' O resultado será processado automaticamente para memória persistente.':'')))return;
  setBusy(true);setError('');setReport(null);const ac=new AbortController();controller.current=ac;
  try{const result=await request(project,'',{agent_ref:ref,prompt:prompt.trim(),expected:expected.trim(),json_required:jsonRequired,confirm:true,confirmed_plan:plan,learn},ac.signal);if(!ac.signal.aborted)setReport(result);}
  catch(e){if(!ac.signal.aborted){setError(e.message);setPlan(null);}}
  finally{if(!ac.signal.aborted)setBusy(false);}
 }
 function download(){
  if(!report)return;const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='okestre-agent-test.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 return <div className="fc-root ap-root"><header className="fc-header"><div><h2>Agent Playground <span className="fc-badge">SOMENTE LEITURA</span></h2><p>Teste uma versão salva sem alterar o Workflow.</p></div><div className="fc-actions"><button disabled={busy} onClick={onBack}>← Agentes</button><button disabled={!report||busy} onClick={download}>Exportar resultado</button></div></header>
 <div className="ap-layout"><section className="ap-config"><article className="ap-card"><h3>Configuração do teste</h3><label>Agente versionado<select aria-label="Agente para testar" value={ref} disabled={busy} onChange={e=>change(e.target.value)}><option value="">Selecione uma revisão salva</option>{versions.map(v=><option key={v.agent_id+':'+v.revision} value={v.agent_id+':'+v.revision}>{v.name} · v{v.revision}</option>)}</select></label><button disabled={!selected||busy} onClick={check}>Verificar plano</button>
 {plan&&<div className="ap-plan">{plan.map(s=><div key={s.slot}><strong>{s.slot}. {s.name}</strong><small>{s.provider} · {s.model||'Modelo padrão'}</small><small>Consultas: {s.tools.join(', ')||'Nenhuma ferramenta'}</small>{s.memory_access==='private_read'&&<small>Memória privada: leitura de informações relevantes</small>}{s.shared_memory_grants?.length>0&&<small>Memória compartilhada: {s.shared_memory_grants.length} fonte(s) autorizada(s) · {s.shared_memory_grants.map(g=>versions.find(v=>v.agent_id===g.source_id)?.name||g.source_id).join(', ')}</small>}{s.memory_embedding_profile&&<small className="ap-alert">Embeddings OpenAI: consulta e descrições de tarefas anteriores; consumo sujeito ao FinOps.</small>}{s.excluded_writes.length>0&&<small className="ap-alert">Escrita excluída: {s.excluded_writes.join(', ')}</small>}</div>)}</div>}
 <label>Entrada de teste<textarea aria-label="Entrada de teste" rows={6} maxLength={4000} disabled={busy} value={prompt} onChange={e=>setPrompt(e.target.value)} placeholder="Descreva a tarefa para este agente…"/></label>
 <h3>Critérios locais opcionais</h3><label>Texto obrigatório na resposta<textarea aria-label="Texto obrigatório na resposta" rows={2} maxLength={2000} disabled={busy} value={expected} onChange={e=>setExpected(e.target.value)}/></label><label className="ap-check"><input type="checkbox" disabled={busy} checked={jsonRequired} onChange={e=>setJsonRequired(e.target.checked)}/> Exigir objeto JSON válido</label>
 {plan?.[plan.length-1]?.memory_access==='private_read'&&<label className="ap-check"><input type="checkbox" checked={learn} disabled={busy} onChange={e=>setLearn(e.target.checked)}/> Aprender automaticamente com este teste (grava experiência privada)</label>}
 <p className="ap-note">Não altera arquivos, agentes ou fluxos. O teste utiliza as permissões globais e pode gerar consumo. Não certifica aprovação do Quality Gate.</p><button className="fc-primary" disabled={!plan||!prompt.trim()||busy} onClick={run}>{busy?'Processando…':'Executar teste real'}</button>{error&&<p role="alert" className="ap-alert">{error}</p>}</article></section>
 <section className="ap-results" aria-live="polite">{!report?<article className="ap-card ap-empty"><h3>{busy?'Processando teste ou plano':'Resultado da execução'}</h3><p>{busy?'O resultado será exibido após o retorno do servidor.':'Selecione uma versão, verifique o plano e informe a entrada.'}</p></article>:<>
 <div className="ap-kpis"><article className="ap-card"><small>Execução</small><strong>{report.status==='completed'?'Concluída':'Interrompida'}</strong></article><article className="ap-card"><small>Duração total</small><strong>{duration(report.duration_ms)}</strong></article><article className="ap-card"><small>Etapas observadas</small><strong>{report.stages.length}</strong></article><article className="ap-card"><small>Qualidade local</small><strong>{report.quality?(report.quality.passed?'Aprovada':'Reprovada'):'Não avaliada'}</strong></article></div>
 {report.learning&&<p className="ap-note">Aprendizado: {report.learning.status==='recorded'?'Experiência registrada automaticamente':'Experiência não registrada (política, limite ou armazenamento)'}.</p>}{report.error&&<p className="ap-alert" role="alert">{report.error}</p>}<article className="ap-card"><h3>Resposta do agente</h3><pre>{report.answer??'Nenhuma resposta final disponível.'}</pre>{report.truncated&&<p>Exibição limitada a 12.000 caracteres.</p>}{report.quality&&report.quality.checks.map(c=><p key={c.kind}>{c.kind==='contains'?'Texto obrigatório':'Objeto JSON'}: {c.passed?'Atendido':'Não atendido'}</p>)}</article>
 <article className="ap-card"><h3>Consumo e custo de inferência</h3><div className="ap-table"><table><thead><tr><th>Agente</th><th>Tokens</th><th>Duração</th><th>Ferramentas</th><th>Custo BRL</th></tr></thead><tbody>{report.stages.map(s=><tr key={s.slot}><td>{s.name}<small>{s.provider} · {s.status}</small>{s.run_id&&<small title={s.run_id}>Trace: {s.run_id}</small>}{s.memory_retrieval&&<small>Recuperação: {({hybrid:'Híbrida',lexical:'Lexical',lexical_fallback:'Lexical (fallback)'})[s.memory_retrieval.mode]||s.memory_retrieval.mode}</small>}{s.shared_memory_refs?.length>0&&<small title={s.shared_memory_refs.map(r=>r.id).join(', ')}>Experiências compartilhadas: {s.shared_memory_refs.length}</small>}{s.memory_ids&&<small title={s.memory_ids.join(', ')}>Memórias recuperadas: {s.memory_ids.length}</small>}</td><td>{count(s.usage?.total_tokens)}<small>{s.usage?.usage_kind||'Não disponível'}</small></td><td>{duration(s.duration_ms)}</td><td>{s.tool_calls}</td><td>{money(s.inference_brl_micro)}<small>{costs[s.cost_status]}</small></td></tr>)}</tbody></table></div><p className="ap-note">Valores atribuídos à inferência pelo identificador do Gateway; embeddings não incluídos. Tokens Codex são observações da conta, não custo em reais.</p></article>
 <article className="ap-card"><h3>Ferramentas observadas</h3>{report.events.length?report.events.map((e,i)=><div className="ap-event" key={i}><small>Etapa {e.slot}</small><strong>{e.tool}</strong><span>{e.type==='tool_call'?'Chamada':'Retorno recebido'}</span></div>):<p>Nenhuma chamada observada.</p>}<small>Até 100 eventos; argumentos e resultados brutos omitidos.</small></article>
 <article className="ap-card"><h3>Referências recuperadas</h3>{report.references.length?report.references.map((e,i)=><div className="ap-event" key={i}><small>Etapa {e.slot} · {e.mode||'Modo não identificado'}</small><strong>{e.path}</strong><span>{e.citation} · linhas {e.start_line??'—'}–{e.end_line??'—'}</span></div>):<p>Nenhuma referência observada no retorno de ferramentas.</p>}<small>Identificadores de evidência, não verificação de veracidade.</small></article></>}</section></div></div>;
}
