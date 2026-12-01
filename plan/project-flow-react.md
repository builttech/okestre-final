# Fluxo do Projeto com React Flow

O canvas agora usa `@xyflow/react`, React e Dagre já instalados em `frontend/flowcharts`. O bundle do Fluxograma existente permanece separado e não foi reconstruído por esta alteração.

O controlador `static/project-flow.js` mantém os contratos de validação, ativação, leitura, escrita, recuperação de rascunhos por projeto e inspector. `frontend/flowcharts/project-flow.jsx` substitui o canvas DOM/SVG manual com nós e conexões React Flow. O formato v1 de `.documents/flow/flow.editor.json` e o Mermaid `.documents/flow/flow.mmd` foram preservados, sem migração de arquivos existentes.

Recursos: navegação por arraste/scroll, zoom, ajuste à tela, minimapa, organização por topologia via Dagre, seleção e edição pelo painel, arraste da paleta e conexões com portas Sim/Não separadas. Remoção de nó/conexão continua no painel, com confirmação ao excluir nó. Ativação continua apenas orientando a IA, sem executar comandos ou deploy.

Build: `npm.cmd run build:project-flow` em `frontend/flowcharts`. Gera `static/project-flow-canvas.js` e `.css`, já referenciados pelo HTML.

Validação: teste Edge/Playwright com HTML/CSS/bundles reais e API de arquivos simulada, cobrindo criação, edição, arraste, organização, salvar/recarregar, ativação válida e bloqueio de fluxo desconectado, conexões Sim/Não. Não equivale a teste de persistência no servidor ou deploy.
