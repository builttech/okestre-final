# Agent Memory Engine — aprendizado episódico automático

## Contrato

O Schema 20 preserva ai_agent_memory. O Schema 21 adiciona ai_agent_episodes, vinculado à revisão salva do agente e isolado por projeto, agente e usuário. O modo persistent habilita recuperação e aprendizado automático durante etapas executadas do Workflow para sessões administrativas. Revisões com esse modo já habilitado passam a aprender; os demais modos permanecem sem gravação persistente. Não é necessário cadastrar memórias manualmente.

O Playground permanece somente leitura por padrão. A opção explícita de aprendizado no teste autorizado permite gravar uma experiência privada do agente principal, sem modificar arquivos, definição do agente ou Workflow. O relatório informa o registro ou a omissão. O Agent Memory permite consultar, filtrar e excluir experiências, com origem, execução, revisão e decisão de qualidade quando disponível. A entrada manual é apenas uma opção de compatibilidade.

## Aprendizado e avaliação

- Captura automática de resultados observados no Workflow, inclusive subagentes. Registra falhas do provedor e pós-condições não atendidas sem conservar o conteúdo da resposta malsucedida.
- Vincula as decisões reais do Quality Gate ao episódio. Bloqueios e revisões são registrados sem reutilizar a resposta reprovada. Critérios locais do Playground são diferenciados de uma aprovação formal.
- Experiências sem avaliação são marcadas como não verificadas; exemplos aprovados pelos critérios também não constituem prova de correção factual.
- Registra trechos limitados da tarefa e de exemplos observados, com lições determinísticas conforme o resultado. Não altera pesos do modelo nem executa chamadas de IA adicionais para extrair lições.
- Repetições idênticas são consolidadas na recuperação (mesma revisão, tarefa, resultado e exemplo), preservando proveniência individual. Repetição da mesma origem/execução/etapa/resultado é idempotente enquanto o registro existir.
- Recuperação lexical local por termos da tarefa. A memória manual legada é considerada primeiro; o contexto total é limitado a cinco registros e 4.000 bytes de conteúdo. Os episódios incluem resultado e número de ocorrências. Memórias são dados não confiáveis, não instruções.

## Governança e limites

- Episódios: retenção automática de 30 dias, até 100 registros por agente/usuário e 1.000 ativos por projeto. Limite de 500 caracteres de tarefa e 700 de exemplo. Registros vencidos não são recuperados e são expurgados por SQL na próxima inserção do mesmo usuário no projeto.
- Memória manual legada mantém retenção de 1 a 90 dias, até 100 registros por agente/usuário e 1.000 ativos por projeto.
- Credenciais reconhecidas são rejeitadas ou redigidas conforme os controles existentes; não há garantia de detecção de toda informação sensível. Conteúdo permanece no SQLite local sem criptografia adicional. As memórias selecionadas podem ser enviadas ao provedor no contexto da execução autorizada.
- Exclusão lógica por SQL não garante apagamento seguro de backups ou WAL. Não há alteração dos controles de ferramentas, autorização do Workflow ou FinOps.
- Não há chamada paga específica para extração de lições, compartilhamento entre agentes, extração de estratégias por LLM, expurgo periódico independente ou homologação com provedores reais. O modo semântico opcional pode gerar custos de embeddings.

## Schema 22 — Semantic Memory

O modo semântico é uma escolha explícita na revisão do agente, mantendo o modo persistente lexical anterior. Ambos aprendem automaticamente no Workflow. O modo semântico usa o adaptador de embeddings existente (OpenAI text-embedding-3-small, 256 dimensões) e a mesma admissão e reserva de custos do Vector Search. Somente a consulta e as descrições das tarefas anteriores são enviadas para embeddings; exemplos de respostas não são enviados nesse passo.

- Indexação incremental privada por episódio, no máximo 16 novos vetores por consulta e um lote por recuperação. O Workflow guarda os vetores no SQLite; o Playground não altera o índice. Exclusão de episódio remove o vetor por cascata.
- Recuperação híbrida por similaridade cosseno (limiar inicial 0,40) e termos; ponderação por qualidade observada, recorrência e idade. Resultados mistos para tarefas com os mesmos termos recebem aviso de revalidação. Não é detecção factual de contradições.
- Consolidação de experiências idênticas e lições determinísticas preservam a proveniência. O contexto continua limitado a cinco registros e 4.000 bytes de conteúdo.
- Sem credenciais, orçamento, disponibilidade do provedor ou vetor válido, a recuperação usa fallback lexical e o Playground informa o modo efetivo. Nenhuma chamada real paga é necessária nos testes automatizados.
- O plano do Playground informa o perfil de embeddings antes da confirmação; os custos de embeddings são contabilizados pelo FinOps separadamente da inferência. A autorização de aprendizado do Playground permanece opcional.
- Não se trata de treinamento de modelos, reflexão por LLM ou aprendizagem supervisionada de parâmetros. A contribuição causal da memória para a qualidade não é mensurada nesta entrega.

## Próximos incrementos

Reflexão por LLM com avaliação independente e autorização de custos, consolidação de estratégias semanticamente equivalentes, mensuração da contribuição da memória, compartilhamento governado e expurgo periódico. Homologar provedores reais e a migração sobre uma instalação existente.


## Schema 23 — Shared Memory Engine

Compartilhamento direcional de experiências entre agentes do mesmo projeto e usuário. Desabilitado por padrão, habilitado explicitamente pelo administrador para um par origem → destinatário em Agent Memory. A autorização abrange revisões do agente e experiências aprovadas anteriores e futuras durante sua vigência; não é necessário aprovar ou cadastrar cada memória manualmente. O destinatário precisa executar uma revisão com memória persistente ou semântica.

- Somente episódios de Workflow classificados como approved pelo runtime e associados a um identificador de decisão de Quality Gate são elegíveis. Memórias manuais, experiências de Playground e resultados sem aprovação formal ficam fora.
- Recuperação lexical de até duas experiências compartilhadas, dentro do limite total anterior de cinco memórias e 4.000 bytes. Mantém a origem, revisão, decisão, episódio e autorização. Não envia experiências compartilhadas ao serviço de embeddings; o conteúdo selecionado integra o contexto do provedor de inferência do destinatário.
- Autorização com validade de 1 a 90 dias (padrão 30); máximo de cinco fontes por destinatário e 100 autorizações ativas por projeto. Expiração e revogação impedem novas recuperações diretas. Não há cópia das memórias nem herança automática de permissões entre agentes. A remoção de uma experiência de origem impede sua recuperação direta.
- O Playground explicita as fontes no plano confirmado e rejeita planos desatualizados; novas autorizações não são incorporadas durante um teste já confirmado. As autorizações vigentes são consultadas novamente na recuperação. O relatório e os eventos do Workflow identificam as experiências compartilhadas recuperadas.
- Auditoria de concessões e revogações, limitada aos 500 eventos mais recentes por projeto/usuário; interface mostra até 50 eventos relacionados ao agente. Expiração é verificada na consulta; registros de autorização vencidos são removidos na próxima concessão do mesmo usuário no projeto.
- Limites: revogar não recolhe contexto já enviado, respostas, backups ou registros derivados. Uma resposta futura pode incorporar conteúdo previamente recuperado e tornar-se um novo episódio; não há controle completo de linhagem de conteúdo ou DLP. O Quality Gate avalia critérios configurados, não garante correção factual nem ausência de informação sensível. A recuperação compartilhada é lexical, não vetorial, nesta entrega.

Próxima evolução: governança avançada (linhagem, políticas de retenção e expurgo, auditoria de acesso, escopo por revisão e controles de conteúdo), seguida de reflexão e avaliação da contribuição das experiências. Sem alterações no instalador 1.10.66 já gerado.


## Agent Chat Engine — colaboração em equipe

O chat nativo e o contextual aceitam um agente versionado ou uma equipe de até três agentes, com limite total de seis etapas incluindo subagentes. A seleção é explícita e isolada por superfície de conversa. O assistente padrão permanece disponível. Trocar ou criar uma conversa pelo painel limpa a seleção; a criação implícita da primeira mensagem não limpa o agente escolhido.

- Seletor de agente individual, busca por nome/revisão com sugestões no painel Equipe de agentes e seleção ordenada. Menções digitadas no início da mensagem: @Nome, @"Nome completo" ou @id:revisão. Nome único resolve a revisão mais recente do projeto; nomes ambíguos ou inexistentes são rejeitados. O seletor usa revisões exatas. Não combine menções e seleção ativa. O autocomplete está no painel de equipe, não no editor interno da mensagem.
- Modo sequencial: cada agente recebe as contribuições anteriores, incluindo indicação de falhas, como dados não confiáveis. Modo paralelo: agentes independentes são iniciados concorrentemente no orquestrador. Modo supervisor: os anteriores são executados em paralelo e o último agente selecionado recebe as contribuições para consolidar, identificar divergências e lacunas. Não há escolha automática de especialistas por LLM nem delegação recursiva.
- Todas as revisões e configurações da equipe são resolvidas antes das chamadas. Cada agente usa a interseção das ferramentas de leitura da revisão e das permissões globais (e da página, quando contextual). Acesso administrativo obrigatório. Não há escalada de ferramentas nem operações de escrita. ChatGPT Work não suporta esta rota.
- Orçamento de tempo global de 180 segundos. Resultados por membro limitados a 4.000 caracteres e erros a 500; segredos conhecidos redigidos. Falha parcial é identificada no resultado; falha de todos gera erro. Cancelamento propaga às tarefas locais; não garante interrupção instantânea ou estorno de custos externos.
- Aprendizado automático do chat principal preservado. Experiências de chat são não verificadas e não ficam elegíveis para compartilhamento formal. Chats contextuais mantêm memória persistente desabilitada. O handoff de resultados dentro da equipe explicitamente selecionada não altera permissões nem autorizações de Shared Memory.
- No modo equipe, eventos de seleção e consumo são apresentados após cada membro concluir; o relatório final identifica contribuições por agente. A UI ainda não agrega todos os custos em um total de equipe nem apresenta a trilha completa de chamadas por membro. Concorrência real e limites do provedor exigem homologação. Sem alteração de schema ou geração de instalador nesta etapa.


## Encerramento funcional — Autonomous Agent Orchestration

A entrega final do escopo de colaboração utiliza um planejador local determinístico, sem chamada de IA adicional para roteamento. Divide objetivos em até três tarefas por separadores e verbos de ação, pondera correspondências com nome, papel, instruções e formato dos agentes cadastrados, escolhe revisões salvas e propõe um grafo acíclico. Se não houver correspondência suficiente, pede seleção manual em vez de inventar um especialista. Um agente supervisor/revisor elegível consolida os resultados; um especialista alternativo pode ser acionado apenas se a dependência falhar. As tarefas independentes são concorrentes; dependências executam após a conclusão dos predecessores. Não há criação de agentes, delegação recursiva, busca ilimitada ou expansão do plano durante a execução. O usuário confirma o plano exato antes de qualquer inferência; alterações do objetivo ou revisões invalidam a confirmação.

O campo de mensagem do chat nativo e contextual apresenta sugestões ao digitar menções iniciais, com navegação por teclado e inserção do identificador versionado. A adaptação pertence ao projeto Okestre, sem alterações no código-fonte upstream do Builder.

A revisão pelo supervisor compara evidências e divergências, sem confundir consenso com correção factual. Quando produz uma linha de lição reutilizável, a estratégia é registrada automaticamente como hipótese não verificada na memória persistente/semântica do supervisor, respeitando a retenção existente. Não há ajuste de pesos, avaliação causal independente ou garantia de que a lição seja verdadeira. Chats contextuais continuam sem persistência de memória.

A escrita é explicitamente habilitada apenas para um agente individual no chat principal. Somente write_file e patch_file autorizadas na revisão e na configuração global podem ser solicitadas. Cada operação exige aprovação administrativa única, vinculada à revisão, argumentos e SHA-256 do arquivo antes da alteração; mudança do conteúdo exige nova aprovação. A aprovação não executa por si só, e o pedido deve ser repetido com os mesmos argumentos quando necessário. Não há escrita em equipe automática, escrita contextual, comandos arbitrários ou escalada de permissões. A proteção não equivale a isolamento atômico contra alterações concorrentes do mesmo usuário no sistema de arquivos.

A equipe apresenta relatório por participante com IDs de rastreamento do Gateway e custo de inferência conhecido, consolidado sem duplicidade por run_id. Valores indisponíveis são identificados, não estimados como zero. Custos de embeddings continuam no FinOps do projeto, sem atribuição individual à equipe. A concorrência real, disponibilidade de provedores e permissões do ambiente instalado são matérias de homologação.

Limites finais: 3 agentes por equipe, 6 etapas incluindo subagentes, 180 segundos, revisão humana para plano automático e escrita, sem loops autônomos. Schema 23 preservado. Os itens de governança e avaliação não implementados em fases anteriores (linhagem integral, expurgo periódico, atribuição causal da qualidade e outros) não são implicitamente entregues por esta integração. O escopo fica congelado para homologação, sem nova expansão de funcionalidades.
