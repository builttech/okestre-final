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
