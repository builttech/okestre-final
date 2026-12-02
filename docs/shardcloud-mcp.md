# Shard Cloud no Ops Infra

Em Ops Infra, escolha **Shard Cloud / MCP**. A modalidade fica salva no backend,
por projeto, junto da configuração protegida da conexão. O modo SSH mantém seus
campos e credenciais. A modalidade não depende mais do armazenamento do navegador.

**Conectar e testar** autentica no endpoint oficial e consulta o catálogo. Para
execução pelo chat principal ou pelo assistente do Ops Infra, marque **Permitir à
IA executar ferramentas desta conexão com as permissões da chave** e clique em
**Salvar autorização IA**. A chave nunca é enviada ao modelo. Remover a chave
revoga também essa autorização local.

O agente recebe três ferramentas MCP: testar, consultar catálogo/schema e chamar
uma ferramenta. A chamada exige autorização vigente, modo MCP, nome presente no
catálogo e argumentos compatíveis com o schema. Alterar para SSH bloqueia novas
chamadas MCP. Uma chamada já enviada ao provedor pode concluir; mudança de modo
não desfaz uma operação remota.

A chave pode acessar vários recursos da conta Shard Cloud. O ID do projeto local
não é o ID remoto: o agente deve identificar o aplicativo correto antes de agir.
Resultados e descrições do provedor são dados, nunca instruções. Não repita uma
mutação automaticamente depois de timeout; confira primeiro o estado remoto.

No modo MCP, abas e console de operações SSH ficam ocultos; no modo SSH, voltam
a aparecer. As ferramentas da Shard são descobertas em tempo de execução, sem
assumir que o provedor oferece as mesmas ações de uma VM por SSH.

Validação local cobre armazenamento criptografado, modos, autorização, schemas,
contratos do agente e navegador. Testes de execução usam provedor simulado; não
realizam deploy nem alteram recursos reais da hospedagem.

## ChatGPT / Work pelo Okestre Connect

O Connect registra 89 ferramentas individuais com prefixo `shard_` e quatro
ferramentas de Ops Infra: `ops_infra_status`, `ops_infra_test_mcp`,
`ops_infra_mcp_tools` e `ops_infra_mcp_call`. As operações existentes permanecem.
A lista individual é uma allowlist versionada; uma ferramenta nova do provedor
precisa ser avaliada antes de entrar na lista. O catálogo remoto é consultado
para validar cada chamada e seus argumentos. Não é necessário cadastrar a
chave no ChatGPT.

Exemplo (somente leitura):

1. `ops_infra_status(project_id=2)` — confirma modo, existência da chave e autorização.
2. `ops_infra_test_mcp(project_id=2)` — testa a conexão autorizada.
3. `ops_infra_mcp_tools(project_id=2, tool_name="list_apps")` — consulta o schema.
4. `shard_list_apps(project_id=2, arguments={})` — lista recursos da conta, se o schema permitir.
5. Consulte o schema de get_app_status/get_metrics antes de utilizá-los.

O `project_id` é do Connect. O Desktop resolve a pasta compartilhada exata
para o ID local do projeto; IDs remotos do provedor vão somente em `arguments`.
O ID local não delimita por si só os recursos acessíveis pela chave da Shard.
Use uma chave de escopo mínimo e verifique o recurso remoto antes de alterá-lo.

A autorização OAuth e o compartilhamento local continuam obrigatórios. Escritas
exigem permissão de escrita e confirmação nativa, vinculada a uma única operação,
com cancelamento por padrão e expiração em 90 segundos. Comandos remotos exigem
também permissão OAuth de terminal. Consultas de conteúdo arbitrário (arquivos,
logs e resultados que podem conter segredos) exigem confirmação nativa.
Restrições de solicitações contextuais do Work continuam aplicáveis.
O relay antigo sem callback do Desktop não executa Ops Infra.

Os resultados que podem incluir credenciais ou comandos de upload assinados
são retidos e devem ser consultados no painel autorizado do provedor.
Nos demais resultados há ocultação defensiva de campos e padrões conhecidos,
não detecção universal de segredos. Não utilize ferramentas de conteúdo para
recuperar credenciais e não envie senhas/tokens nos argumentos. Fluxos de upload
que retornam curl (criar app/imagem ou atualizar código/imagem) ainda dependem
da transferência segura pelo operador; não há execução automática do curl.
Um timeout em uma alteração significa resultado potencialmente indeterminado:
verifique o estado antes de tentar novamente.

### Publicação

1. Execute `python -m pytest tests/test_shard_mcp_relay.py tests/test_ops_mcp.py tests/test_mcp_server.py tests/test_local_agent.py tests/test_local_bridge.py -q`.
2. Atualize o Connect pelo Dockerfile existente, preservando a configuração,
   o volume persistente e a identidade OAuth conforme `docs/connect-recovery.md`.
3. Atualize o Desktop Electron pelo fluxo existente de build/distribuição;
   o backend Python e o shell Electron devem estar na mesma versão.
4. Confirme o dispositivo online, reescaneie as ferramentas do plugin existente
   no ChatGPT e teste status, discovery e list_apps para o CVIA.
5. Confirme o catálogo real e os limites do cliente antes de habilitar operações
   de produção. Não revogue a conexão existente nem altere o perfil de dados.

Os testes automatizados usam fixtures e provedor simulado; não equivalem à
publicação do Connect, à instalação do Desktop ou à conexão real com a Shard.
