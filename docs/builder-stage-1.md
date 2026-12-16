# Etapa 1 — origem, pacote e contrato

Escopo aprovado: R01, R02 e R03 do roadmap de desenvolvimento visual.
Esta etapa não declara o frontend pronto para produção. R04–R18 continuam obrigatórios.

## Origem reproduzível (R01)

- `builder/upstream/source.zip` contém a origem congelada, sem dependências,
  `.env`, dados de usuário ou Git. O ZIP inclui as licenças da origem.
- `builder/upstream/manifest.json` identifica cada arquivo e o SHA-256 do ZIP.
- `scripts/build-builder.ps1` extrai essa origem; não lê mais um checkout pessoal
  mutável para obter fontes. Usa `npm ci` e o lockfile congelado, em diretório isolado.
- As adaptações pertencem a `builder/` e `scripts/prepare-builder-*.mjs`.
  Seus hashes são capturados antes do build e conferidos ao final. Mudança durante
  a execução impede aprovar o pacote.
- O build exige a versão de Node registrada na origem. As versões transitivas
  são resolvidas pelo lockfile, não por uma instalação pessoal via junction.
- O lockfile original falhou em `npm ci`. A resolução corrigida fica em
  `builder/dependencies/package-lock.json`, aplicada sobre a origem sem alterar
  suas dependências diretas declaradas. O manifesto inclui essa adaptação.
  A versão de npm também é fixada; a instalação limpa é critério obrigatório.
- `release-manifest.json` identifica origem, adaptações e todos os artefatos.
  `python scripts/builder_release.py verify <pacote>` detecta alteração, ausência
  ou inclusão de artefatos depois da geração.
- A saída anterior é preservada até o candidato concluir os testes, compilação
  e conferência de integridade. A cópia anterior fica em backup ao promover.

Comando de construção: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/build-builder.ps1`.
O parâmetro opcional `-Destination` permite validar um pacote separado.
Capturar outra origem é uma manutenção explícita de versão; o build nunca atualiza
automaticamente a referência congelada. Reprodutibilidade aqui significa mesmos
inputs e recursos verificáveis; não promete ZIPs binariamente iguais entre builds.

## Consistência do pacote (R02)

Correção explícita de escopo pelo usuário: Grupo e Repetidor NÃO devem existir
como tipos de variáveis. A restauração iniciada nesta etapa foi desfeita.
R02 passa a garantir consistência do pacote oficial, sem reintegrar os arquivos,
adaptadores e controles removidos. R08 mantém variantes e equivalência de
interações existentes, sem incluir repetidores.

Aceite: editor, canvas e preview compilados; fonte empacotada igual à utilizada
no build; testes de interações padrão aprovados; ausência dos módulos e controles
removidos no ZIP e no JavaScript compilado. Isso não remove listas de dados ou
listas de opções já próprias de componentes nativos, que são recursos distintos.
Não se gera instalador nem se altera a versão Desktop nesta etapa.

## Contrato congelado (R03)

`builder-production-contract.json` define capacidades, configurações visuais,
resultados esperados, responsáveis R01–R18, quatro projetos e matriz de homologação.
O catálogo é o registro da origem congelada mais as adaptações oficiais existentes, excluindo os tipos Grupo/Repetidor.
Limitações atuais são pendências rastreadas, não concessões de produção.

As operações visuais devem resultar em código fiel. Ajustar credenciais e fornecer
uma API configurada são implantação; corrigir código gerado é reprovação.
Nenhum recurso incluído pode ser retirado silenciosamente para encerrar uma etapa.

## Evidência e avanço

Registrar os resultados efetivamente executados em `builder-stage-1-validation.md`.
Não marcar etapas posteriores concluídas com base nos testes desta etapa.
