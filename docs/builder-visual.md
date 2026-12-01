# Builder Visual no Electron

Selecione um projeto do Okestre e abra **Builder Visual** no menu lateral. O editor abre automaticamente no único documento visual vinculado ao projeto ativo. Não existe uma segunda lista de sites nem um cadastro de projeto separado. O nome exibido vem do Okestre. O conteúdo é salvo automaticamente e reaberto ao retornar à área ou reiniciar o aplicativo. Ctrl+S no editor também solicita a gravação; o fechamento aguarda a confirmação do salvamento.

Cada projeto do Okestre tem seu próprio armazenamento em `%LOCALAPPDATA%/OkestreDesktop/builder/projects/<id>/`: SQLite, imagens, backups e `okestre-project.json`, que fixa o vínculo. O armazenamento do Builder original em `.canvaly` permanece separado. Preserve a pasta completa de dados ao transferir uma instalação.

Na primeira abertura após atualizar da versão 1.3.0, o vínculo reutiliza o documento salvo mais recente; registros vazios têm prioridade menor. Se não houver documento, cria o vínculo automaticamente. Os demais registros legados permanecem no banco e nos backups, mas não aparecem como projetos adicionais. Depois de criado, o vínculo não muda conforme a data dos outros registros.

O fechamento normal do Electron aguarda o salvamento do Builder. Em caso de falha, mantém o aplicativo aberto para nova tentativa. O autosave e os backups não substituem a confirmação de gravação antes de desligar o computador.

## Escopo desta etapa

O Agente do Okestre usa o mesmo `AgentChat` React do Builder (conversas, compositor, anexos, atividade e interrupção), compilado em `assistant.html`. A interface antiga não é mais montada. O histórico do agente do workspace é separado do documento visual e salvo por projeto, com confirmação antes do encerramento do Electron.

Os provedores disponíveis são Codex CLI e OpenAI API. O agente do workspace usa os contratos de ferramentas e permissões do Okestre; o agente visual usa as ferramentas de edição do Builder. Codex usa o login instalado no computador. A API usa a configuração do servidor, sem enviar a chave ao iframe. Modelos locais não aparecem nos seletores e são recusados no runtime nativo. Configurações antigas de outros provedores passam a usar Codex, sem apagar a chave salva.

Projetos locais novos recebem a pasta `frontend/` ao serem cadastrados, com Next.js, React e TypeScript. O Builder materializa automaticamente o código da versão principal nessa pasta após as edições e ao salvar/fechar; versões visuais alternativas só afetam o front-end ao serem incorporadas à principal. Usa o mesmo gerador de código, componentes, estilos, serviços e assets do Builder, sem download de ZIP. O documento visual continua preservado no armazenamento local.

O manifesto `.okestre/builder-source.json` registra os arquivos gerenciados. Alterações externas interrompem a sincronização com aviso, sem sobrescrevê-las; a versão anterior dos arquivos alterados fica em `.okestre/builder-backups/`. Arquivos não gerenciados são preservados. Esta integração escreve do Builder para o front-end; não importa automaticamente alterações externas para o canvas. Dependências podem ser instaladas em `frontend/` com `npm install`; `npm run build` compila a aplicação. Projetos remotos clonados e pastas frontend preexistentes não recebem o scaffold inicial.

As ferramentas do Builder aparecem no sidebar do Okestre, com retorno em “Todas as áreas”. Os painéis de camadas, páginas e propriedades permanecem no editor para preservar suas interações. A barra interna de ícones fica oculta, e o tema acompanha o Okestre. O botão de IA abre o agente existente do Okestre.

Renomeações e exclusões de páginas e pastas sincronizam a hierarquia em `frontend/app/`, incluindo pastas vazias declaradas no Builder. O manifesto versão 2 registra também os diretórios. Pastas antigas gerenciadas são removidas somente quando vazias, sem exclusão recursiva; conteúdo manual é preservado. Manifestos anteriores usam os caminhos dos arquivos registrados para identificar seus diretórios. Pastas órfãs que já não constavam no manifesto anterior não são apagadas por adivinhação.

- Editor, canvas e prévia compilados e incluídos no aplicativo.
- Um documento visual por projeto do Okestre, edição, salvamento e reabertura local, com histórico e backups do Builder.
- Isolamento por projeto do Okestre e autenticação dos endpoints locais.
- IA nativa Vibe conectada ao Codex CLI instalado e autenticado no computador. A ponte inicia com o Builder, usa os endpoints autenticados do projeto e encerra os processos Codex ao fechar. Nenhuma credencial é copiada para o pacote. Publicação externa continua separada da sincronização local.

## Build e verificação

Os inputs nativos de Elements (texto, e-mail, senha, select, multiselect, data, hora, contador, OTP, telefone, textarea, prompt e edição inline) usam os presets de tipografia, espaçamento, raio e borda também nos estilos calculados. As tabelas internas de cálculo permanecem numéricas para evitar concatenações inválidas de `var(...)` com `px`. A adaptação roda somente nos templates distribuídos: a atualização de projetos reconhece versões anteriores exatas e preserva componentes personalizados e overrides explícitos de estilo da instância. `tests/test_builder_input_presets_browser.py` verifica renderização e propagação dos tokens no canvas.

`scripts/build-builder.ps1` cria uma cópia de build do checkout informado, sem copiar `.env`, credenciais ou metadados Git. Usa suas dependências já instaladas. O checkout original não é alterado. O bundle inclui licenças, avisos e `builder-source.zip` com o código adaptado. O processo Node usa portas locais livres e encerra junto com o Okestre.

```powershell
./scripts/build-builder.ps1 -Source 'C:/Users/augus/.workspace/builder-main/builder-main'
.venv-sdk/Scripts/python.exe -m pytest tests/test_builder_runtime.py -q
.venv-sdk/Scripts/python.exe tests/builder_electron_smoke.py
.venv-sdk/Scripts/python.exe tests/builder_routes_electron.py
./scripts/build-electron.ps1
.venv-sdk/Scripts/python.exe tests/builder_electron_smoke.py --executable 'C:/projects/okestre-final/outputs/okestre-electron/win-unpacked/Okestre Desktop.exe'
```

O teste nativo usa perfis de teste em `outputs`, abre o editor diretamente pelo projeto do Okestre, insere texto no canvas, salva, alterna de área, encerra o Electron e repete a abertura em outro processo. Confere também a ausência do cabeçalho extra e da lista de sites. Os testes de runtime validam vínculo único, isolamento e preservação dos registros legados. Não usam Git nem alteram os projetos pessoais.
