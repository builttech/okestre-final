# Bancos conectados ao projeto

Em **Banco de Dados → Conexões e IA**, selecione um projeto do Okestre.

- **Supabase / Neon:** clique no provedor, autorize no navegador e escolha um projeto autorizado. O Okestre testa uma consulta antes de salvar. O Neon usa o banco padrão do projeto. A autorização usa os servidores MCP oficiais, registro dinâmico do cliente e PKCE; não exige cadastrar um aplicativo OAuth próprio.
- **PostgreSQL / MySQL:** cole a URL ou preencha host, porta, banco, usuário e senha. O botão **Testar e conectar** valida o acesso antes de salvar.
- **IA habilitada:** na próxima mensagem, o agente nativo recebe as ferramentas de descoberta, estrutura e consulta por identificador. Credenciais não entram no prompt. Desabilitar a IA bloqueia também chamadas seguintes em uma execução já iniciada.
- **Desconectar:** remove a conexão e os tokens locais associados. O consentimento remoto pode ser revogado nas configurações do provedor.

O OAuth por navegador requer o aplicativo/backend no mesmo computador do navegador. O retorno usa uma porta temporária em `127.0.0.1`, estado aleatório e PKCE, sem depender dos cookies do navegador externo. Em uma instalação web remota, use a conexão PostgreSQL direta. O gerenciamento exige uma sessão de administrador; tokens de API sem identidade de usuário não recebem acesso às conexões pessoais.

O acesso desta interface é **somente leitura**: uma instrução SELECT por chamada, funções limitadas, até 200 linhas/64 KB. PostgreSQL e MySQL usam transações de leitura e limites de tempo. Os MCPs oficiais são configurados em modo de leitura. Bancos externos usam TLS com verificação de certificado; a exceção sem TLS é exclusiva de localhost. Use credenciais com privilégios de leitura no banco. Resultados retornados à IA passam a integrar a conversa com o modelo configurado.

Credenciais, registro OAuth e tokens são cifrados no armazenamento local, com a mesma chave da infraestrutura OAuth existente. Não são guardados no localStorage nem retornados pelos endpoints de listagem. Preserve o segredo de sessão ao migrar o armazenamento.

## Validação

```powershell
.venv-sdk/Scripts/python.exe -m pytest tests/test_database_connections.py tests/test_database_connections_browser.py tests/test_agents_sdk.py -q
```

Os testes cobrem API, CSRF, isolamento por usuário/projeto, revogação, bloqueio de SQL de escrita, configuração dos drivers, estado do callback OAuth, interface responsiva e execução do agente SDK com modelo de teste. Drivers e respostas de banco são simulados nesses testes. A descoberta OAuth real de ambos os provedores foi verificada até gerar a URL de consentimento; consulta real depende da autorização de uma conta com projeto acessível.

O código-fonte e o empacotamento foram preparados; esta alteração não gera nem instala automaticamente uma nova versão do Electron. O trabalho anterior de atualização automática permanece separado e pendente.

Referências oficiais:
- [Supabase MCP](https://supabase.com/docs/guides/ai-tools/mcp)
- [Neon MCP e modo de leitura](https://github.com/neondatabase/mcp-server-neon#scopes-and-read-only-mode)
