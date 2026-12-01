import React from 'react';
import {createRoot} from 'react-dom/client';
import {ReactFlowProvider} from '@xyflow/react';
import {App, shared} from './editor.jsx';
import {TYPES, errors} from './project-contract.mjs';

const PATH='.documents/flow/flow.mmd', META='.documents/flow/flow.editor.json';
const MARK='%% okestre-execution-v1: ';
const shapes={trigger:'stadium',stage:'rect',condition:'diamond',approval:'round',test:'rect',deploy:'subroutine',end:'stadium'};
const copy=x=>JSON.parse(JSON.stringify(x));
const fields=type=>Object.fromEntries(Object.entries(TYPES[type].fields).map(([key,spec])=>[key,spec[1]==='select'?spec[2][0]:'']));
function canonical(graph,name,status='draft') {
    const ids=new Map(graph.nodes.map(n=>[n.id,/^n_[a-z0-9_]+$/.test(n.id)?n.id:'n_'+n.id.toLowerCase()]));
    return {version:1,name,status,nodes:graph.nodes.map(n=>({id:ids.get(n.id),type:n.data.executionType,title:n.data.label,x:n.position.x,y:n.position.y,fields:n.data.fields||{}})),
        edges:graph.edges.map(e=>({from:ids.get(e.source),to:ids.get(e.target),label:e.label||''})),
        rules:(graph.rules||[]).map(r=>({...r,nodeId:r.nodeId?ids.get(r.nodeId):null}))};
}
function sourceOf(graph){
    const numbered=shared.numberGraph(graph).graph;
    const metadata=Object.fromEntries(numbered.nodes.map(n=>[n.id,{type:n.data.executionType,fields:n.data.fields||{}}]));
    return shared.sourceOf(graph)+MARK+JSON.stringify(metadata)+'\n';
}
function validGraph(graph){return shared.validGraph(graph)&&graph.nodes.length<=100&&graph.edges.length<=200&&graph.nodes.every(n=>TYPES[n.data.executionType]&&n.data.fields&&Object.values(n.data.fields).every(v=>typeof v==='string'));}
async function parse(source,existing=null){
    let metadata={};
    source=source.replace(/^%% okestre-execution-v1: (.+)\n?/m,(_,json)=>{metadata=JSON.parse(json);return '';});
    const graph=await shared.parse(source,existing);
    const oldAliases=existing?shared.numberGraph(existing).mapping:null;
    graph.nodes=graph.nodes.map(n=>{
        const old=existing?.nodes.find(x=>x.id===n.id);
        const info=metadata[oldAliases?.get(n.id)||n.id];
        const type=info?.type||old?.data.executionType||'stage';
        if(!TYPES[type])throw Error('Tipo de nó de execução inválido.');
        return {...n,data:{...n.data,shape:shapes[type],executionType:type,fields:info?.fields||old?.data.fields||fields(type)}};
    });
    if(!validGraph(graph))throw Error('Metadados de execução inválidos.');
    return graph;
}
function initial(){
    const kinds=['trigger','stage','test','end'];
    const nodes=kinds.map((type,i)=>({id:'n_'+(i+1),type:'shape',position:{x:i*260,y:50},data:{shape:shapes[type],executionType:type,label:TYPES[type].label,fields:fields(type)}}));
    nodes[1].data.fields.instructions='Implementar a tarefa autorizada e registrar os arquivos alterados.';
    nodes[2].data.fields.instructions='Executar os testes pertinentes e registrar as evidências.';
    nodes[3].data.fields.instructions='Apresentar resultados, evidências e pendências.';
    return shared.layout({direction:'LR',nodes,edges:nodes.slice(0,-1).map((n,i)=>({id:'e'+i,source:n.id,target:nodes[i+1].id,label:''})),rules:[]});
}
async function load(project){
    let source;
    try{source=(await shared.read(project,PATH)).content;}catch(e){if(e.status===404)return {graph:initial(),name:'Fluxo do projeto',exists:false,status:'Crie e salve o fluxo do projeto.'};throw e;}
    const legacy=source.split('\n').find(l=>l.startsWith('%% okestre-flow-v1: '));
    const data=legacy?JSON.parse(legacy.slice('%% okestre-flow-v1: '.length)):JSON.parse((await shared.read(project,META)).content);
    if(!legacy&&data.mermaid!==source)throw Error('Mermaid e metadados divergem. Os arquivos foram preservados.');
    if(data.version!==1||!['draft','active'].includes(data.status)||typeof data.name!=='string'||!Array.isArray(data.nodes)||!Array.isArray(data.edges))throw Error('Fluxo inválido.');
    let graph=data.editor?.graph;
    if(graph){
        if(!validGraph(graph))throw Error('Dados visuais inválidos.');
        const expected=canonical(graph,data.name,data.status);
        if(sourceOf(graph)!==source||JSON.stringify(expected.nodes)!==JSON.stringify(data.nodes)||JSON.stringify(expected.edges)!==JSON.stringify(data.edges))throw Error('Metadados de execução inconsistentes.');
    }else{
        graph={direction:'LR',nodes:data.nodes.map(n=>{if(!TYPES[n.type])throw Error('Tipo de nó inválido.');return {id:n.id,type:'shape',position:{x:n.x,y:n.y},data:{shape:shapes[n.type],executionType:n.type,label:n.title,fields:n.fields}};}),edges:data.edges.map((e,i)=>({id:'e'+i,source:e.from,target:e.to,label:e.label})),rules:[]};
        if(!validGraph(graph))throw Error('Fluxo inválido.');
    }
    return {graph,name:data.name,exists:true,status:data.status==='active'?'Fluxo ativo para orientar a IA.':'Rascunho carregado.'};
}
async function save(project,graph,name,active){
    const data=canonical(graph,name,active?'active':'draft');
    const problems=errors(data);
    if(active&&problems.length)throw Error(problems.join(' '));
    const source=sourceOf(graph),metadata=JSON.stringify({...data,mermaid:source,editor:{graph:copy(graph)},updated_at:new Date().toISOString()},null,2);
    if(source.length>200000||metadata.length>250000)throw Error('Fluxo excede o limite de tamanho.');
    await shared.write(project,META,metadata+'\n');
    await shared.write(project,PATH,source);
}
const adapter={path:PATH,title:'Fluxo do projeto',shapes:Object.fromEntries(Object.entries(TYPES).map(([key,type])=>[key,type.label])),nodeShape:type=>shapes[type],fields,initial,sourceOf,parse,validGraph,load,save,validate:(g,name)=>errors(canonical(g,name)),
    renderFields(node,edit){const type=node.data.executionType;return <>
        <label>Tipo do nó<select aria-label="Tipo do nó" value={type} onChange={e=>edit({executionType:e.target.value})}>{Object.entries(TYPES).map(([key,t])=><option key={key} value={key}>{t.label}</option>)}</select></label>
        {Object.entries(TYPES[type].fields).map(([key,[label,kind,options]])=><label key={key}>{label}{kind==='select'?<select aria-label={label} value={node.data.fields[key]||''} onChange={e=>edit({fields:{...node.data.fields,[key]:e.target.value}})}>{options.map(v=><option key={v}>{v}</option>)}</select>:kind==='textarea'?<textarea aria-label={label} maxLength={4000} value={node.data.fields[key]||''} onChange={e=>edit({fields:{...node.data.fields,[key]:e.target.value}})}/>:<input aria-label={label} maxLength={4000} value={node.data.fields[key]||''} onChange={e=>edit({fields:{...node.data.fields,[key]:e.target.value}})}/>}</label>)}
    </>;}
};
createRoot(document.getElementById('project-flow-app')).render(<ReactFlowProvider><App adapter={adapter}/></ReactFlowProvider>);
