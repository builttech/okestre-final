# Estimativas top-down e execução real

A tela Estimativas possui duas abas:

1. **Estimativa real · orçamento final**: define esforço global em horas, valor por
   hora, reserva de contingência, escopo e premissas. Distribui o total entre etapas
   macro com soma obrigatória de 100%. Não soma estimativas individuais de tarefas.
2. **Execução real · aprendizado**: registra data, etapa, horas, custo e evidências
   de atividades realmente realizadas. Compara o acumulado com o orçamento efetivado.
   Apontamentos são manuais; não há inferência de horas a partir de conclusão de tarefas.

Cálculos: base = horas globais × valor/hora; orçamento = base × (1 + reserva/100).
A reserva também é aplicada ao esforço planejado. Valores monetários são guardados
em centavos, com distribuição por maiores restos para fechar exatamente o total.

## Efetivação

- Salvar rascunho não efetiva. O usuário revisa os valores salvos e confirma a ação
  definitiva, com controle de revisão para impedir efetivar uma versão concorrente.
- Após efetivar, a interface fica somente leitura. A API rejeita novas gravações ou
  efetivações. Triggers SQLite bloqueiam UPDATE, DELETE e INSERT/REPLACE da referência.
- A referência inclui responsável, data e SHA-256 do conteúdo aprovado.
- Não existe endpoint para reabrir, excluir ou substituir o orçamento efetivado.
- Dados ficam em `CONFIG_DIR/topdown-budgets.sqlite3`, fora dos arquivos editáveis do
  projeto. Os arquivos legados `.documents/estimativa*` permanecem intactos.
- O bloqueio é uma garantia dos mecanismos da aplicação. Não pode impedir um
  administrador do computador de apagar/substituir o banco ou alterar o software.

## Realizado

Apontamentos são separados da referência e também preservados sem exclusão/edição.
IDs idempotentes evitam duplicação em reenvios. A API verifica a etapa contra o orçamento
congelado. Custo realizado, horas e saldo são acumulados; saldo positivo não é chamado
de economia durante a execução. Evidências e justificativas ficam no histórico.

## Verificação

`python -m pytest tests/test_topdown_budget.py tests/test_topdown_budget_browser.py -q`

Inclui cálculo, arredondamento, revisão concorrente, bloqueio direto no banco,
persistência após reabertura, idempotência e ciclo autenticado pelo navegador.
A mudança de código não atualiza automaticamente o instalador Electron.
