# Consumo do Codex no agente nativo

O adaptador `gitide_server/ai/codex.py` aplica limites locais por execução:

- Pedido atual: até 24.000 caracteres, rejeitado sem chamar o modelo quando excedido.
- Histórico: até 16.000 caracteres de mensagens completas, priorizando o primeiro pedido e as mensagens recentes. Omissões são informadas ao modelo e no indicador. A conversa salva não é apagada. Não há resumo gerado por outro modelo.
- Leitura: no máximo 200 linhas por chamada `read_file`.
- Resultados: até 8.000 caracteres por chamada e 48.000 no conjunto. Conteúdo truncado recebe um envelope JSON explícito; não deve ser usado como arquivo completo.
- Execução: 12 tentativas de ferramentas, incluindo argumentos inválidos; a terceira chamada consecutiva idêntica é bloqueada. Prazo máximo de 180 segundos.
- Tokens: interrupção quando uma notificação cumulativa do Codex informa 60.000 ou mais. É um limite observado, não um teto exato de cobrança. Notificações podem chegar depois de ultrapassá-lo.

Os limites não desfazem alterações. Uma ferramenta local já iniciada pode terminar após um cancelamento ou timeout. A continuação exige uma nova mensagem; não há reinício automático nem troca automática para API.

O indicador recolhível na lateral mostra a última execução Codex do projeto. Tokens vêm de `thread/tokenUsage/updated`, usando o total cumulativo sem somar notificações repetidas. Cache e raciocínio são subconjuntos dos contadores. Ausência de informação não é zero. Janelas da conta são mostradas somente quando disponibilizadas pelo Codex, sem converter tokens em saldo ou custo.

Metadados são gravados como `AGENT_USAGE` no histórico de atividades do projeto, sem conteúdo da conversa. A última medição é recuperada ao reabrir a IA. A gravação também é tentada em interrupções; um encerramento forçado do aplicativo pode impedir o registro final.

Escopo desta etapa: agente nativo do Okestre e chamadas que utilizam seu adaptador Python Codex. O bridge próprio da IA no canvas do Builder e o runtime OpenAI API não foram alterados. Modelo e esforço de raciocínio permanecem como configurados no Codex.

Validação: `python -m pytest tests/test_codex_consumption.py tests/test_agents_sdk.py -q`. O smoke `tests/codex_consumption_electron.py` usa uma chamada real curta, verifica tokens, persistência e temas; requer Codex autenticado. O teste de navegação não chama modelos.
