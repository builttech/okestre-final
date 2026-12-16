# Validação da etapa 2 e ajuste de texto

Data: 12/12/2026. Grupo e Repetidor permanecem fora do escopo. Etapa 3 não iniciada.

## Evidências aprovadas

- 24 gates do build: 1.156 execuções de testes aprovadas, incluindo repetições entre gates. O gate novo executou 83 testes de configuração, geração de ações, dimensões, histórico, concorrência, falhas e conflitos de salvamento.
- Recuperação de versões e configuração: 21 testes adicionais aprovados (incluem casos repetidos do gate).
- Regressão específica de edição durante upload: o estado permanece pendente e a edição mais recente é enviada em seguida; 1 teste aprovado.
- Proveniência: 9 testes aprovados; editor, canvas, preview e arquivo de fontes compilados e verificados.
- Navegador Edge, banco temporário: ajuste nativo pelo menu Width → Ajustar ao texto; padding de 8 px zerado; altura real e campo Height passaram de 29 para 13 px com fonte/entrelinha de 13 px; criação de modelo; rejeição de endpoint inválido; criação de ação HTTP; desfazer/refazer; salvar e reabrir com configuração preservada. Sem erros de página. Resultado final: 1 teste aprovado em 9,95 s.

## Pacote local

- Candidato validado: `outputs/builder-stage2-validated`.
- Pacote ativo do workspace atualizado: `outputs/builder-visual`; inventário e hashes verificados após a cópia.
- Backup anterior: `outputs/builder-visual-before-stage2-20261212`.
- A primeira promoção de diretório encontrou um bloqueio do Windows porque o teste usava o candidato. Após encerrar o processo de teste, a promoção foi repetida e a integridade verificada; o teste foi novamente executado no pacote final.

## Evidência reproduzível

- Build e gates: `outputs/builder-stage2-build.log`.
- Teste final do navegador: `outputs/builder-stage2-final-browser.log`.
- Capturas: `outputs/builder-stage2-final-evidence/test_sealed_bundle_starts_and_0/`.
- Teste de upload: copiar `tests/builder_stage2_autosave.test.ts` para `src/backend/stage2-autosave.test.ts` numa extração adaptada com dependências e executar Vitest com ambiente jsdom.

## Limitação explícita

O typecheck global do editor apresenta erros; não foi aprovado nem usado como certificação de produção. As etapas 3 a 6 permanecem necessárias, conforme o contrato congelado. Nenhum instalador foi gerado nesta etapa.
