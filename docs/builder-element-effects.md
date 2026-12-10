# Movimento e superfícies por elemento

O Builder oferece controles visuais para componentes montados manualmente. Selecione um container, texto ou botão nativo e abra **Movimento e superfícies** no inspetor. Ative o recurso, escolha um preset e ajuste os valores. As animações existentes continuam na seção Animation.

## Recursos

- Magnetismo e inclinação orientados pelo ponteiro.
- Escala de pressão com mola: rigidez, amortecimento e massa.
- Arrasto horizontal, vertical ou livre, com limite e inércia opcional.
- Brilho reativo, vidro e ondas com shader WebGL, cor e intensidade.
- Desativação e limpeza da configuração do elemento.

No canvas, os gestos continuam destinados à seleção e edição. Use **Preview** para experimentar os efeitos. Para componentes personalizados, abra o componente e selecione seu container nativo. Em imagens, inputs e SVG, use o container externo para as superfícies.

## Persistência e preservação

A configuração fica no atributo `data-okestre-effects`. Ao habilitar, o Builder cria `app/okestre-element-effects.tsx` e importa esse módulo no arquivo client editado. O runtime acompanha o código do projeto; não depende do servidor do Builder. A inicialização não é ligada ao arquivo de idiomas, que é regenerado pelo editor.

Um arquivo personalizado com o mesmo nome é preservado e gera aviso. Os handlers, dados e conteúdo existentes não são substituídos. O arrasto evita capturar controles interativos internos e só suprime o clique após um deslocamento real.

O runtime respeita movimento reduzido, suspende animações fora da tela e em abas ocultas e libera listeners, observadores e recursos gráficos na remoção. Sem WebGL, as ondas usam um gradiente estático. Os efeitos individuais de translate/rotate/scale coexistem com transform; evite combinar dois controles que disputem essas mesmas propriedades individuais.

## Validação

`tests/test_builder_element_effects_browser.py`: editor compilado, configuração pelo inspetor, persistência, recarga, shader e magnetismo no preview, preservação de botão e input.

`tests/test_element_effects_browser.py`: runtime em navegador, WebGL, magnetismo, arrasto com limites, movimento reduzido, remoção e preservação de interações.

Compilação local do Builder concluída. Esta entrega não gera nem instala uma nova versão do Electron.
