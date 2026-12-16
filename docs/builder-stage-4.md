# Fase 4 do Builder

A fase cobre R10 a R12 do [contrato](builder-production-contract.json). O ajuste de Active solicitado durante a fase é uma regressão de R08. Não há novos conectores, formatos, grupos ou repetidores.

## Como configurar

1. Em **Configurar projeto → Modelos e APIs**, defina o endpoint relativo, os campos, seus tipos e as operações. Para editar um registro na coleção, selecione os campos de texto editáveis e habilite a atualização.
2. Informe uma **URL pública da API no preview** para testar com dados reais. Use um ambiente de testes. O servidor precisa aceitar requisições da origem do preview, inclusive credenciais para ações visuais. Não coloque tokens ou senhas nessa URL.
3. Em **Ações HTTP**, selecione o modelo esperado para a resposta. Marque **Esperar uma lista** quando a resposta for uma matriz de registros. A opção sem modelo mantém a compatibilidade com ações sem corpo de resposta. Selecione **Arquivos e campos** para anexos. Vincule a ação ao formulário ou ao controle pelo painel de ações.
4. Na implantação, configure `NEXT_PUBLIC_API_BASE_URL` antes de compilar o frontend. A URL do preview é independente. Para formulários nativos sem ação HTTP, configure `REVYME_FORMS_URL` no servidor e, quando aplicável, `REVYME_FORM_TOKEN` e `REVYME_WEBSITE_ID`. As credenciais do serviço ficam no servidor.

## Critérios de aceite

| Critério | Comportamento observável |
| --- | --- |
| R10 | Um campo obrigatório vazio impede o envio. Chaves repetidas preservam valores e ordem. Dois arquivos com o mesmo nome de campo chegam completos. Um envio pendente bloqueia outro. Erro preserva o conteúdo. Sucesso confirmado limpa o formulário nativo. |
| R11 | As operações geradas validam registros ou listas, tipos declarados, datas, identificadores e campos obrigatórios. Uma resposta inválida, mesmo com HTTP 200, não deve alterar o registro nem gerar sucesso na ação com modelo. |
| R12 | O preview e a exportação resolvem texto, imagem, entrada de texto, lista e tabela pelos modelos. A coleção apresenta carregamento, lista vazia, falha com nova tentativa e dados carregados. O formulário de edição permite tentar novamente após uma resposta inválida. |

O formulário nativo usa POST em `/api/form`. Sem arquivos, o corpo JSON leva `formId`, `fields` e `_hp`. Com anexos, o corpo é multipart e o campo textual `__revyme_meta` contém o JSON, com cada arquivo em seu campo original. O servidor externo precisa aceitar esse formato. A resposta de sucesso do serviço de formulários deve conter `{"ok":true}`, um redirecionamento válido ou HTTP 204 no relay exportado. O endpoint de teste do preview deve responder com JSON. Uma ação HTTP em modo multipart envia diretamente os campos e arquivos originais.

O ajuste de Active preserva a referência de lógica da raiz, remove a conexão automática de retorno ao estado normal e mantém a seleção no segundo clique também nos componentes antigos. A seleção muda quando outra cópia do mesmo mestre é ativada no mesmo contêiner.

## Reproduzir

Use Node e npm nas versões do manifesto, pytest e Playwright 1.59 com Chromium, Firefox, WebKit e Edge. A API temporária da prova usa apenas o endereço local na porta 46841. Cada prova deve usar uma pasta de trabalho nova para que o teste gere, instale e compile o projeto sem alterações manuais.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/build-builder.ps1 -Destination "$PWD/outputs/builder-stage4-validated"
python scripts/builder_release.py verify outputs/builder-stage4-validated
$env:STAGE4_BUNDLE = "$PWD/outputs/builder-stage4-validated"
$env:STAGE3_BUNDLE = $env:STAGE4_BUNDLE
$env:BUILDER_STAGE2_BUNDLE = $env:STAGE4_BUNDLE
$env:STAGE4_WORK = Join-Path $PWD ("outputs/proof4-" + [guid]::NewGuid().ToString('N'))
$env:STAGE3_WORK = Join-Path $PWD ("outputs/proof3-" + [guid]::NewGuid().ToString('N'))
python -m pytest tests/test_builder_stage4_browser.py tests/test_builder_stage3_browser.py tests/test_builder_stage2_browser.py -q -s
```

O aceite cobre as combinações verificadas. Não inclui homologação de APIs do cliente, implantação, instalador, certificação ampla do catálogo ou novas fases.


## Resultado em 13/12/2026

O pacote ativo em `outputs/builder-visual` foi verificado após a troca. O SHA-256 do manifesto R01–R12 é `D46BE2889941ECE4E1AC9EFCE9134D8D3D0A16DAB4C8EED601020FFB8B48C285`. A versão anterior foi preservada em `outputs/builder-before-stage4-8233a6cfd6d04a14b97e8a64ef0c92bc`.

| Prova | Resultado | Registro em outputs |
| --- | --- | --- |
| Build, regressão e integridade | 26 execuções aprovadas, 1.569 testes, incluindo 190 na etapa final. Manifesto com 235 artefatos e 192 entradas de adaptação. | stage4-validated-release.log |
| Formulários, API e coleção | 3 testes aprovados em Chromium, Firefox e WebKit, cada qual no preview e na exportação. API local de prova com JSON, multipart e PATCH. | stage4-sealed-data.log |
| Interações e seleção | 4 testes aprovados com as duas formas de componente, seleção inicial, isolamento e segundo clique. | stage4-sealed-active.log |
| Editor no Edge | Teste aprovado com banco temporário, persistência da URL da API, modelo e opção de lista após reabrir. | stage4-edge.log |
| Next.js | Verificação de tipos e build de produção aprovados nos projetos de dados e de seleção. | stage4-next.log, stage4-real-next.log |
| Editor inteiro | 397 diagnósticos TypeScript, sem diferença nas linhas de erro comparadas com a fase 3. | stage4-checked-types.log |

Em uma página de prova com cópias de TabItem e ModeloOptions, a seleção e as cores após a saída do ponteiro também foram verificadas em Chromium, Firefox e WebKit. Os tokens de cor da prova foram fixados para distinguir estado normal e ativo. O projeto original não foi regravado. A versão instalada 1.10.90 é anterior a este pacote.
