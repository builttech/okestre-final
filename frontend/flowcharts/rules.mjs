const ID=/^[A-Za-z_][A-Za-z0-9_]*$/;
export function validRules(rules){return rules===undefined||(Array.isArray(rules)&&rules.length<=100&&new Set(rules.map(r=>r?.id)).size===rules.length&&rules.every(r=>r&&ID.test(r.id)&&(r.title===undefined||typeof r.title==='string'&&r.title.length<=160&&!/[\r\n]/.test(r.title))&&typeof r.text==='string'&&r.text.length<=10000&&(r.nodeId===null||typeof r.nodeId==='string'&&ID.test(r.nodeId))));}
export function rulesSource(rules){
  if(!rules?.length)return '';
  if(!validRules(rules))throw Error('Regras inválidas.');
  return '\n%% REGRAS\n'+rules.map(r=>`%% Regra ${r.id} | Nó: ${r.nodeId||'fluxo'}\n`+(r.title?'%% Nome: '+r.title+'\n':'')+r.text.replace(/\r\n?/g,'\n').split('\n').map(line=>'%% | '+line).join('\n')).join('\n\n')+'\n%% FIM DAS REGRAS\n';
}
export function extractRules(source){
  const lines=source.replace(/\r\n?/g,'\n').split('\n'),rules=[],kept=[];let inside=false,closed=false,current;
  for(const line of lines){
    if(line==='%% REGRAS'){if(inside||closed)throw Error('Use uma única seção de regras.');inside=true;continue;}
    if(!inside){kept.push(line);continue;}
    if(line==='%% FIM DAS REGRAS'){inside=false;closed=true;continue;}
    const match=line.match(/^%% Regra ([A-Za-z_][A-Za-z0-9_]*) \| Nó: ([A-Za-z_][A-Za-z0-9_]*)$/);
    if(match){current={id:match[1],nodeId:match[2]==='fluxo'?null:match[2],lines:[]};rules.push(current);continue;}
    if(line.startsWith('%% Nome: ')&&current&&current.title===undefined&&!current.lines.length){current.title=line.slice(9);continue;}
    if(line.startsWith('%% | ')&&current){current.lines.push(line.slice(5));continue;}
    if(!line.trim())continue;
    throw Error('Na seção de regras, use “%% Regra regra1 | Nó: n1” e “%% | texto”.');
  }
  if(inside)throw Error('Feche a seção de regras com %% FIM DAS REGRAS.');
  const result=rules.map(({lines,...r})=>({...r,text:lines.join('\n')}));
  if(!validRules(result))throw Error('Use até 100 regras, com até 10.000 caracteres por nota e IDs únicos.');
  return {source:kept.join('\n'),rules:result};
}
