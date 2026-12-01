# Prévia Front-end e edição do CSS original

Na aba **Prévia Front-end**, selecione a pasta do front-end (por exemplo `.` ou `frontend`), mantenha **Detectar automaticamente** e clique em **Renderizar**. Projetos React/Vue com Vite iniciam diretamente dos fontes, sem build manual. Quando necessário, **Preparar dependências** instala pacotes npm nessa pasta, respeitando package-lock.json e sem executar scripts de instalação. Projetos HTML podem selecionar o arquivo de entrada diretamente.

**Navegar** transmite mouse, hover, cliques, arraste, rolagem, texto e teclado para um Chromium isolado. Há controles de voltar, avançar, recarregar e caminho interno. A imagem atualiza continuamente enquanto a aba está ativa. Use Escape para sair do foco do teclado da prévia. **Inspecionar** seleciona o elemento e exibe seletor, arquivo, linha e declarações da regra. **Salvar no arquivo original** grava somente esse bloco. O Vite aplica a mudança por HMR; no modo HTML a página recarrega preservando a rolagem.

A ferramenta inicia somente o servidor Vite do front-end, sem executar scripts genéricos start/dev que poderiam iniciar um back-end. Tráfego de APIs, rede externa e service workers fica bloqueado; o WebSocket do próprio Vite permite HMR. Aplicações que dependem de respostas de API precisam de dados locais/mocks. Configurações e plugins Vite do projeto executam no ambiente local, como em um desenvolvimento normal.

## Escrita na origem

- CSS comum: mapeamento exato do arquivo e intervalo das declarações pelo Chromium.
- CSS Modules e Vue scoped: usa a identificação de origem emitida pelo Vite e exige um bloco de declarações único no arquivo original. Desconsidera apenas formatação e comentários na comparação. Em Vue, a escrita é restrita ao bloco style existente.
- SCSS só é editável quando suas declarações continuam correspondendo ao original. Transformações sem vínculo comprovado, Tailwind gerado e CSS-in-JS permanecem somente leitura: a ferramenta não inventa overrides.
- Preserva o restante do arquivo, UTF-8 e quebras de linha; verifica SHA-256 antes da gravação e salva snapshots antes/depois para rollback.
- Não acrescenta seletores, arquivos CSS ou atributos style. Classes compartilhadas afetam todos os seus usos.

## Runtime e Desktop

O Desktop inclui Playwright, Chromium, Node e npm. O servidor Vite pertence à sessão da prévia e é encerrado ao trocar de projeto, encerrar a prévia ou fechar o aplicativo. São mantidos no máximo três contextos de projeto. O contexto do navegador não compartilha a sessão autenticada da Okestre.

Para executar a partir do código-fonte, instale requirements.txt, Node.js e o Chromium do Playwright. Para empacotar, use scripts/build-desktop.ps1. O script aceita OutputDirectory para gerar em staging antes de substituir a instalação oficial. Os dados pessoais do Desktop permanecem em LOCALAPPDATA, separados dos binários.

## Validação

`python -m pytest tests/test_frontend_preview.py tests/test_frontend_preview_frameworks.py -q`

Os testes de frameworks usam outputs/frontend-preview-fixture com Vite, React, React DOM, Vue, plugin-react e plugin-vue instalados. Incluem CSS Modules, Vue scoped, HMR preservando estado, entrada de texto, rotas, histórico, rolagem e encerramento do servidor. Os demais testes cobrem painel/API, snapshots, UTF-8/CRLF, Unicode, regras de media query, conflitos, isolamento de caminhos e CSS gerado somente leitura.
