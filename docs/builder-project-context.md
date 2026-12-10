# Contexto do projeto na IA do Builder

O Desktop fornece a pasta do projeto cadastrado ao iniciar seu processo isolado do Builder. A conversa não escolhe nem altera essa pasta. Cada processo mantém seu próprio vínculo; trocar a pasta cadastrada exige reiniciar esse processo.

Codex CLI e OpenAI API recebem quatro ferramentas adicionais pelo catálogo existente:

- `okestre_project_overview`: identifica o projeto e os arquivos da raiz.
- `okestre_project_list`: navega pelas pastas, com paginação de 100 entradas.
- `okestre_project_read`: lê até 200 linhas/12.000 caracteres por chamada, de arquivos de até 512 KB.
- `okestre_project_search`: busca literal limitada a 150 arquivos, 2 MB e 40 resultados por chamada. A busca retorna limites e continuação; não é uma auditoria completa.

Essas ferramentas não escrevem arquivos nem executam comandos. Caminhos absolutos, travessia de diretórios e links são rejeitados. Credenciais conhecidas, arquivos binários, bancos de dados, dependências e artefatos gerados são excluídos. Valores reconhecidos como segredos são mascarados; isso não substitui a prática de manter credenciais fora do código-fonte.

As alterações continuam usando as ferramentas nativas do editor. A IA deve consultar a implementação original e preservar bindings, rotas, eventos e integrações. Leitura não é importação: uma tela externa que ainda não existe no modelo do Builder precisa de adaptação explícita. A IA deve informar vínculos faltantes e não substituir funcionalidades por dados estáticos nem afirmar integração sem validação.

O build `scripts/prepare-builder-ai.mjs` aplica a adaptação do bridge e inclui `project-reader.mjs` no pacote. Não altera o checkout original do Builder. Atualizações no Desktop instalado exigem um novo pacote; conversas já abertas devem ser reiniciadas para receber o novo catálogo.
