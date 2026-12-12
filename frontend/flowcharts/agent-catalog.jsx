import React,{useState,useRef} from 'react';

export function AgentCatalog({catalog,draft,busy,project,onCreate,onOpen,onResume,onImport,onPlayground,onMemory}){
 const [filter,setFilter]=useState('all'),[search,setSearch]=useState(''),[mine,setMine]=useState(false),[sort,setSort]=useState('recent'),[menu,setMenu]=useState(false),[templates,setTemplates]=useState(false),[help,setHelp]=useState(false),[error,setError]=useState('');
 const file=useRef(null),menuRef=useRef(null);
 const rows=[...catalog.agents.map(a=>({...a,draft:false})),...(draft?[{name:draft.name||'Novo agente',agent_id:'local-draft',draft:true,created_by_me:true,created_at:draft.updatedAt}]:[])].filter(a=>(filter==='all'||(filter==='draft'?a.draft:!a.draft))&&(!mine||a.created_by_me)&&a.name.toLocaleLowerCase('pt-BR').includes(search.toLocaleLowerCase('pt-BR'))).sort((a,b)=>sort==='name'?a.name.localeCompare(b.name,'pt-BR'):(Date.parse(b.created_at)||0)-(Date.parse(a.created_at)||0));
 const create=kind=>{setMenu(false);setTemplates(false);onCreate(kind);};
 const date=value=>{const d=new Date(value);return Number.isNaN(d.getTime())?'':d.toLocaleString('pt-BR');};
 async function upload(e){const f=e.target.files?.[0];e.target.value='';if(!f)return;setError('');try{if(f.size>256*1024)throw Error('O arquivo deve ter até 256 KB.');await onImport(JSON.parse(await f.text()));}catch(err){setError(err instanceof SyntaxError?'Arquivo JSON inválido.':err.message);}}
 return <section className="as-agent-catalog">
  <header className="as-catalog-heading"><h2>Agentes</h2><button className="as-help-link" onClick={()=>setHelp(v=>!v)} aria-expanded={help}>Saiba mais sobre Agentes ↗</button></header>
  {help&&<div className="as-catalog-help">Agentes reúnem papel, instruções, modelo e ferramentas reutilizáveis no Workflow. Publicados são versões salvas e disponíveis para vinculação. Rascunhos são alterações mantidas nesta sessão; salve uma versão antes de fechar o aplicativo.</div>}
  <div className="as-catalog-controls">
   <div className="as-catalog-tabs" role="group" aria-label="Filtrar agentes">{[['all','Todos',null],['published','Publicados',catalog.agents.length],['draft','Rascunhos',draft?1:0]].map(([key,label,count])=><button key={key} aria-pressed={filter===key} onClick={()=>setFilter(key)}>{label}{count!==null&&<span>{count}</span>}</button>)}</div>
   <label className="as-search"><span aria-hidden="true">⌕</span><input aria-label="Pesquisar agentes pelo nome" placeholder="Pesquisar agentes pelo nome" value={search} onChange={e=>setSearch(e.target.value)}/></label>
   <label className="as-mine"><input type="checkbox" checked={mine} onChange={e=>setMine(e.target.checked)}/>Criados por mim</label>
   <div className="as-catalog-right"><select aria-label="Ordenar agentes" value={sort} onChange={e=>setSort(e.target.value)}><option value="recent">Última modificação</option><option value="name">Nome (A–Z)</option></select>
    <div className="as-create" ref={menuRef} onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setMenu(false);}} onKeyDown={e=>{if(e.key==='Escape'){setMenu(false);menuRef.current?.querySelector('button')?.focus();}}}>
     <button className="as-create-trigger" disabled={!project||busy} aria-expanded={menu} aria-haspopup="menu" onClick={()=>setMenu(v=>!v)}>＋ Criar <span aria-hidden="true">⌄</span></button>
     {menu&&<div className="as-create-menu" role="menu"><button role="menuitem" onClick={()=>create('blank')}>＋ Criar do zero</button><button role="menuitem" onClick={()=>{setMenu(false);setTemplates(true);}}>◇ Criar do modelo</button><button role="menuitem" onClick={()=>{setMenu(false);file.current?.click();}}><span>↥ Importar agente</span><small>Definição do Okestre em JSON</small></button></div>}
    </div>
   </div>
  </div>
  <input ref={file} type="file" accept=".json,application/json" hidden aria-label="Arquivo de agente" onChange={upload}/>
  <div className="as-catalog-utilities"><button disabled={!project||busy||!catalog.versions.length} onClick={onPlayground}>Agent Playground</button><button disabled={!project||busy||!catalog.agents.length} onClick={onMemory}>Agent Memory</button></div>
  {error&&<p role="alert">{error}</p>}
  {templates&&<section className="as-templates" aria-label="Modelos de agentes"><header><strong>Criar do modelo</strong><button aria-label="Fechar modelos" onClick={()=>setTemplates(false)}>×</button></header><p>Escolha um ponto de partida. Revise as instruções e salve uma versão para usar no Workflow.</p>{[['analyst','Analista funcional','Requisitos, regras e critérios de aceite.'],['reviewer','Revisor técnico','Análise de código, riscos e recomendações.'],['writer','Documentador','Documentação baseada nas evidências do projeto.']].map(([key,title,description])=><button key={key} onClick={()=>create(key)}><strong>{title}</strong><small>{description}</small></button>)}</section>}
  <div className="as-cards as-agent-grid">{rows.map(a=><article className="as-agent-card" key={a.agent_id}><span className="as-card-state">{a.draft?'RASCUNHO':'PUBLICADO'}</span><button className="as-card-open" aria-label={a.draft?'Continuar rascunho':'Abrir editor →'} title={a.name} disabled={busy} onClick={()=>a.draft?onResume():onOpen(a)}><span className="as-agent-avatar" aria-hidden="true">{a.name.slice(0,2).toLocaleUpperCase('pt-BR')}</span><h3>{a.name}</h3></button><footer><span>{a.draft?'Nesta sessão':'Versão '+a.revision}</span><time>{date(a.created_at)}</time></footer></article>)}</div>
  {!rows.length&&<div className="as-catalog-empty"><strong>{search||mine||filter!=='all'?'Nenhum agente neste filtro':'Crie seu primeiro agente'}</strong><p>{search||mine||filter!=='all'?'Altere a busca ou os filtros para ver outros agentes.':'Comece do zero, escolha um modelo ou importe uma definição.'}</p></div>}
 </section>;
}
