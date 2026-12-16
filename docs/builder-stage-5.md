# Builder — etapa 5

O escopo cobre R13 a R15 do contrato. A certificação final continua pendente. Não entram novas variáveis, conectores ou formatos de entrega.

## R13 — geração

Na cópia de teste do projeto, o TypeScript encontrou 11 erros no código gerado de acionamento de overlays em `FlowAgent.tsx`. A projeção de entrega agora tipa o temporizador, as funções de busca e os eventos desse padrão. O arquivo editável permanece intacto.

O painel inicial de `TabPrompt` era gerado sob uma condição fixa falsa. Como o React não criava o elemento, a busca no DOM falhava. A projeção compartilhada pelo preview e pela exportação agora mantém a visibilidade desses alvos na instância que contém a regra. A condição fixa é substituída somente quando há uma ação Mostrar para o alvo identificado. Condições dinâmicas continuam sob controle do projeto. Ocultar e Mostrar podem ser repetidos sem mudar a outra instância.

## R14 — entrega

Download, sincronização e preparação de publicação passam por `approveDelivery`. O serviço autenticado do Builder verifica tipos localmente com declarações empacotadas e um sistema de arquivos virtual. Uma falha do serviço bloqueia a entrega. O serviço não executa scripts do projeto. A instalação e o build reais são testes separados de aceite.

## R15 — projeto gerado

O teste verifica idioma e título configurados, versões diretas do modelo, referências locais de mídia, scripts de produção e variáveis de ambiente. As novas entradas do exemplo de ambiente ficam sem valores. A aplicação ainda precisa da configuração do ambiente de destino. O validador usa o conjunto de dependências do modelo e pode recusar bibliotecas externas sem declarações disponíveis. Referências de mídia construídas dinamicamente precisam de verificação em execução.

## Reprodução local

1. Execute `scripts/build-builder.ps1` com destino em `outputs/builder-stage5-validated`. Confira o manifesto com `python scripts/builder_release.py verify outputs/builder-stage5-validated`.
2. Em uma cópia de trabalho do código do pacote em `outputs`, instale as dependências e rode `node node_modules/vitest/vitest.mjs run --environment jsdom src/code/project/stage5.test.ts` com `STAGE5_REAL=1` e `STAGE5_FIXTURE=../stage5-final` em uma pasta de prova nova. O teste lê os arquivos rastreados do projeto e acrescenta uma página de teste com duas instâncias.
3. Em `outputs/stage5-final/app-export`, execute `npm.cmd install`, `npm.cmd run typecheck`, `npm.cmd run build` e `npm.cmd start`.
4. Com Playwright e os três navegadores disponíveis, defina `STAGE5_PROOF` como o caminho absoluto de `outputs/stage5-final` e execute `python -m pytest tests/test_builder_stage5_browser.py -q`. O teste inicia servidores locais e usa dados temporários para o editor.

O teste de sincronização usa o worker do editor e confere a aceitação do código válido e a rejeição de TS2322. Não envia arquivos ao GitHub. Os testes de navegação usam o preview e o Next em produção. A homologação do aplicativo instalado e a publicação externa são verificações separadas.

## Evidência da execução

- O manifesto R01–R15 contém 239 artefatos. O SHA-256 do manifesto ativo é 1FFB6C98F9E2526F05AFF5FD97631CED825C3A680D903602673AE5C9F55A5637.
- O build registrou 1.611 execuções de casos em 27 chamadas, incluindo repetições. Os nove testes de integridade passaram.
- Instalação, typecheck e build passaram na cópia exportada. O comando de início respondeu HTTP 200 em /agents. O Next detectou múltiplos lockfiles na pasta de testes. O Vite avisou sobre arquivos grandes.
- Os quatro testes da etapa 5 passaram. Na bateria conjunta, 10 de 12 passaram. O conflito de revisão no Edge e o retorno de navegação no WebKit da etapa 3 não se repetiram na nova execução dos dois testes. A causa da intermitência permanece em aberto.
- O editor completo ainda apresenta 396 diagnósticos TypeScript. A verificação sem erros se refere ao frontend gerado. Download e publicação foram conferidos no código empacotado, sem executar uma publicação ou um download manual.
- Registros locais em outputs/stage5-release.log, outputs/stage5-final-typecheck.log, outputs/stage5-final-build.log, outputs/stage5-sealed-browser.log e outputs/stage5-retry.log.
