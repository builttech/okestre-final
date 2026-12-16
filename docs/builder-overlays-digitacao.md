# Comandos por digitação no Builder

Esta evolução é independente do aceite da fase 6. O pacote de homologação anterior continua em `outputs/builder-stage6-validated`.

## Configuração

1. Selecione uma instância de **Elements** na página. Para comandos por digitação, use **Input Text**, **Textarea** ou **Prompt Input**. Em **Overlays**, use **+** e escolha um modal ou dropdown. Os campos de texto reconhecidos começam em **Ao digitar**. Botões, chips e caixas de seleção começam em **Click**. Para editar um overlay existente, clique em **Overlay** na linha do gatilho.
2. Em **Show On → Interaction**, escolha **Ao digitar**. Em **Caracteres de abertura**, informe os símbolos desejados, por exemplo `/@#`. Cada caractere é independente.
3. A alteração é salva automaticamente. Deixar o campo vazio desativa a abertura por digitação.

## Uso

Digite um dos caracteres em qualquer posição do texto. O Builder mostra o overlay configurado e mantém o foco no campo. O conteúdo, a posição do dropdown e as ações dos botões vêm do próprio overlay. Ele permanece aberto enquanto você continua digitando e fecha quando o último caractere de abertura é apagado. Esc e clique externo também fecham o dropdown.

Configurações antigas de filtro, itens e inserção de texto deixam de ser usadas. A lista de itens deve estar desenhada no próprio overlay.
