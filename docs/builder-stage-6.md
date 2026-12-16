# Builder — homologação da fase 6

## Como executar

No Windows, abra [Homologar-Builder.cmd](../tests/Homologar-Builder.cmd) no checkout usado para os testes. Ele verifica o manifesto do candidato, inicia as quatro aplicações locais já compiladas e abre um projeto temporário do Builder no navegador padrão. Mantenha o terminal aberto durante o teste. Ao terminar, pressione Enter no terminal para encerrar os servidores e descartar o projeto temporário. Os ZIPs salvos na pasta de downloads permanecem disponíveis.

Use apenas informações fictícias. A API de teste usa a porta local 46841, mantém os dados em memória e simula respostas de sucesso e erro. O roteiro não usa uma conta de produção.

## R18 — registro pelo responsável pelo aceite

Marque cada item apenas depois de conferir o comportamento. Registre o navegador, a data, o hash do manifesto e qualquer divergência. Em caso de falha, anote o passo, o resultado esperado e o observado. Uma falha que afete o contrato mantém o aceite aberto.

- [ ] **Site institucional** — confira a fonte, a marca, a troca entre tema claro e escuro do sistema e a mudança de tamanho do título ao passar de 767 para 768 px. Abra Sobre, recarregue e volte pelo navegador.
- [ ] **Biblioteca de componentes** — abra First e feche pelo teclado. Confira que Second permanece independente e que selecionar outra aba desativa a anterior. Verifique o comportamento em telas estreitas e largas.
- [ ] **Interface administrativa** — na página de agentes, confira a aba de prompt e a abertura do painel. Acesse também /prova no mesmo endereço e alterne Mostrar e Ocultar duas vezes. A segunda instância deve continuar independente.
- [ ] **Aplicação de dados** — confira a coleção de clientes e a edição. Use arquivos de teste e confirme que as respostas de erro são visíveis e que os valores preenchidos permanecem disponíveis para nova tentativa.
- [ ] **Editor temporário** — crie uma tela, edite texto e dimensões, desfaça, refaça, salve e recarregue. Verifique o preview. Use Export e Export project. Reabra e exporte novamente sem alterar o código. Valide a entrega descompactada com npm install, npm run typecheck, npm run build e npm start.
- [ ] **Decisão do responsável** — registre aprovação ou rejeição e as diferenças encontradas. Nenhuma caixa é preenchida automaticamente.

## Limites do ensaio

O teste automatizado cobre o cadastro e a compilação dos modelos, além dos fluxos nas quatro referências. A compilação isolada de um modelo não demonstra todas as interações possíveis do catálogo. A medição local não simula latência externa. O teste de dados usa uma API HTTP local. Não houve publicação em repositório remoto ou instalação de outra versão do Desktop.

## Evidência técnica do candidato

O pacote em `outputs/builder-stage6-validated` tem 239 artefatos e manifesto SHA-256 `3982D3220104367D2000ECF66181AD25361E31F510F0D60E3A173CA2D18BB95C`. O marcador de candidato está ativo, com `productionCertified=false`. O pacote instalado permanece inalterado.

### R16

O build executou 28 chamadas com 2.096 casos aprovados, incluindo repetições. Foram resolvidos 271 identificadores únicos e verificados 164 modelos nativos. A execução isolada de modelos registrou avisos de módulos ausentes, inclusive em Choicebox e Thinking Orbs. O teste verifica compilação e registro e não garante a execução de cada dependência isolada.

Corrigimos nove modelos que sobrescreviam estilos da instância, preservando o estado fechado de Offcanvas. Aplicamos na exportação a regra de margens, padding e box-sizing do canvas antes dos estilos do projeto. A diferença observada de 21,44 px no título deixou de exceder os 2 px permitidos. A exportação com várias rotas também trata retorno antecipado após recarregar em navegadores sem Navigation API. O teste que falhava antes passou em oito sequências de Voltar e Avançar com carregamento normal e atrasado.

### R17

A bateria final teve 17 testes de aplicações e histórico aprovados e mais 12 testes de download, persistência, serviço e integridade aprovados. Os arquivos do editor, canvas, preview e verificador comparados por SHA-256 coincidiram com o pacote final. A matriz usou Chromium, Firefox e WebKit. A biblioteca cobriu larguras de 360, 479, 480, 481, 767, 768, 769, 1280 e 1920 px. Os cenários de dados e administração foram funcionais, sem varrer todas as larguras em todas as telas.

Medianas de três carregamentos por projeto em Chromium 147.0.7727.15 headless, Windows 11 10.0.26300, viewport 1280 × 800, escala 1, contextos novos, Next em produção local e rede de loopback sem limitação artificial. Limites de LCP de 2.500 ms e CLS de 0,1.

| Referência | LCP | CLS |
| --- | ---: | ---: |
| Site institucional | 32 ms | 0,0000015 |
| Biblioteca | 40 ms | 0 |
| Aplicação de dados | 32 ms | 0,0002641 |
| Administração | 244 ms | 0 |

### R18

O worker exportou cada referência duas vezes, com recarga do editor. Os arquivos da segunda entrega coincidiram com a primeira e com as cópias instaladas e compiladas sem reparo manual. Os projetos passaram em instalação, verificação de tipos e build. O download via interface em projeto isolado preservou o conteúdo, exceto o horário de exportação validado separadamente. O atalho de homologação passou no modo --check. O aceite humano permanece pendente.

Os registros estão em `outputs/stage6-navigation-release.log`, `outputs/stage6-delivery-build.log`, `outputs/stage6-delivery-browser.log`, `outputs/stage6-navigation-sealed-export.log`, `outputs/stage6-navigation-sealed.log` e `outputs/stage6-delivery/*-metrics.json`. O Vite avisou sobre arquivos grandes e o Next detectou múltiplos lockfiles no workspace.
