# Evidências da etapa 1

Data: 12/12/2026 (America/Sao_Paulo).
Resultado: R01–R03 validados no escopo corrigido pelo usuário.
Grupo e Repetidor ficam excluídos; sua restauração foi desfeita antes do build.
R04–R18 não foram executados nesta etapa. Não há certificação de produção.

## R01 — fonte e dependências reproduzíveis

- Origem congelada: 2.795 arquivos em `builder/upstream/source.zip`.
- SHA-256 da origem: `52b0ed90b8fccd396249dddd693195d31d6e1b1b67bb1c7191c28d78451b6444`.
- Ferramentas: Node `v24.11.1`, npm `11.6.2`.
- A primeira instalação limpa identificou inconsistência no lockfile original.
  Foi corrigida a resolução de 10 entradas transitivas, sem alterar dependências
  diretas declaradas. A adaptação está em `builder/dependencies/package-lock.json`.
- A construção seguinte passou em `npm ci`, em staging com dependências próprias,
  sem junction para a instalação pessoal e sem ler fontes do checkout externo.
- O build concluiu 23 rodadas de regressão: 1.073 execuções de testes aprovadas,
  incluindo repetições de testes entre rodadas. Não são 1.073 testes distintos.
- Editor, canvas e preview compilaram. As fontes arquivadas foram comparadas,
  arquivo por arquivo, com o staging utilizado na compilação.

## R02 — pacote consistente e recursos removidos ausentes

Pacote de validação: `outputs/builder-stage1-validated`.
Manifesto: `outputs/builder-stage1-validated/release-manifest.json`.

- 173 arquivos de adaptação identificados por hash; nenhuma mudança de inputs
  foi detectada durante a construção.
- 235 artefatos registrados. A verificação de integridade passou antes e depois
  da execução pelo navegador.
- SHA-256 de `builder-source.zip` produzido:
  `d58fdf281fe19da7a6bb8d98c799dbde567352a63ae78bad90861eb160a7a0e9`.
- Módulos removidos e marcadores dos controles Grupo/Repetidor ausentes do pacote.
  Os IDs `group` e `repeater` também estão ausentes do registro de tipos de variáveis.
- Nove testes do processo de release passaram, cobrindo integridade da origem,
  corrupção do arquivo, alteração de inputs durante build, ausência/alteração/inclusão
  de artefatos, fonte incompleta, reintrodução de módulos/controles removidos,
  contrato de escopo e preservação das dependências diretas.
- Teste de navegador passou em Chromium via Edge, headless: inicialização do
  pacote, criação de banco temporário, reabertura e renderização de página persistida,
  sem exceções JavaScript capturadas. O projeto real do usuário não foi utilizado.

Comandos executados:

```powershell
python tests/test_builder_release.py
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/build-builder.ps1 -Destination C:/projects/okestre-final/outputs/builder-stage1-validated
.venv-sdk/Scripts/python.exe -m pytest tests/test_builder_stage1_browser.py -q --basetemp=outputs/builder-stage1-browser-render-evidence
python scripts/builder_release.py verify outputs/builder-stage1-validated
```

Logs: `outputs/builder-stage1-build.log` e `outputs/builder-stage1-browser.log`.
Captura: `outputs/builder-stage1-browser-render-evidence/test_sealed_bundle_starts_and_0/stage1-editor.png`.

## R03 — contrato fechado

`docs/builder-production-contract.json` registra as capacidades visuais, resultados
esperados, referência do catálogo, dezoito entregáveis, quatro projetos de referência,
combinações obrigatórias, matriz de validação e exclusões.
A alteração de escopo exclui explicitamente Grupo/Repetidor e ajusta R02/R08.
Listas próprias de componentes nativos e coleções CMS não são esses tipos de variável.

## Limites desta aprovação

- Não houve instalação no Desktop nem geração de instalador. O pacote anterior
  em `outputs/builder-visual` foi preservado; o pacote validado está separado.
- A construção limpa foi validada uma vez após corrigir o lockfile; não se afirma
  reprodução binária idêntica de dois builds independentes.
- O teste de navegador é de inicialização e renderização persistida, não a
  homologação dos quatro projetos finais nem de todos os controles.
- Permanecem avisos de chunks grandes e scripts de bootstrap não empacotados
  como módulos. Não houve erro de compilação; desempenho e equivalência funcional
  completa continuam sujeitos às etapas posteriores.
- Não foram corrigidos os achados de exportação de frontend, formulários, APIs
  ou acessibilidade nesta etapa. `productionCertified` permanece `false`.
