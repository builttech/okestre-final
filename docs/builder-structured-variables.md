# Grupo e Repetidor

Em um componente, abra **Variables → + → Grupo / Repetidor**.

1. Crie as variáveis dos textos, propriedades e estilos do elemento modelo pelos controles habituais.
2. No novo grupo/repetidor, marque os campos que pertencem a ele.
3. Para um repetidor, selecione o elemento modelo. É possível selecionar modelos separados, como o botão da aba e seu painel, para ambos percorrerem a mesma lista. Não selecione um elemento e seu descendente ao mesmo tempo.
4. Clique em **Configurar grupo/repetidor**. O grupo recebe os valores atuais; o repetidor começa com um item baseado no modelo.
5. Na página, selecione uma instância. O painel permite editar os campos, adicionar, excluir, duplicar e mover os itens para cima/baixo. Cada instância mantém seus próprios valores; a lista pode ficar vazia.

A configuração é feita uma vez no componente mestre. Outros elementos já existentes não são removidos automaticamente: na conversão de uma lista estática, mantenha o modelo e remova as cópias estáticas que ele substituirá. O repetidor reaproveita os estilos e os handlers do modelo; interações de abas devem usar os campos variáveis do item para relacionar botão e conteúdo.

Os campos são dados serializáveis. Callbacks Event e cursores que contêm referências a componentes permanecem no componente; não são copiados como dados de cada item. Valores dinâmicos não são executados para inferir padrões. Modelos dentro de outro loop e modelos sobrepostos são rejeitados antes de salvar.

## Implementação

- `@propMeta` identifica `group` e `repeater`; `@structuredVariables` guarda campos, tipos, padrões e modelos.
- Os valores são objetos/arrays reais nos parâmetros e atributos JSX, também nos overrides de variantes e breakpoints. Não dependem de um runtime exclusivo para funcionar no código exportado.
- Transformação com Babel e bindings de escopo preserva identificadores locais e gera `.map()` com chave estável por item. Duplicar cria uma nova chave; reordenar preserva a identidade.
- Edições passam pelo fluxo existente de ProjectFS/mutações e autosave. O checkout externo do Builder não é modificado; o script de preparação aplica a integração à cópia de build do Okestre.
- Instâncias estruturadas usam o renderizador React do canvas para manter listas, handlers, variantes e breakpoints reais. O mestre mantém a edição visual por uma projeção dos dados padrão, sem alterar o código salvo.

## Validação

`src/code/features/structured-variables.test.tsx` cobre geração e renderização React, padrões tipados, instâncias independentes, lista vazia, identidades, operações do editor, overrides de variantes/breakpoints e rejeição de modelos inválidos.

`tests/test_builder_structured_variables_browser.py` configura Grupo e Repetidor pela interface, edita um campo, executa as quatro operações de lista e confere renderização, autosave, recarga e isolamento entre duas instâncias.
