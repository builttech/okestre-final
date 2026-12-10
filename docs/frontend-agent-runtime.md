# Frontend Action Runtime — escopo de homologação 1.10.68

## Seleção de execução

O seletor Ambiente de execução fica no composer. Backend preserva o comportamento anterior. Frontend usa exclusivamente ferramentas ui_* e adaptadores registrados; Automático decide uma vez antes da inferência por página e termos conhecidos, sem fallback silencioso. A janela mostra execução e interrupção. O escopo contextual não navega para outras páginas. Ações em editores usam estado observado e confirmação humana para mudanças, nunca seletores arbitrários ou execução de JavaScript gerada pelo modelo.

## Contratos suportados

| Módulo | Operações |
| --- | --- |
| Arquivos / Monaco | Abrir arquivo de texto existente, consultar estado e substituir texto como rascunho com undo. |
| Tiptap | Consultar e editar documento aberto, salvar mediante confirmação. |
| Fluxogramas | Criar/substituir Mermaid como rascunho; filtrar lista. |
| Project Flow | Alterar título/instruções de nó e nome do workflow como rascunho; sem ativação automática. |
| Agent Studio | Consultar catálogo, abrir revisão e editar papel/instruções/formato como rascunho; sem publicar. |
| Diagramas ER | Abrir editor integrado ou diagrama da biblioteca, aplicar Mermaid ER após confirmação, salvar manualmente. |
| Builder | Navegar painéis, listar e selecionar camada visível em Camadas, habilitar Add Layout quando disponível, alterar padding por eixo ou lado no inspetor nativo. Usa controles e autosave do Builder; não modifica fontes upstream. |
| Discovery | Preencher URL pública sem credenciais, consulta ou fragmento; não envia nem extrai. |

Os formulários cadastrados são workflow_name, flowchart_filter e discovery_url. Não há preenchimento universal, envio automático, manipulação de credenciais, operações de infraestrutura, terminal, exclusão, criação arbitrária de componentes, edição genérica de propriedades do Builder ou execução livre de scripts. O Builder usa controles nativos existentes; os efeitos de autosave são informados antes da confirmação. Cancelamento não desfaz operações já confirmadas.

## Agentes versionados

A seleção individual, menções @, equipes e planejamento confirmado reutilizam o Agent Engine. Cada revisão resolve seus subagentes, modelo e condições. A interseção das permissões salvas com as globais converte leitura em capacidades ui de consulta/navegação e escrita em capacidades ui de edição, sempre após confirmação humana. Nenhuma ferramenta direta de backend é habilitada. O contexto da página restringe ainda mais o contrato.

A interface é um único recurso mutável: toda equipe visual é serializada, inclusive em modos paralelos e grafos. A confirmação informa isso. Não há registro automático de novas memórias por esse runtime; o restante do Agent Engine conserva seu comportamento. Limite de 3 agentes, 6 etapas, 12 ações visuais por execução e timeout de 45 segundos por confirmação; agentes/equipes mantêm seu limite de 180 segundos. Resultados e eventos usam o Gateway. A execução visual não equivale a Computer Use genérico nem a controle do sistema operacional.

## Homologação

A validação automatizada utiliza provedores simulados, navegador real e projetos de teste isolados. Provedores reais, instalação sobre dados existentes, assinatura digital e operações visuais além dos contratos registrados não são cobertos. Schema 23 preservado. O escopo deve permanecer congelado para homologação, sem novas fases.
