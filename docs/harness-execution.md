# Harness 2.0 — Execução gerenciada

## Estado da implementação

O modo gerenciado é opcional e está disponível no agente nativo para uma tarefa avulsa ou um pacote de tarefas. Não substitui os fluxos legados nem certifica automaticamente o aceite funcional. Exige um workspace diretamente acessível ao runtime, sessão administrativa e permissões já existentes de leitura, escrita, patch e terminal.

## Preparação

Em Task Details, mantenha todos os campos oficiais. Declare os caminhos e comandos concretos, por exemplo:

    - **Identificação:** REQ-0001 / RF-0001-01 / ARC-0001
    - **Impacto técnico:** Arquivo autorizado: src/auth.py
      Arquivo autorizado: tests/test_auth.py
    - **Validação:** Teste obrigatório: python -m pytest tests/test_auth.py
      Compilação obrigatória: python -m py_compile src/auth.py

Os exemplos acima são apenas ilustrativos. Use os caminhos e comandos reais do projeto. Os comandos são comparados exatamente e não constituem um sandbox do sistema operacional. As autorizações críticas do terminal permanecem obrigatórias.

## Execução

1. Prepare e valide o pacote Harness, incluindo estimativas, dependências e arquiteturas.
2. No agente nativo, envie `/harness-executar TASK-RF-0001-01-001` com o identificador real.
3. Revise o escopo, a revisão dos documentos, os comandos e o provedor no painel de aprovação existente. Após aprovar, repita o comando.
4. A execução só aceita escritas nos arquivos autorizados e patches nas arquiteturas vinculadas. Os comandos precisam corresponder à declaração e à política de aprovação de ferramentas.
5. Depois de alterações no código, as validações anteriores ficam desatualizadas. A reconciliação arquitetural só é permitida após as validações declaradas retornarem código zero na geração atual.
6. Quando houver arquivos modificados e arquiteturas efetivamente reconciliadas, o runtime acrescenta registro factual ao histórico das arquiteturas editadas, sem inventar impacto em outros módulos.
7. Consulte os resultados em Task Details, seção Execução gerenciada e evidências. Os estados finais exigem revisão de validação, reconciliação ou aceite. O checkbox só é atualizado pelo Completion Controller após revisão humana dos critérios e da revisão executada. Tarefas legadas sem declarações de execução gerenciada preservam a marcação manual.

## Package Execution Engine

1. Prepare o pacote pelo fluxo existente. Todas as tarefas pendentes devem possuir Task Details, arquivos autorizados, comandos de validação, estimativas e arquiteturas válidas.
2. Envie `/harness-pacote` ao agente nativo. Revise e aprove a ordem topológica das tarefas, a revisão documental, os arquivos iniciais, os escopos e comandos de cada tarefa e a configuração do provedor.
3. Repita `/harness-pacote` após a aprovação. O servidor consome a autorização uma única vez, persiste o pacote assinado e inicia a primeira tarefa.
4. Revise o aceite individual em Task Details. Depois envie `/harness-continuar <ID_DO_PACOTE>` para iniciar a próxima tarefa. Não há execução automática em segundo plano.
5. Cada continuação verifica o projeto, usuário, configuração, inventário documental e hashes dos arquivos declarados. Somente alterações registradas pela execução filha autorizada (incluindo reconciliação e checkbox certificado) são incorporadas à revisão esperada do pacote. Mudanças externas exigem novo planejamento e aprovação.
6. Uma tentativa interrompida ou sem validações pode ser repetida (até três tentativas por tarefa) quando as mudanças parciais de código são integralmente explicadas pelo registro assinado e não há reconciliação parcial ou inconsistência. A nova tentativa recolhe as validações novamente. Alterações não explicadas bloqueiam a retomada.
7. Após o último aceite, envie a continuação para verificar o inventário final, a integridade dos arquivos e a estrutura do pacote sem tarefas pendentes. O pacote entra em `awaiting_final_validation` até que todos os comandos de validação declarados, sem duplicatas, sejam executados novamente na revisão final. Aprove cada comando crítico e repita `/harness-continuar <ID_DO_PACOTE>` até obter o resultado consolidado. Código de saída zero é obrigatório. Registros antigos que contenham apenas validação estrutural também precisam passar por essa etapa. A cobertura da regressão depende dos comandos definidos no planejamento.

O painel Task List do projeto apresenta os pacotes do usuário, a ordem, o progresso e o comando de continuação. Os checkpoints ficam em `.gitide/harness-packages/<project_id>/<user_id>/<id>.json`. GET /api/projects/{project_id}/harness/packages e GET /api/projects/{project_id}/harness/packages/{id} são consultas autenticadas. Um pacote concluído com revisões divergentes é apresentado como histórico desatualizado.

Limites iniciais: até 20 tarefas pendentes por pacote, 50 pacotes por usuário/projeto, 3 tentativas por tarefa e o limite de tamanho da autorização existente. Os checkboxes históricos anteriores ao pacote continuam sendo tratados como dependências legadas, não como certificações novas. A aprovação única refere-se à autorização de execução do pacote; preservam-se o aceite funcional por tarefa e as aprovações críticas do terminal.

## Completion Controller

- Abra Task Details → Execução gerenciada e evidências. O painel consulta os Quality Gates finais do registro assinado.
- Confira os campos Aceite e Definition of Done e indique, para cada arquitetura vinculada, reconciliação conferida ou ausência de impacto justificada. Preencha a justificativa, incluindo impacto por arquitetura. A decisão é humana e não é inferida de mensagens do agente.
- O backend revalida os hashes de todo o inventário de planejamento, arquivos autorizados, arquiteturas e os resultados dos comandos obrigatórios na geração atual. Alterações posteriores invalidam a revisão.
- Ao confirmar, o servidor persiste a intenção de conclusão assinada, modifica exclusivamente o checkbox da tarefa e persiste o estado completed. A repetição da mesma revisão é idempotente. Caso haja interrupção entre gravações, use Recuperar conclusão; divergências de arquivo bloqueiam a recuperação.
- Registros antigos sem a base de conclusão assinada devem ser executados novamente. Uma aprovação histórica não certifica revisões posteriores do código.
- GET e POST /api/projects/{project_id}/harness/runs/{run_id}/completion exigem sessão administrativa, identidade do projeto e revisão exata. Não são ferramentas disponíveis ao agente gerenciado.

## Persistência e evidências

Os checkpoints assinados ficam em `.gitide/harness-runs/<project_id>/<user_id>/<run_id>.json`. O servidor usa o mecanismo de assinatura e gravação atômica existente para os workflows. O registro contém hashes dos arquivos, resultados de comandos, revisões das arquiteturas, estado e identificador da execução do provedor, quando disponível. Não persiste saída bruta de comandos.

A API autenticada permite consultar uma execução ou listar as últimas execuções da tarefa no mesmo projeto e usuário. Um registro em andamento sem processo ativo é apresentado como interrompido; não há reexecução automática.

## Limitações de homologação

- A autorização gerenciada está vinculada à revisão do planejamento para uma tarefa ou um pacote. O avanço é sequencial por comando explícito após o aceite, não um serviço autônomo.
- A aprovação humana das ferramentas críticas continua separada da aprovação do planejamento.
- Código de saída zero comprova o resultado do comando declarado, não o aceite semântico nem cobertura suficiente.
- A reconciliação automática registra fatos nas arquiteturas editadas pelo agente, não descobre sozinha toda a arquitetura do software.
- O escopo de arquivos é aplicado às ferramentas gerenciadas; comandos de shell aprovados continuam sujeitos às permissões do sistema. Não há garantia de isolamento de todos os seus efeitos.
- O bloqueio de execuções simultâneas é local ao processo; ainda falta homologar concorrência entre processos e o ambiente MCP remoto.
- O fechamento certificado e a recuperação da gravação final foram integrados para o modo gerenciado. A retomada em pacote é restrita às alterações de código assinadas e sem inconsistências; a retomada de reconciliação parcial, os caminhos de exclusão/restauração de documentos e todos os efeitos possíveis de shell/edições externas ainda não estão integralmente protegidos. A ausência de impacto requer avaliação humana; não é inferida automaticamente.
