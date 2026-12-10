# AgentFlow nativo do Okestre

O editor de Fluxo do projeto agora oferece execução pelo painel Executar / histórico.
Salve e ative o fluxo antes de iniciar. Os arquivos Mermaid e editor JSON existentes
continuam sendo a definição oficial e não são migrados destrutivamente.

## Comportamento implementado

- Código AgentFlow JSON versionado, canvas e propriedades editam o mesmo grafo.
  Mermaid continua disponível para importação/exportação; a sintaxe proprietária
  `agentflow TB` da referência não é interpretada por este editor.
- Trigger inicia uma execução manual; etapa, teste e fim usam o agente nativo.
- Provedor por etapa: configuração global, Codex CLI ou OpenAI API; modelo opcional.
- Ferramentas são uma lista explícita, intersectada com as permissões da IA.
  Disponíveis: read_file, git_status, git_branches, qa_get_annotation,
  qa_list_annotations, write_file, patch_file. Não habilita ferramentas desativadas.
- Escrita sempre exige aprovação humana por etapa, mesmo sem um nó de aprovação.
- Condições, pré-condições e pós-condições aceitam exclusivamente:
  `arquivo existe: .documents/nome.md`, `arquivo ausente: .documents/nome.md`,
  `pedido contém: texto`, `pedido não contém: texto`. Não executam expressões livres.
- Regras textuais orientam o modelo. Somente as condições acima, limites e
  permissões de ferramentas são fiscalizados deterministicamente.
- Checkpoints assinados por usuário/projeto, resultados limitados, histórico,
  decisões, consumo reportado pelo provedor e estados por nó.
- Limites: seis chamadas de IA por rodada, 300 segundos, 100 nós, 100 execuções.
- Retomada rejeita mudanças no grafo, pedido e configuração de ferramentas/modelo.
  Etapas concluídas não são repetidas. Etapas interrompidas podem ter realizado
  efeitos parciais: confira os arquivos antes de retomar; escrita pede aprovação
  novamente. Cancelar não desfaz uma operação já concluída ou em andamento numa
  ferramenta síncrona.
- `.git*`, `.env*`, symlinks e caminhos fora do projeto são bloqueados para operações
  de arquivo do AgentFlow. Nenhum commit/push é realizado pelo executor.

## Limites desta entrega

Não há agendamento, subfluxos, execução de terminal, deploy automático ou conectores
MCP arbitrários. Nós Deploy são preservados ao editar, mas impedem iniciar a execução,
com diagnóstico explícito. Nós Teste fazem análise com as ferramentas habilitadas;
não afirmam executar comandos. A integração real com a conta Codex/API depende da
configuração do usuário; a validação automatizada utiliza provedor simulado.

## Validação

`python -m pytest tests/test_agentflow.py tests/test_workflow_execution.py tests/test_agentflow_browser.py -q`

Frontend: `npm.cmd run build:project-flow --prefix frontend/flowcharts`.
O instalador Electron precisa ser recompilado separadamente para distribuir a mudança.
