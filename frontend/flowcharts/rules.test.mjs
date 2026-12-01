import test from 'node:test';
import assert from 'node:assert/strict';
import {extractRules,rulesSource,validRules} from './rules.mjs';
test('readable rule section preserves multiline text and node scope',()=>{
  const rules=[{id:'regra1',nodeId:'n2',text:'E-mail obrigatório.\n\nRejeitar duplicados.\n%% REGRAS\n<script>não executar</script>'},{id:'regra2',nodeId:null,text:'Regra do fluxo inteiro'}];
  const code='flowchart TB\n n2["Cadastro"]\n';
  const source=code+rulesSource(rules),parsed=extractRules(source);
  assert.deepEqual(parsed.rules,rules);assert.equal(parsed.source.trim(),code.trim());assert.ok(source.includes('%% Regra regra1 | Nó: n2'));
  assert.deepEqual(extractRules(source.replace(/\n/g,'\r\n')).rules,rules);
});
test('empty notes persist; diagrams without rules remain unchanged',()=>{
  assert.equal(rulesSource([]),'');assert.equal(rulesSource(undefined),'');
  assert.deepEqual(extractRules('flowchart TB\nn1["Início"]'),{source:'flowchart TB\nn1["Início"]',rules:[]});
  const rules=[{id:'regra1',nodeId:'n1',text:''}];assert.deepEqual(extractRules(rulesSource(rules)).rules,rules);
});
test('malformed, duplicate and oversized rules are refused without silent loss',()=>{
  const rule={id:'regra1',nodeId:'n1',text:'Uma regra'};
  assert.equal(validRules([rule,rule]),false);
  assert.equal(validRules([{...rule,text:'x'.repeat(10001)}]),false);
  assert.throws(()=>extractRules('%% REGRAS\n%% Regra regra1 | Nó: n1\n%% | texto'));
  assert.throws(()=>extractRules('%% REGRAS\ntexto sem comentário\n%% FIM DAS REGRAS'));
  assert.throws(()=>extractRules(rulesSource([rule])+rulesSource([rule])));
});

test('named rules roundtrip while older unnamed rules remain valid',()=>{
  const named=[{id:'regra1',nodeId:'n2',title:'Cadastro | Validar e-mail',text:'Obrigatório'}];
  const source=rulesSource(named);
  assert.ok(source.includes('%% Nome: Cadastro | Validar e-mail'));
  assert.deepEqual(extractRules(source).rules,named);
  assert.equal(validRules([{...named[0],title:'linha\nindevida'}]),false);
  assert.equal(validRules([{...named[0],title:'x'.repeat(161)}]),false);
  const legacy='%% REGRAS\n%% Regra regra1 | Nó: n2\n%% | Regra antiga\n%% FIM DAS REGRAS';
  assert.deepEqual(extractRules(legacy).rules,[{id:'regra1',nodeId:'n2',text:'Regra antiga'}]);
});
