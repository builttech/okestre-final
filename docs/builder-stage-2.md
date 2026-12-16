# Etapa 2 — configuração visual, diagnósticos e persistência

Escopo fechado: R04, R05 e R06 do contrato aprovado. Grupo e Repetidor permanecem excluídos. Esta entrega não certifica o frontend inteiro para produção; as etapas 3 a 6 continuam necessárias.

## Alterações

- Configurar projeto: acesso aos modelos e APIs, criação/edição/exclusão de ações HTTP e escolha da ação no elemento. A exportação gera um registro separado e preserva integrações autorais.
- Validação de nomes, duplicidades, endpoints relativos, método e corpo HTTP. Diagnósticos indicam a ferramenta para corrigir configurações de ações e vínculos de dados.
- Rascunhos de modelos sobrevivem a alterações não relacionadas. Mudanças concorrentes no manifesto ou nas ações impedem sobrescrita silenciosa.
- Desfazer/refazer com limites de memória e quantidade de entradas; restauração da base inicial corrigida. Salvamentos em andamento não marcam edições posteriores como salvas.
- Correção solicitada durante a etapa: Ajustar ao texto remove padding físico e lógico do próprio texto. Padding de contêineres e botões permanece inalterado. A altura ainda respeita a tipografia e a entrelinha. Medições incluem bordas e padding quando a caixa usa content-box e são independentes do zoom.

## Limites do aceite

A configuração HTTP não implementa o backend, autenticação privada ou validação de respostas. Transporte completo de formulários e estados assíncronos são R10–R12. Fidelidade abrangente de instâncias, responsividade e interações permanece R07–R09. Ações personalizadas autorais exigem sua própria validação.

O typecheck global do código do editor ainda apresenta erros fora desta alteração. O pacote usa os builds Vite existentes; a verificação global não deve ser descrita como aprovada. Correção e gates do código exportado pertencem a R13–R15.

## Reprodução

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/build-builder.ps1 -Destination C:/projects/okestre-final/outputs/builder-stage2-validated
.venv-sdk/Scripts/python.exe -m pytest tests/test_builder_stage2_browser.py -q
python tests/test_builder_release.py
```

O build executa os gates anteriores e o gate da etapa 2 antes de publicar o diretório de destino. A verificação de proveniência permanece identificada como R01–R03 no manifesto, não como certificação de produção.
