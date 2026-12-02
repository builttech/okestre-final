# Okestre Desktop para Windows

## Desenvolvimento via navegador local (sem instalador)

No diretório do projeto, execute `npm run dev:web`. O navegador padrão abre automaticamente o Okestre em `http://127.0.0.1:8765/`, utilizando o backend Python e os arquivos estáticos diretamente do código-fonte. A sessão inicial é autenticada por um endereço de uso único; não compartilhe esse endereço. O listener é restrito ao loopback e conserva os controles de origem e autenticação do Desktop.

O modo Web também inicia o Local Engine integrado e disponibiliza Configurações → Conexões e permissões. O modo Web utiliza o mesmo perfil `%LOCALAPPDATA%/OkestreDesktop` e a mesma trava de instância do Desktop. Feche o aplicativo instalado antes de iniciar; não utilize os dois simultaneamente. Para perfil separado ou outra porta, execute `npm run dev:web -- --home outputs/web-dev-home --port 8766`.

Alterações em CSS/JS/HTML da aplicação principal: salve e recarregue o navegador. Alterações Python: salve os projetos, encerre o servidor com Ctrl+C e execute novamente. Alterações no Builder: salve e feche o servidor, execute `npm run dev:builder` (compila somente o Builder e executa seus testes específicos) e reinicie o modo Web. Para o editor de documentos, execute `npm run build:documents` e recarregue a página. Não é necessário gerar o instalador em nenhuma dessas etapas. O navegador não possui a integração de janela/atualizações automáticas do Electron. Salve o trabalho antes de recarregar ou encerrar o servidor.

O instalador permanece reservado a versões de distribuição e testes do aplicativo empacotado.


## Electron (instalador Windows)

A distribuição Electron usa o instalador `outputs/okestre-electron/Okestre-Setup-1.8.0-x64.exe`. Ele permite escolher a pasta, cria atalhos e registra o desinstalador. O aplicativo sem instalação fica em `outputs/okestre-electron/win-unpacked/Okestre Desktop.exe`; mantenha toda a pasta junta.

Electron inclui o Chromium e inicia `OkestreBackend.exe` como processo filho, com Python e dependências empacotados. Não exige Python ou WebView2 instalados. O backend mantém o listener autenticado em `127.0.0.1` e encerra ao fechar a janela ou perder a conexão com o processo pai. O seletor do agente usa o diálogo nativo do Electron.

Os dados continuam em `%LOCALAPPDATA%/OkestreDesktop/server`, e o perfil Chromium fica em `%LOCALAPPDATA%/OkestreDesktop/electron`. Não abra simultaneamente a versão antiga e a Electron sobre o mesmo perfil. O instalador não apaga dados ao desinstalar. Git e ferramentas externas dos projetos continuam dependendo do ambiente local. A distribuição ainda não tem assinatura digital nem atualização automática.

Desenvolvimento: `npm ci`, seguido de `npm start`. O backend usa `.venv-sdk/Scripts/python.exe`; configure `OKESTRE_PYTHON` para outro interpretador. Instale `requirements.txt`, `requirements-local.txt` e `pyinstaller` nesse ambiente. O build usa o Chromium Playwright previamente instalado em `outputs/desktop-browser` e copia Node/npm do ambiente de compilação.

Build completo: `npm run build:windows`. O script compila o backend e gera o instalador NSIS com electron-builder. Para preparar o Chromium no PowerShell: `$env:PLAYWRIGHT_BROWSERS_PATH="$PWD/outputs/desktop-browser"`, depois `.venv-sdk/Scripts/python.exe -m playwright install chromium --only-shell`.

Smoke test isolado: `npm start -- --home outputs/electron-smoke-home --agent-home outputs/electron-smoke-agent --smoke-test outputs/electron-smoke.json`. Os mesmos argumentos funcionam no executável empacotado. O relatório verifica autenticação, módulos, controles da janela e isolamento do Node. Logs de inicialização ficam em `electron-backend.log` e, em caso de falha, `electron-startup-error.txt`, no perfil indicado.

### Distribuição anterior (WebView2)

As instruções de ZIP e `scripts/build-desktop.ps1` abaixo se referem à distribuição anterior. Para Electron, use os comandos acima.

## Conectar sua conta de IA

Abra Configurações → IA ou use o atalho Conectar Codex no painel do Agente. O Codex CLI deve estar instalado no computador. Se não estiver, instale pelo comando oficial `npm install -g @openai/codex` (requer Node.js e npm) ou siga a documentação oficial em https://developers.openai.com/codex/cli. Depois clique em Verificar conexão.

Clique em Conectar Codex e conclua o login no navegador oficial. Okestre consulta a conta via App Server; a identidade e o plano só aparecem quando informados pelo Codex. É possível reabrir o navegador, cancelar a tentativa ou desconectar. A tentativa tem prazo de cinco minutos. Encerre as operações de IA em andamento antes de desconectar. O login não comprova disponibilidade de todos os modelos ou saldo.

O perfil Codex fica em `<home do Okestre>/codex` (CODEX_HOME dos processos de IA). O próprio Codex gerencia as credenciais. Não copie auth.json ou tokens de outro cliente para o instalador. O primeiro acesso após esta alteração requer login no novo perfil, mesmo que outra instalação do Codex esteja autenticada. Perfis Web de desenvolvimento separados exigem conexão própria. Okestre não solicita senha nem lê tokens OAuth. O acesso Codex não recorre automaticamente a uma chave API quando a conta está desconectada.

Para cobrança via API, selecione OpenAI API e configure a chave do cliente no formulário existente. É um caminho distinto da conta ChatGPT, com cobrança pela plataforma API.

Validação local sem autenticar contas reais: `python -m pytest tests/test_codex_account.py tests/test_codex_settings_browser.py -q`. Antes de distribuir, valide o login e logout oficiais com uma conta de teste própria e confira as condições de elegibilidade e distribuição aplicáveis.

## Workspace de IA

A tela Agente reúne conversa, contexto do projeto, modelo configurado, ferramentas habilitadas e uma linha do tempo expansível com argumentos e resultados. O status indica a configuração disponível; a conexão com o provedor é verificada durante a execução. As respostas finais aparecem ao concluir o pedido, e os eventos de ferramentas são apresentados durante a execução.

O editor aceita múltiplas linhas, Enter para enviar, Shift+Enter para quebra de linha, menções de arquivos com `@` e referência ao arquivo aberto. Rascunhos de texto permanecem na sessão do navegador, separados por projeto. Anexos de texto/código podem ser selecionados ou arrastados para o editor: até quatro arquivos de 12 KB, com limite combinado de 12.000 caracteres por pedido. O conteúdo é enviado ao provedor configurado junto da mensagem. Imagens, áudio e documentos binários não são aceitos nesse fluxo.

Mensagens podem ser copiadas, reutilizadas no editor e exportadas em Markdown. Blocos de código preservam seu conteúdo na cópia; listas, títulos, tabelas, citações e links HTTP/HTTPS são apresentados na resposta. Nova conversa pede confirmação antes de remover o histórico. Falhas de carregamento impedem sobrescrever conversas existentes. As últimas 12 mensagens são usadas como contexto pelo cliente; o histórico persistido mantém até 80 mensagens e 120 eventos por projeto.

Interromper cancela a conexão com a execução. Operações externas já iniciadas podem continuar e devem ser conferidas antes de repetir o pedido. Trocar de projeto também interrompe a conexão e salva o histórico no projeto de origem. O painel pode ser recolhido; os temas claro/escuro, navegação por teclado e preferência de movimento reduzido são respeitados.

Validação: `python -m pytest tests/test_agent_workspace.py tests/test_desktop.py tests/test_electron_backend.py -q`. O teste de interface usa respostas SSE controladas, sem chamadas pagas ao modelo, e exercita persistência real, anexos, exportação, erros, interrupção, isolamento entre projetos e renderização segura. Capturas em `outputs/agent-workspace-review`.

O executável abre a interface completa existente da Okestre, com seus módulos e o mesmo layout: arquivos, documentos, UI, terminal, Git, Computer, banco, tokens, QA, métricas, estimativas, histórico, agente, Harness e Discovery. O editor de diagramas continua disponível com exportação Mermaid e SVG.

## Executar

Extraia a pasta inteira do ZIP e abra `OkestreDesktop.exe`. Mantenha `_internal` junto ao executável. Python e os recursos visuais estão incluídos. O Windows precisa do Microsoft Edge WebView2 Runtime. Git, Node/npm e outros executáveis usados pelos projetos devem estar instalados e disponíveis no PATH. Este pacote portátil não possui assinatura digital ou atualização automática.

## Projetos e operação

Use o cadastro e o seletor de projetos da interface original. As pastas já registradas no agente são importadas no primeiro carregamento do aplicativo. No Desktop Electron e no Web local, use Configurações → Conexões e permissões para definir uma política persistente (desativada por padrão, leitura ou leitura e edição) e permissões individuais. A política se aplica aos projetos cadastrados sem decisão de acesso e aos futuros, nunca amplia permissões existentes nem restaura compartilhamentos removidos. O Connect registra automaticamente todas as pastas autorizadas anunciadas por cada dispositivo autenticado na conexão do agente, inclusive antes de usar o ChatGPT Work. O vínculo usa device_id e root_id, preserva IDs existentes e diferencia nomes coincidentes sem substituir projetos. O inventário do Connect mostra todos os dispositivos da conta, as pastas anunciadas, os registros e a disponibilidade online; o cadastro manual permanece em Gerenciamento legado. O servidor não descobre pastas que o agente não anunciou e não restaura acessos revogados. A atualização do Connect na VPS é necessária para essa funcionalidade. A inscrição Work pode ser central por dispositivo mediante autorização OAuth explícita para projetos atuais e futuros; inscrições individuais continuam compatíveis. Em Conexões e permissões, copie as instruções da automação central e acompanhe o status e o prazo de renovação. O Desktop não cria a inscrição no cliente ChatGPT por conta própria.

Arquivos, documentos e Git usam as operações da aplicação original, executadas no computador. O terminal abre comandos na pasta do projeto, usando o usuário Windows e suas credenciais. A interface acompanha processos longos e permite encerrá-los, sem o limite de 30 segundos. A saída conserva os últimos 64 KB. Ao fechar o Desktop, os processos iniciados por esse terminal são encerrados.

Os módulos de IA, banco de dados e integrações continuam com seus formulários originais e exigem a configuração dos respectivos serviços. Credenciais e registros da VM não são migrados automaticamente. Conversão de áudio pode exigir FFmpeg. A presença das telas não significa que cada provedor externo esteja configurado ou validado.

## Agente e VM

No Desktop Electron e no Web local, a página de dispositivos abre a seção nativa Conexões e permissões. O motor local é executado no backend do Desktop, reutilizando o arquivo protegido por DPAPI e o bloqueio exclusivo do agente antigo. Encerre o Okestre Local anterior pela bandeja uma única vez para que o motor integrado assuma a conexão. Na primeira conexão, use Conectar com minha conta e autorize o computador no navegador; o Connect atualizado entrega automaticamente a credencial persistente. O código legado continua disponível para servidores anteriores. Não é necessário abrir o agente separado. Pausar impede novas operações; operações já iniciadas devem ser conferidas. O modo legado permanece disponível para execução não integrada.

O status usa o endpoint autenticado `GET /api/local/status` da VM. Uma versão antiga do servidor pode mostrar status indisponível. O token do agente é somente lido para essa consulta e não é enviado à interface.

## Dados

- Desktop: `%LOCALAPPDATA%\OkestreDesktop`; banco e configuração da aplicação completa em `server`, perfil do navegador em `webview`.
- Agente: `%LOCALAPPDATA%\OkestreLocal`, preservado.
- Projetos: suas pastas originais no computador.

O servidor embutido escuta somente em `127.0.0.1`, numa porta livre. A janela recebe uma sessão por endereço de uso único. O HOME do Windows não é substituído, preservando os locais das credenciais Git. Fechar o Desktop encerra o motor local integrado; se estiver usando o modo legado, o agente separado continua com seu ciclo de vida próprio. A VM continua responsável pela conexão com o ChatGPT.

## Desenvolvimento

Instale `requirements-desktop.txt` e PyInstaller. Execute `python okestre-desktop.py` ou compile com `scripts/build-desktop.ps1`. Para testes isolados, use `--home` e `--agent-home`. `--smoke-test arquivo.json` abre a janela oculta, verifica a interface completa e encerra.

Validação: `python -m pytest tests/test_desktop.py -q`, seguida do smoke test do executável empacotado. O build inclui HTML, JavaScript, fontes, templates e contratos do projeto; não inclui bancos, tokens ou arquivos de projetos do usuário.

## Testes de Sistema / Ponta a Ponta

Em Qualidade → Testes E2E, selecione o projeto, cadastre cenários e abra Detalhes para registrar passos, ambiente, resultado e evidências. A lista e os detalhes ficam em `.documents/test/test.md` e `.documents/test/test.details.md`, no mesmo padrão dos documentos de tarefas. Os templates são criados se ainda não existirem. O painel registra o planejamento e os resultados; não executa automaticamente ferramentas de teste.

Estados: Não executado, Em execução, Aprovado, Reprovado e Bloqueado. Somente Aprovado marca `[x]` na lista. O salvamento alerta quando os documentos foram alterados desde o carregamento. O GPT_INSTRUCTIONS.md orienta a criação e execução dos cenários após implementações.

A pasta oficial e permanente do pacote é `outputs/okestre-desktop`. Atualizações substituem o aplicativo nessa pasta, com ele fechado. O cadastro permanece em `%LOCALAPPDATA%/OkestreDesktop`; não remova esse perfil ao atualizar.

## GitHub no Ops Infra

A aba Git / Acessos salva URL HTTPS, branch e autorizações de leitura, push e deploy por projeto. O token é criptografado no diretório `server/git-access` do perfil do Desktop, fora do repositório. O formulário não devolve o segredo e permite removê-lo. Novas gravações de segredos falham se a criptografia estiver indisponível; não há fallback Base64 para gravação.

Configure no GitHub um token fine-grained para o repositório desejado, com Contents Read para leitura ou Read and write para push. Políticas da organização e proteção de branch continuam sendo aplicadas. Workflows exigem suas permissões próprias. O teste consulta o repositório e não executa push.

Com perfil configurado, operações Git pull/push integradas usam a credencial salva, a branch cadastrada e um origin correspondente sem segredo na URL. A sincronização SSH da VM usa a credencial apenas durante a operação e faz fast-forward. Docker Compose remoto exige autorização de deploy para ações que alteram a aplicação. Terminais livres não são restringidos por essas opções. Perfis antigos sem essa configuração mantêm os fluxos anteriores.

Referência de permissões: https://docs.github.com/en/rest/authentication/permissions-required-for-fine-grained-personal-access-tokens

## Extensão QA conectada ao Desktop

1. Instale/atualize a pasta `browser-extension/gitide-qa-annotator` como extensão descompactada no navegador Chromium. O pacote atualizado está em `outputs/okestre-qa-extension.zip`.
2. No Okestre Desktop, selecione um projeto e abra **QA → Extensão QA · conexão local → Gerar código de pareamento**.
3. Copie o conteúdo exibido. Na extensão, cole em **Parear com Okestre Desktop** e clique em **Conectar ao Desktop**.
4. Selecione o **Projeto local** na lista. Abra sua aplicação em `http://localhost:<porta>`, selecione elementos e envie anotações normalmente. Elas aparecem na Central QA do projeto.
5. **Revogar conexões QA**, no Desktop, invalida todos os tokens da sessão. Desconectar na extensão remove a credencial daquele navegador. Fechar/reiniciar o Desktop encerra o pareamento: gere um novo código ao reabrir.

O código não expira por tempo e só pode ser usado uma vez. Gerar outro código invalida o anterior. O pareamento permanece válido até revogação ou encerramento do Desktop. A porta local é obtida do código, sem configuração manual. O token fica em `chrome.storage.local`, sem sincronização de credenciais entre navegadores. A conexão permite listar projetos locais, consultar/criar anotações QA e usar a revisão de texto por IA já configurada no Okestre. Não permite terminal, arquivos, Git ou exclusão de anotações. A revisão de texto continua dependendo do provedor de IA configurado; capturar e salvar QA não requer VM. A extensão realiza QA manual, não executa testes E2E automaticamente.

## Fluxogramas

A tela **Workspace → Fluxogramas** permite manter vários fluxogramas por projeto em `.documents/fluxogramas/*.mmd`. O código Mermaid é o documento principal, com prévia automática, direção TB/LR/BT/RL, zoom e exportação Mermaid/SVG. Use o formulário para adicionar processos, início/fim, decisões, círculos, bancos e subprocessos, ou edite diretamente o código para sintaxes avançadas. Clique em uma declaração simples da prévia para editar seu nó.

Salvar atualiza o arquivo aberto; mudar seu nome renomeia o arquivo e recusa colisão com outro fluxograma. Exclusão pede confirmação. Os documentos são independentes de **Fluxo do projeto**, que continua sendo o guia único de execução da IA em `.documents/flow`. Os fluxogramas não executam tarefas nem substituem esse guia. A exportação SVG usa a última prévia válida correspondente ao código atual.

### Piscinas e raias nos fluxogramas

Em **Formas → Piscina (pool)**, adicione um contêiner com título lateral e três raias iniciais. Nas propriedades, edite o título, os nomes das raias, a largura e a altura de cada raia; adicione até 12 raias ou remova a última. Solte o centro de uma atividade dentro de uma raia para associá-la e encaixá-la dentro dos limites. Ao mover a piscina, suas atividades acompanham o deslocamento; ao retirar a atividade, a associação é removida. Excluir a piscina ou remover uma raia preserva as atividades.

Salvar e reabrir preserva posições e raias. A exportação SVG inclui a piscina; o Mermaid exporta subgrupos com metadados do editor para reimportação. Renderizadores Mermaid externos podem reorganizar os subgrupos. O botão Organizar distribui os nós respeitando as raias e a direção do fluxo; as dimensões da piscina são ampliadas quando necessário. Duplicar uma piscina copia apenas o contêiner e suas raias.


As atividades exibem a piscina e a raia, ou “Sem raia”; cada raia mostra a quantidade de nós e recebe destaque ao selecionar uma atividade associada. Nas propriedades da atividade, **Piscina / raia** permite definir ou remover a associação. Nas propriedades da piscina, **Orientação da piscina** alterna raias em linhas (horizontal) ou colunas (vertical), reposicionando as atividades associadas. O comprimento e o tamanho das raias são ajustáveis.

O caminho **Inteligente — desviar de nós** é o padrão das novas conexões. Recalcula trajetos ortogonais ao mover nós, evita obstáculos e cabeçalhos, mantém conexões de uma mesma raia dentro dela e prioriza cruzamentos perpendiculares entre raias. Conexões antigas com caminho explicitamente definido conservam essa opção e podem ser alteradas nas propriedades. Atividades sobrepostas ou portas sem passagem podem impedir uma rota; nesse caso aparece “Sem rota livre” e a exportação SVG solicita corrigir a posição ou as portas. Mermaid preserva a estrutura e as preferências, mas seu renderizador calcula o próprio trajeto.


### Código Mermaid compacto

O painel Código, o arquivo `.mmd` salvo e a exportação Mermaid mostram somente a estrutura do fluxo, estilos e conexões, com declarações dentro das raias e identificadores curtos (`r1`, `r2`). Posições, orientação, portas, roteamento e vínculos com outros fluxogramas ficam no `.editor.json`. Aplicar edições no painel preserva os detalhes dos elementos existentes. Importar apenas o `.mmd` reconstrói o layout e usa as configurações padrão; para transportar o desenho exato, mantenha também seu `.editor.json`. Arquivos anteriores com metadados `%% okestre-*` continuam sendo lidos; o próximo salvamento usa o formato compacto.

### Nós Mensagem e Nota

Em **Fluxogramas → Formas**, Mensagem usa um envelope e Nota usa uma folha com canto dobrado. Ambos permitem editar texto e cores, conectar pelos quatro lados, copiar, duplicar e associar a uma raia. Mensagem representa uma comunicação no desenho; seu uso não envia mensagens. No Mermaid compacto, mensagens são identificadas por `✉` no texto e notas usam `shape: notch-rect`; reimportar preserva os tipos. O SVG mantém os respectivos desenhos.

### Ícones de tipo de ação

Nas propriedades de um nó, **Tipo de ação** permite escolher Nenhum, Usuário, Sistema, Automação, IA, Loading, Data, Email, Resend, Supabase ou Bird. Data usa um ícone de banco de dados e aparece como [Data] no código. O ícone aparece acima do texto; Loading exibe um indicador giratório e respeita a preferência de movimento reduzido do Windows. O tipo acompanha o nó ao salvar, copiar ou duplicar. A exportação SVG inclui o ícone estático; no Mermaid compacto, o nome entre colchetes no início do rótulo (por exemplo, [Usuário] ou [Sistema]) preserva a identificação na reimportação. Arquivos anteriores com símbolos continuam sendo aceitos. O tipo indica a função desenhada para a etapa.

### Regras e notas por fluxo

A barra do fluxograma oferece **Adicionar nota** e **Regras (quantidade)**. Adicionar nota abre um campo de texto amplo e um seletor de nó; quando há um nó selecionado, a nota já é vinculada a ele. Também é possível escolher **Fluxo inteiro**. Cada nota permite editar o texto, trocar o vínculo ou excluir. Use **Salvar no projeto** para gravar as alterações; desfazer/refazer também contempla as regras.

As notas ficam no final do mesmo arquivo `.mmd`, em uma seção legível de comentários Mermaid:

```text
%% REGRAS
%% Regra regra1 | Nó: n2
%% | E-mail obrigatório.
%% | Não permitir cadastro duplicado.

%% Regra regra2 | Nó: fluxo
%% | Regra que vale para todo o fluxo.
%% FIM DAS REGRAS
```

O painel Código e a exportação Mermaid incluem essa seção. Editar e aplicar o código também atualiza o painel de regras; importar o `.mmd` sozinho recupera notas e vínculos. Excluir um nó preserva sua nota e sinaliza o vínculo como “Nó removido”, permitindo selecionar outro destino. Cada fluxo aceita até 100 notas, com até 10.000 caracteres por nota, respeitando o limite total de 200 KB do documento.

As regras são apresentadas em accordion: clique no cabeçalho para expandir ou recolher; somente uma fica aberta por vez. O campo **Nome da regra** permite identificar cada item, e o cabeçalho também mostra o nó associado. Novas notas abrem automaticamente para edição. O nome é preservado no mesmo `.mmd` por uma linha `%% Nome: Nome da regra`, logo abaixo da identificação da regra; notas antigas sem nome continuam sendo carregadas e recebem um título de apresentação.

### Cor dos rótulos de conexão

Em **Editar conexão → Cor do rótulo**, escolha Vermelho, Verde, Azul ou Amarelo. **Padrão** remove a personalização. A cor destaca o texto e o fundo do rótulo, mantendo a linha original. A preferência é salva no `.editor.json`, preservada ao reaplicar o código no editor e incluída no SVG. A exportação Mermaid mantém o código compacto e usa as cores do próprio renderizador.

O comprimento da piscina e o tamanho de cada raia não têm limite máximo definido pelo editor. Permanecem os mínimos de 400 e 120, respectivamente. Dimensões maiores são preservadas na duplicação e no arquivo do editor, em ambas as orientações.


### Inserção de etapas e organização automática

Selecione uma conexão e use **Inserir nó nesta conexão**. O editor cria um processo intermediário, substitui `origem → destino` por `origem → novo nó → destino`, preserva o rótulo e a cor no primeiro trecho e reorganiza o desenho. Edite o texto, a forma e o tipo de ação do novo nó nas propriedades. Quando a conexão está na mesma raia, o nó inserido pertence a ela; em conexões entre raias, começa na raia de origem. A numeração do código segue as conexões e os vínculos das regras são preservados. Uma única ação Desfazer reverte a inserção.

Ative **Auto-organizar** na barra para reorganizar após mudanças na estrutura, incluindo adição/remoção de nós, alteração de conexões e código aplicado. Edição de texto e arraste manual não disparam a organização; a próxima mudança estrutural aplica o layout novamente. A preferência fica salva no `.editor.json` de cada fluxo. **Organizar** também funciona com piscinas, respeitando raias, ramificações e retornos, nas quatro direções e em ambas as orientações; amplia a piscina sem reduzir dimensões maiores já definidas.


### Numeração do código pela ordem do fluxo

Os identificadores exibidos no Mermaid são calculados pela sequência das conexões: `n1`, `n2`, `n3` e assim por diante. Inserir uma etapa entre o início e a antiga segunda etapa faz a nova aparecer como `n2`, deslocando a numeração das seguintes. Declarações, conexões e referências das regras acompanham a nova numeração. Piscinas usam `p1`, `p2`, para não consumir números dos nós. Ramificações, retornos e nós ainda desconectados são tratados de forma determinística.

Essa atualização do código independe da opção Auto-organizar, que controla somente o posicionamento visual. Uma prévia de código sem edições pendentes acompanha as alterações feitas no canvas em tempo real; se o texto do código estiver sendo editado, ele é preservado até aplicar ou fechar o painel. Arquivos antigos continuam sendo lidos com seu layout e suas regras; o próximo salvamento grava a numeração atualizada. As regras continuam ligadas ao mesmo elemento mesmo quando seu número visível muda.

### Nó Ação

Em **Fluxogramas → Formas → Ação**, adicione uma etapa com cantos arredondados e ícone de execução. Edite o texto, as cores e o Tipo de ação nas propriedades, conecte pelos quatro lados ou associe a uma raia. O tipo da forma é preservado no Mermaid compacto pelo prefixo `[Ação]`; por exemplo, `n2("[Ação] [Sistema] Executar rotina")`. O SVG inclui o desenho da forma.

### Nó Notificação

Em **Fluxogramas → Formas → Notificação**, adicione uma etapa com cantos arredondados e ícone de sino. Permite editar texto, cores e Tipo de ação, conectar a outros nós e associar à raia. O Mermaid compacto preserva a forma pelo prefixo `[Notificação]`, por exemplo `n2("[Notificação] [Email] Avisar novo cadastro")`; o SVG inclui o sino.

### Nó Feedback

Em **Fluxogramas → Formas → Feedback**, adicione uma etapa com ícone de balão de conversa. Permite editar texto, cores e Tipo de ação, conectar e associar a uma raia. O Mermaid compacto preserva a forma pelo prefixo `[Feedback]`; o SVG inclui o desenho do balão.

Nas propriedades do nó Feedback, **Cor do feedback** oferece Vermelho, Verde, Amarelo, Laranja e Nenhuma. As cores ajustam o fundo e a borda; Nenhuma restaura a aparência padrão. A seleção é preservada no salvamento, no Mermaid pelos estilos nativos e no SVG.

### Tags Novo e Atualização

Nas propriedades de um nó, **Tag do nó** oferece Nenhuma, Novo e Atualização. A tag aparece acima do nó; a identificação da raia é deslocada para evitar sobreposição. Nenhuma remove a tag. A seleção acompanha o nó no salvamento, cópia e duplicação. No Mermaid, a tag fica no fim do rótulo como `[Novo]` ou `[Atualização]` e é recuperada na reimportação. O SVG também inclui o selo visual.

## Prévia Front-end e inspetor CSS

Abra **Workspace → Prévia Front-end**, informe a pasta do front-end e clique em **Renderizar**. React/Vue com Vite abrem diretamente dos fontes; **Preparar dependências** instala os pacotes npm necessários sem scripts de instalação. O pacote inclui Chromium, Node e npm.

Alterne entre **Navegar** (mouse, teclado, rolagem, links e histórico) e **Inspecionar** (seleção visual de regras CSS). Salvar altera apenas as declarações da regra original, com snapshots e proteção contra alterações concorrentes. CSS Modules e Vue scoped são mapeados à origem quando há correspondência única. Não são criados overrides ou estilos inline. Classes compartilhadas afetam seus demais usos. CSS transformado sem vínculo seguro permanece somente leitura.

O front-end executa isolado de APIs e serviços externos. O Vite fornece HMR; o processo é encerrado ao fechar a prévia ou o aplicativo. Projetos com outros servidores de desenvolvimento podem usar sua saída HTML, mas não são iniciados por scripts genéricos que também poderiam executar back-end.
