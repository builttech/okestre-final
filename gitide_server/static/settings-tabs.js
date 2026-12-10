(function () {
  const PROMPT_COPY_CONFIG_PATH = '.gitide/prompt-copy.json';

  function activeProjectContext() {
    const appState = window.gitideAppState || {};
    const selector = document.getElementById('project-selector');
    const stateProjectId = appState.activeProjectId ? String(appState.activeProjectId) : '';
    const projectId = stateProjectId || selector?.value || localStorage.getItem('gitide_active_project_id') || '';
    const projectFromState = appState.activeProject && String(appState.activeProject.id) === String(projectId)
      ? appState.activeProject
      : null;
    const projectFromList = Array.isArray(appState.projects)
      ? appState.projects.find((project) => String(project.id) === String(projectId))
      : null;
    const selected = Array.from(selector?.options || []).find((option) => option.value === String(projectId))
      || selector?.selectedOptions?.[0];
    const projectName = (
      projectFromState?.name
      || projectFromList?.name
      || selected?.textContent
      || (projectId ? `Projeto ${projectId}` : 'Projeto ativo não selecionado')
    ).trim();
    return { projectName, projectId };
  }

  let selectedPromptCopyTemplate = 'base';
  let promptCopyConfig = { version: 1, templates: {} };
  let promptCopyConfigProjectId = null;
  let promptCopyDirty = false;

  function promptRequestHeaders(json = false) {
    const headers = {};
    const apiKey = window.gitideAppState?.apiKey || '';
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
    if (json) headers['Content-Type'] = 'application/json';
    return headers;
  }

  function sanitizePromptContent(text) {
    return String(text || '')
      .replace(/^\s*Token\s+Act\s+IA\s*:\s*.*$/gmi, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  function getPromptTemplate(key = selectedPromptCopyTemplate) {
    return promptCopyTemplates[key] || promptCopyTemplates.base;
  }

  function getSavedPromptContent(key = selectedPromptCopyTemplate) {
    const saved = promptCopyConfig?.templates?.[key];
    if (typeof saved === 'string') return sanitizePromptContent(saved);
    if (saved && typeof saved.content === 'string') return sanitizePromptContent(saved.content);
    return '';
  }

  async function loadPromptCopyConfig(force = false) {
    const { projectId } = activeProjectContext();
    if (!projectId) {
      promptCopyConfig = { version: 1, templates: {} };
      promptCopyConfigProjectId = null;
      return;
    }

    if (!force && promptCopyConfigProjectId === String(projectId)) return;

    promptCopyConfigProjectId = String(projectId);
    promptCopyConfig = { version: 1, templates: {} };

    try {
      const response = await fetch(`/api/projects/${projectId}/files/read?filepath=${encodeURIComponent(PROMPT_COPY_CONFIG_PATH)}`, {
        headers: promptRequestHeaders()
      });

      if (response.status === 404) return;
      if (!response.ok) throw new Error('Falha ao carregar prompts salvos.');

      const data = await response.json();
      const parsed = JSON.parse(data.content || '{}');
      promptCopyConfig = {
        version: 1,
        ...parsed,
        templates: parsed.templates && typeof parsed.templates === 'object' ? parsed.templates : {}
      };
    } catch (error) {
      console.warn('[Prompt Copy] Não foi possível carregar prompts salvos:', error);
      setCopyStatus('Prompts salvos indisponíveis. Usando padrão.');
    }
  }

  async function savePromptCopyConfig() {
    const { projectId } = activeProjectContext();
    if (!projectId) throw new Error('Nenhum projeto ativo selecionado.');

    const payload = {
      version: 1,
      updated_at: new Date().toISOString(),
      templates: promptCopyConfig.templates || {}
    };

    const response = await fetch(`/api/projects/${projectId}/files/write`, {
      method: 'POST',
      headers: promptRequestHeaders(true),
      body: JSON.stringify({
        filepath: PROMPT_COPY_CONFIG_PATH,
        content: JSON.stringify(payload, null, 2)
      })
    });

    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.detail || 'Falha ao salvar prompt.');
    }

    promptCopyConfig = payload;
  }

  function buildPromptContextHeader() {
    const { projectName, projectId } = activeProjectContext();
    return [
      `Projeto ativo: ${projectName}`,
      projectId ? `ID do projeto: ${projectId}` : 'ID do projeto: não selecionado',
      '',
      'Confirme o vínculo de ID, nome e workspace pelo sistema. Use o ID acima apenas nesta instância de API; IDs do MCP remoto podem ser distintos. Se o vínculo ou resposta divergir, interrompa; nunca tente outro ID por aproximação.',
      'Exemplo: /api/projects/' + (projectId || '{project_id}') + '/...',
      'Autenticação: use a autenticação configurada na GPT Action ou na IA nativa. Nunca inclua tokens, senhas ou chaves neste prompt.',
    ].filter(Boolean).join('\n');
  }

  function buildCommonExecutionRules() {
    return [
      '--- REGRAS OBRIGATÓRIAS ---',
      'Você é um Agente de Engenharia de Software conectado ao computador local do usuário via Act IA.',
      'Antes de realizar qualquer tarefa de leitura, escrita ou execução de comandos, você DEVE verificar se existe o arquivo \'GPT_INSTRUCTIONS.md\' na raiz do workspace do projeto atual (usando o endpoint de leitura de arquivos).',
      'Se o arquivo existir, leia e siga rigorosamente todas as diretrizes, fases de análise e o protocolo de execução contidos nele.',
      'Crie ou atualize o pacote Harness na sequência correta e obrigatória: TAP, REQs macro, RFs detalhados, arquitetura global e modular, Task List, Task Details e Estimativa.',
      'Não solicite aprovação isolada entre REQ, RF, arquitetura global e modular, Task List, Task Details e Estimativa. Depois de criar/revisar todo o pacote, solicite a aprovação única: "Aprovado executar o pacote Harness".',
      'Após a aprovação única, execute todas as tasks aprovadas em ordem, uma por vez, sem pedir nova aprovação entre tasks.',
      'Nunca sobrescreva task.details.md apagando seções anteriores; anexe nova seção ou atualize somente a seção da task atual.',
      'Antes de gerar nova estimativa, releia GPT_INSTRUCTIONS.md, .documents/task/task.md, .documents/task/task.details.md, .documents/estimativa.json e .documents/estimativa.md quando existirem.',
      '.documents/estimativa.json e .documents/estimativa.md são arquivos únicos, vivos e acumulativos. Preserve todo histórico existente, atualize somente a estimativa ativa ou a seção necessária e não quebre os campos top-level usados pela UI.',
      '',
      '--- VALIDAÇÃO QUANDO O PROJETO RODA EM VM ---',
      'Se comandos locais como npm, pnpm, yarn ou node não existirem, isso não é falha do código. Valide pelo ambiente real da VM/Ops Infra quando estiver configurado.',
      'Quando não houver runtime local, faça validação por leitura técnica, checagem de sintaxe dos arquivos alterados, análise de imports, fechamento de chaves/parênteses/strings e consistência dos artefatos.',
      'Antes de concluir qualquer task, verifique se não há erro de sintaxe evidente nos arquivos modificados. Se a validação executável não for possível, registre claramente a limitação e a validação alternativa feita.'
    ].filter(Boolean).join('\n');
  }

  const promptCopyTemplates = {
    base: {
      icon: 'clipboard-copy',
      label: 'Base do agente',
      description: 'Contexto padrão para conectar o GPT Action ou IA nativa ao projeto ativo.',
      build: () => [
        buildPromptContextHeader(),
        '',
        buildCommonExecutionRules()
      ].join('\n')
    },
    newProject: {
      icon: 'sparkles',
      label: 'Projeto novo',
      description: 'Use quando o projeto será iniciado do zero dentro do Act IA.',
      build: () => [
        buildPromptContextHeader(),
        '',
        '--- OBJETIVO ---',
        'Iniciar um projeto novo do zero usando o fluxo Harness do Act IA.',
        '',
        'Conduza a descoberta inicial, documente o escopo e gere os artefatos na sequência:',
        '1. TAP / Termo de Abertura do Projeto',
        '2. REQs / Requirements macro',
        '3. RFs / Requisitos Funcionais derivados dos REQs',
        '4. Arquitetura global — ARC-0000',
        '5. Arquitetura modular — ARC por módulo ou funcionalidade',
        '6. Task List',
        '7. Task Details',
        '8. Estimativa realista de esforço com IA e sem IA',
        '',
        'Não implemente código antes de criar a Estimativa e receber a aprovação única do pacote Harness.',
        '',
        buildCommonExecutionRules()
      ].join('\n')
    },
    existingProject: {
      icon: 'folder-open',
      label: 'Projeto existente',
      description: 'Use quando já existe código, estrutura, documentação ou histórico no projeto.',
      build: () => [
        buildPromptContextHeader(),
        '',
        '--- OBJETIVO ---',
        'Trabalhar em um projeto existente sem perder contexto, arquitetura, documentação ou decisões já tomadas.',
        '',
        'Antes de propor mudanças:',
        '- leia a estrutura do projeto;',
        '- identifique stack, arquitetura, scripts, documentos e artefatos Harness existentes;',
        '- revise .documents/architecture/architecture.md e os ARC em .documents/architecture/modules/;',
        '- atualize as arquiteturas afetadas antes de planejar e reconcilie com o código e testes após a execução; preserve Design/DRI históricos;',
        '- preserve padrões, nomes, módulos, tokens visuais e contratos existentes.',
        '',
        'Quando a solicitação for nova funcionalidade, ajuste relevante ou mudança sistêmica, atualize os documentos Harness antes da execução.',
        '',
        buildCommonExecutionRules()
      ].join('\n')
    },
    qa: {
      icon: 'bug',
      label: 'Execução de QA',
      description: 'Use quando houver IDs de QA, anotações ou evidências capturadas pela extensão.',
      build: () => [
        buildPromptContextHeader(),
        '',
        '--- OBJETIVO ---',
        'Executar QAs levantados pelo usuário ou capturados pela extensão do navegador.',
        '',
        'Siga este protocolo:',
        '1. Leia obrigatoriamente .documents/qa/annotations.json, que é a fonte oficial de QAs levantados.',
        '2. Se o usuário informar IDs específicos, filtre o arquivo por esses IDs. Se não informar IDs, liste os QAs abertos e peça confirmação do escopo.',
        '3. Analise cada QA selecionado, um por vez.',
        '4. Não agrupe QAs diferentes em uma task genérica.',
        '5. Para cada QA, crie uma task em .documents/task/task.md no padrão TASK-QA-<ID-DO-QA>-001: Título curto.',
        '6. Para cada QA, crie ou atualize a seção correspondente em .documents/task/task.details.md.',
        '7. O detalhe deve conter QA de origem, URL/tela, seletor/elemento alvo, evidência, problema observado, comportamento esperado, escopo, fora do escopo, arquivos prováveis, plano, critérios de aceite, validação prevista e riscos.',
        '8. Depois de montar todas as tasks de QA e detalhes, gere ou atualize obrigatoriamente .documents/estimativa.json e .documents/estimativa.md considerando somente tasks QA abertas.',
        '9. Preserve o histórico existente da estimativa. Não sobrescreva .documents/estimativa.json nem .documents/estimativa.md apagando pacotes anteriores.',
        '10. Depois de montar tasks, detalhes e estimativa, solicite aprovação única do pacote QA.',
        '11. Após aprovação, execute as tasks uma por vez, na ordem registrada.',
        '12. Marque cada QA como concluído somente depois de executar e verificar tecnicamente.',
        '',
        buildCommonExecutionRules()
      ].join('\n')
    }
  };

  function buildPromptCopyText(useDefault = false) {
    if (!useDefault) {
      const saved = getSavedPromptContent();
      if (saved) return saved;
    }
    return sanitizePromptContent(getPromptTemplate().build());
  }

  function copyText(text) {
    if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text);

    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', 'true');
    textarea.className = 'is-hidden';
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand('copy');
    textarea.remove();
    return Promise.resolve();
  }

  function updatePromptPreview(options = {}) {
    const preview = document.getElementById('prompt-copy-preview');
    if (preview && !options.keepEditorValue) {
      preview.value = buildPromptCopyText(Boolean(options.useDefault));
      promptCopyDirty = false;
    }
    const counter = document.getElementById('prompt-copy-counter');
    if (counter) {
      const text = preview?.value || buildPromptCopyText();
      counter.textContent = `${text.length.toLocaleString('pt-BR')} caracteres`;
    }
    const selectedLabel = document.getElementById('prompt-copy-selected-label');
    if (selectedLabel) {
      selectedLabel.textContent = getPromptTemplate().label;
    }
    const saveButton = document.getElementById('btn-save-prompt-copy');
    if (saveButton) saveButton.disabled = !promptCopyDirty;
    const resetButton = document.getElementById('btn-reset-prompt-copy');
    if (resetButton) resetButton.disabled = !getSavedPromptContent();
    const source = document.getElementById('prompt-copy-source');
    if (source) {
      source.textContent = getSavedPromptContent() ? 'Editado pelo usuário' : 'Padrão do sistema';
    }
    document.querySelectorAll('[data-prompt-copy-template]').forEach((button) => {
      const isActive = button.dataset.promptCopyTemplate === selectedPromptCopyTemplate;
      button.classList.toggle('is-active', isActive);
      button.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    });
  }

  function refreshPromptCopyFromProject(force = false) {
    return loadPromptCopyConfig(force)
      .then(() => updatePromptPreview())
      .catch(() => updatePromptPreview());
  }

  function setCopyStatus(message) {
    const status = document.getElementById('prompt-copy-status');
    if (!status) return;
    status.textContent = message;
    window.setTimeout(() => {
      if (status.textContent === message) status.textContent = '';
    }, 2400);
  }

  const settingsSections = [
    {id:'prompt-copy', icon:'clipboard-copy', title:'Prompts', description:'Crie, revise e copie os prompts operacionais do projeto.', group:'Projeto'},
    {id:'parametrization', icon:'file-edit', title:'Parametrização', description:'Configure os parâmetros e as instruções do workspace.', group:'Projeto'},
    {id:'skills', icon:'book-open', title:'Skills', description:'Crie instruções reutilizáveis para a IA do projeto.', group:'Inteligência artificial'},
    {id:'knowledge', icon:'book-open', title:'Knowledge Engine', description:'Cadastre fontes, indexe e consulte o conhecimento do projeto.', group:'Inteligência artificial'},
    {id:'observability', icon:'activity', title:'Observability & Tracing', description:'Diagnostique execuções, latência, ferramentas e recuperação de conhecimento.', group:'Inteligência artificial'},
    {id:'finops', icon:'database', title:'FinOps & Cost Management', description:'Acompanhe custos estimados, tarifas e orçamento local de IA.', group:'Inteligência artificial'},
    {id:'evals', icon:'shield-check', title:'Evaluation Studio', description:'Valide resultados, compare versões e identifique regressões de qualidade.', group:'Inteligência artificial'},
    {id:'prompt-registry', icon:'history', title:'Prompt Registry', description:'Gerencie versões e orientações de IA do projeto ativo.', group:'Inteligência artificial'},
    {id:'agent-config', icon:'bot', title:'API Agents', description:'Conecte o Codex, configure a OpenAI API e as permissões do agente.', group:'Inteligência artificial'},
    {id:'gpt-action', icon:'rocket', title:'GPT Action', description:'Configure a comunicação entre o ChatGPT e o Okestre.', group:'Inteligência artificial'},
    {id:'mcp-connections', icon:'plug', title:'Conexões MCP', description:'Gerencie os servidores MCP e suas autorizações.', group:'Conexões'},
    {id:'mcp-audit', icon:'history', title:'Histórico MCP', description:'Consulte as atividades e os registros de operações MCP.', group:'Conexões'},
    {id:'integrations', icon:'database', title:'Integrações', description:'Gerencie as integrações externas e os serviços conectados.', group:'Conexões'},
    {id:'prod-validator', icon:'shield-check', title:'Prod-Ready Validator', description:'Prepare a auditoria de prontidão para produção.', group:'Qualidade e segurança'},
    {id:'security-rules', icon:'lock-keyhole', title:'Security Rules', description:'Revise as diretrizes e os prompts de segurança do projeto.', group:'Qualidade e segurança'},
    {id:'project-delete', icon:'trash-2', title:'Excluir projeto', description:'Remova permanentemente o projeto ativo e seus arquivos.', group:'Zona de risco'}
  ];
  if (window.OKESTRE_INTEGRATED_ENGINE) settingsSections.splice(settingsSections.findIndex(s=>s.id==='mcp-connections'),0,{id:'desktop-connections',icon:'monitor',title:'Conexões e permissões',description:'Gerencie a conexão persistente do computador e as permissões dos projetos.',group:'Conexões'});
  let activeSettingsSection = null;
  function setActiveTab(tabName, focus = true) {
    if (tabName === 'project-delete') { openProjectDeletion(); return; }
    refreshProjectDeletion();
    const layout = document.querySelector('#tab-settings .settings-dashboard-layout');
    const home = layout?.querySelector('.settings-hub-home');
    const detail = layout?.querySelector('.settings-hub-detail');
    if (!home || !detail) return;
    const section = settingsSections.find(item => item.id === tabName && detail.querySelector('[data-settings-tab-panel="'+item.id+'"]'));
    const previous = activeSettingsSection;
    tabName = section?.id ?? null;
    activeSettingsSection = tabName;
    home.hidden = Boolean(section);
    detail.hidden = !section;
    layout.dataset.settingsView = section ? 'detail' : 'home';
    detail.querySelector('.settings-hub-detail-title').textContent = section?.title || '';
    const description = detail.querySelector('.settings-hub-detail-description');
    description.textContent = section?.description || '';
    description.hidden = tabName === 'prompt-copy';
    detail.querySelector('.settings-hub-current').textContent = section?.title || '';
    document.querySelectorAll('[data-settings-tab-target]').forEach(button => {
      button.classList.toggle('is-active', button.dataset.settingsTabTarget === tabName);
    });
    detail.querySelectorAll('[data-settings-tab-panel]').forEach(panel => {
      const active = panel.dataset.settingsTabPanel === tabName;
      panel.classList.toggle('is-active', active);
      panel.hidden = !active;
    });
    if (focus && document.getElementById('tab-settings').classList.contains('active')) {
      const target = section ? detail.querySelector('.settings-hub-detail-title') : home.querySelector('[data-settings-tab-target="'+previous+'"]') || home.querySelector('h1');
      target?.focus({preventScroll:true});
      layout.scrollIntoView({block:'start',behavior:'instant'});
    }
    window.dispatchEvent(new CustomEvent('okestre:settings-page', {detail:{section:tabName}}));

    
    if (tabName === 'skills') window.okestreSkills?.load();
    if (tabName === 'prompt-registry') window.okestrePromptRegistry?.load();
    if (tabName === 'knowledge') window.okestreKnowledge?.load();
    if (tabName === 'observability') window.okestreObservability?.load();
    if (tabName === 'finops') window.okestreFinOps?.load();
    if (tabName === 'evals') window.okestreEvals?.load();
    if (tabName === 'prompt-copy') refreshPromptCopyFromProject();

    if (tabName === 'desktop-connections') window.okestreDesktopConnections?.load();
    if (tabName === 'mcp-connections') window.mcpConnectionsPanel?.load();
    if (tabName === 'mcp-audit') window.mcpAuditPanel?.load();
    if (tabName === 'integrations') window.integrationsPanel?.load();
    if (tabName === 'parametrization') {
       if (!paramEditor) setTimeout(initParamEditor, 50);
       else setTimeout(() => paramEditor.refresh(), 50);
    }

    if (tabName === 'prod-validator' && typeof window.loadProdReadinessValidator === 'function') {
      window.loadProdReadinessValidator();
    }
    if (tabName === 'security-rules' && typeof window.loadSecurityRulesPrompt === 'function') {
      window.loadSecurityRulesPrompt();
    }
  }

  function createSettingsHome(sections) {
    const home = document.createElement('section');
    home.className = 'settings-hub-home';
    home.innerHTML = '<header class="settings-hub-header"><h1 tabindex="-1">Configurações</h1><p>Gerencie as preferências, conexões e recursos do Okestre em um só lugar.</p></header>';
    for (const group of new Set(sections.map(s => s.group))) {
      const block = document.createElement('section');
      block.className = 'settings-hub-group';
      const title = document.createElement('h2');
      title.textContent = group;
      const grid = document.createElement('div');
      grid.className = 'settings-hub-grid';
      for (const section of sections.filter(s => s.group === group)) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'settings-hub-card';
        button.dataset.settingsTabTarget = section.id;
        button.setAttribute('aria-label', section.title);
        if (section.id === 'project-delete') button.setAttribute('aria-haspopup', 'dialog');
        button.innerHTML = `<span class="settings-hub-icon"><i data-lucide="${section.icon}" aria-hidden="true"></i></span><span class="settings-hub-copy"><strong>${section.title}</strong><span>${section.description}</span></span><i class="settings-hub-chevron" data-lucide="chevron-right" aria-hidden="true"></i>`;
        button.addEventListener('click', () => setActiveTab(section.id));
        grid.append(button);
      }
      block.append(title, grid);
      home.append(block);
    }
    return home;
  }

  function createPanel(tabName, active) {
    const panel = document.createElement('div');
    panel.className = `settings-tab-panel${active ? ' is-active' : ''}`;
    panel.dataset.settingsTabPanel = tabName;
    return panel;
  }

  function createPromptCopyPanel() {
    const panel = createPanel('prompt-copy', true);
    const templateButtons = Object.entries(promptCopyTemplates).map(([key, template]) => `
      <button type="button" class="prompt-copy-template${key === selectedPromptCopyTemplate ? ' is-active' : ''}" data-prompt-copy-template="${key}" aria-pressed="${key === selectedPromptCopyTemplate ? 'true' : 'false'}">
        <i data-lucide="${template.icon}" aria-hidden="true"></i><span>${template.label}</span>
      </button>`).join('');
    panel.innerHTML = `
      <div class="settings-prompt-workspace">
        <div class="prompt-copy-template-grid" role="group" aria-label="Modelos de prompt">${templateButtons}</div>
        <section class="prompt-copy-preview-panel">
          <textarea id="prompt-copy-preview" class="prompt-copy-preview" aria-label="Editar prompt" spellcheck="false"></textarea>
          <div class="settings-prompt-footer">
            <small id="prompt-copy-source">Padrão do sistema</small>
            <small id="prompt-copy-counter">0 caracteres</small>
          </div>
        </section>
        <div class="prompt-copy-actions">
          <div class="prompt-copy-main-actions">
            <button class="btn btn-primary" id="btn-copy-prompt-copy" type="button"><i data-lucide="copy"></i> Copiar prompt</button>
            <button class="btn btn-secondary" id="btn-save-prompt-copy" type="button" disabled><i data-lucide="save"></i> Salvar</button>
            <button class="btn btn-secondary" id="btn-reset-prompt-copy" type="button" disabled><i data-lucide="rotate-ccw"></i> Restaurar padrão</button>
          </div>
          <div class="settings-prompt-secondary">
            <button class="btn btn-secondary" id="btn-copy-project-context" type="button"><i data-lucide="file-text"></i> Copiar contexto</button>
            <button class="btn btn-secondary" id="btn-refresh-prompt-copy" type="button" aria-label="Atualizar prompt" title="Atualizar prompt"><i data-lucide="refresh-cw"></i></button>
          </div>
          <span class="prompt-copy-status" id="prompt-copy-status" role="status"></span>
        </div>
      </div>`;
    return panel;
  }

  let deletionTarget = null;
  let deletionBusy = false;
  let deletionUncertain = false;

  function currentDeletionProject() {
    const app = window.gitideAppState || {};
    const project = app.activeProjectId && (app.activeProject || app.projects?.find(p => String(p.id) === String(app.activeProjectId)));
    return project && String(project.id) === String(app.activeProjectId) && project.name ? project : null;
  }

  function deletionTargetMatches() {
    const project = currentDeletionProject();
    return Boolean(project && deletionTarget && String(project.id) === deletionTarget.id &&
      project.name === deletionTarget.name && (project.path || '') === deletionTarget.path);
  }

  function refreshProjectDeletion() {
    const dialog = document.getElementById('settings-delete-dialog');
    const card = document.querySelector('[data-settings-tab-target="project-delete"]');
    if (card) card.disabled = deletionBusy || !currentDeletionProject();
    if (!dialog?.open || deletionBusy) return;
    const matches = deletionTargetMatches();
    const error = dialog.querySelector('#settings-delete-error');
    if (!matches && !deletionUncertain) {
      error.textContent = 'O projeto ativo mudou. Feche o modal e confirme novamente.';
      error.hidden = false;
    }
    dialog.querySelector('#btn-delete-project').disabled = deletionUncertain || !matches ||
      dialog.querySelector('#settings-delete-confirm-name').value !== deletionTarget.name ||
      !dialog.querySelector('#settings-delete-confirm-check').checked;
  }

  function openProjectDeletion() {
    const dialog = document.getElementById('settings-delete-dialog');
    const project = currentDeletionProject();
    if (!dialog || dialog.open || deletionBusy || !project) return;
    deletionTarget = {id:String(project.id), name:project.name, path:project.path || ''};
    deletionUncertain = false;
    dialog.querySelector('form').reset();
    dialog.querySelector('#settings-delete-name').textContent = deletionTarget.name;
    dialog.querySelector('#settings-delete-path').textContent = deletionTarget.path || 'Caminho não informado';
    dialog.querySelector('#settings-delete-expected').textContent = deletionTarget.name;
    dialog.querySelector('#settings-delete-error').hidden = true;
    dialog.showModal();
    refreshProjectDeletion();
    dialog.querySelector('#settings-delete-confirm-name').focus();
  }

  function createProjectDeletionDialog() {
    const dialog = document.createElement('dialog');
    dialog.id = 'settings-delete-dialog';
    dialog.className = 'settings-delete-dialog ok-native-controls';
    dialog.setAttribute('aria-labelledby', 'settings-delete-title');
    dialog.setAttribute('aria-describedby', 'settings-delete-warning');
    dialog.innerHTML = `
      <form novalidate>
        <header class="settings-delete-header">
          <span class="settings-delete-icon"><i data-lucide="trash-2" aria-hidden="true"></i></span>
          <h2 id="settings-delete-title">Excluir projeto</h2>
          <button type="button" class="btn-icon-sm settings-delete-close" aria-label="Fechar"><i data-lucide="x" aria-hidden="true"></i></button>
        </header>
        <div class="settings-delete-project"><strong id="settings-delete-name"></strong><span id="settings-delete-path"></span></div>
        <p id="settings-delete-warning" class="settings-delete-warning">O cadastro, os logs e todos os arquivos da pasta serão removidos permanentemente. Esta ação não pode ser desfeita.</p>
        <label class="ok-field settings-delete-field" for="settings-delete-confirm-name"><span>Digite <strong id="settings-delete-expected"></strong> para confirmar.</span>
          <input id="settings-delete-confirm-name" class="text-input" type="text" autocomplete="off" spellcheck="false" required>
        </label>
        <label class="ok-checkbox-field"><input id="settings-delete-confirm-check" type="checkbox" required><span>Entendo que a exclusão é permanente e desejo continuar.</span></label>
        <p id="settings-delete-error" role="alert" hidden></p>
        <footer class="ok-toolbar settings-delete-actions">
          <button class="btn btn-secondary" type="button" data-delete-cancel>Cancelar</button>
          <button class="btn btn-danger" id="btn-delete-project" type="submit" disabled><i data-lucide="trash-2" aria-hidden="true"></i> Excluir projeto</button>
        </footer>
      </form>
      <div class="settings-delete-loading" role="status" aria-live="polite" tabindex="-1" hidden>
        <span class="settings-delete-spinner" aria-hidden="true"></span>
        <strong>Excluindo projeto…</strong>
        <p>Aguarde a conclusão. Não feche nem atualize a página.</p>
      </div>`;
    const form = dialog.querySelector('form');
    const loading = dialog.querySelector('.settings-delete-loading');
    const error = dialog.querySelector('#settings-delete-error');
    function setBusy(value) {
      deletionBusy = value;
      form.hidden = value;
      loading.hidden = !value;
      dialog.setAttribute('aria-busy', String(value));
      if (value) loading.focus();
      refreshProjectDeletion();
    }
    function preventLeave(event) {
      if (deletionBusy) { event.preventDefault(); event.returnValue = ''; }
    }
    dialog.addEventListener('cancel', event => { if (deletionBusy) event.preventDefault(); });
    dialog.addEventListener('close', () => {
      deletionTarget = null;
      document.querySelector('[data-settings-tab-target="project-delete"]')?.focus();
    });
    dialog.querySelector('.settings-delete-close').addEventListener('click', () => { if (!deletionBusy) dialog.close(); });
    dialog.querySelector('[data-delete-cancel]').addEventListener('click', () => { if (!deletionBusy) dialog.close(); });
    form.addEventListener('input', refreshProjectDeletion);
    form.addEventListener('change', refreshProjectDeletion);
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (deletionBusy || deletionUncertain || !deletionTargetMatches() ||
        form.querySelector('#settings-delete-confirm-name').value !== deletionTarget.name ||
        !form.querySelector('#settings-delete-confirm-check').checked) return;
      const target = {...deletionTarget};
      error.hidden = true;
      setBusy(true);
      window.addEventListener('beforeunload', preventLeave);
      let deleted = false;
      let completed = false;
      try {
        const response = await fetch('/api/projects/' + encodeURIComponent(target.id), {method:'DELETE'});
        const data = await response.json();
        if (!response.ok || data.status !== 'success') {
          throw new Error(typeof data.detail === 'string' ? data.detail : 'Não foi possível concluir a exclusão.');
        }
        deleted = true;
        const app = window.gitideAppState;
        if (String(app.activeProjectId) === target.id) {
          app.activeProjectId = null;
          app.activeProject = null;
          selectProject(null);
        }
        await loadProjects();
        window.okestreSettings?.openHome();
        switchTab('tab-settings');
        gitideNotify({title:'Projeto excluído', message:'O projeto foi removido.', variant:'success'});
        completed = true;
      } catch (err) {
        deletionUncertain = true;
        error.textContent = deleted
          ? 'Projeto excluído. Não foi possível atualizar a lista. Recarregue a página.'
          : 'Não foi possível confirmar a exclusão. Verifique a lista de projetos antes de tentar novamente. ' + (err.message || '');
        error.hidden = false;
      } finally {
        window.removeEventListener('beforeunload', preventLeave);
        if (completed) dialog.close();
        setBusy(false);
        if (!completed) dialog.querySelector('[data-delete-cancel]').focus();
      }
    });
    document.body.append(dialog);
    return dialog;
  }

  function wirePromptActions() {
    document.getElementById('btn-refresh-prompt-copy')?.addEventListener('click', () => {
      loadPromptCopyConfig(true).then(() => {
        updatePromptPreview();
        setCopyStatus('Prompt atualizado.');
      });
    });

    document.getElementById('prompt-copy-preview')?.addEventListener('input', () => {
      promptCopyDirty = true;
      updatePromptPreview({ keepEditorValue: true });
    });

    document.querySelectorAll('[data-prompt-copy-template]').forEach((button) => {
      button.addEventListener('click', () => {
        selectedPromptCopyTemplate = button.dataset.promptCopyTemplate || 'base';
        updatePromptPreview();
      });
    });

    document.getElementById('btn-copy-prompt-copy')?.addEventListener('click', () => {
      const preview = document.getElementById('prompt-copy-preview');
      copyText(preview?.value || buildPromptCopyText())
        .then(() => setCopyStatus('Prompt copiado.'))
        .catch(() => setCopyStatus('Não foi possível copiar.'));
    });

    document.getElementById('btn-save-prompt-copy')?.addEventListener('click', async () => {
      const preview = document.getElementById('prompt-copy-preview');
      const content = sanitizePromptContent(preview?.value || '');
      if (!content) {
        setCopyStatus('Prompt vazio não foi salvo.');
        return;
      }

      promptCopyConfig.templates = promptCopyConfig.templates || {};
      promptCopyConfig.templates[selectedPromptCopyTemplate] = {
        content,
        updated_at: new Date().toISOString()
      };

      try {
        await savePromptCopyConfig();
        if (preview) preview.value = content;
        promptCopyDirty = false;
        updatePromptPreview({ keepEditorValue: true });
        setCopyStatus('Prompt salvo no projeto.');
      } catch (error) {
        setCopyStatus(error.message || 'Não foi possível salvar.');
      }
    });

    document.getElementById('btn-reset-prompt-copy')?.addEventListener('click', async () => {
      promptCopyConfig.templates = promptCopyConfig.templates || {};
      delete promptCopyConfig.templates[selectedPromptCopyTemplate];

      try {
        await savePromptCopyConfig();
        updatePromptPreview({ useDefault: true });
        setCopyStatus('Modelo restaurado para o padrão.');
      } catch (error) {
        setCopyStatus(error.message || 'Não foi possível restaurar.');
      }
    });

    document.getElementById('btn-copy-project-context')?.addEventListener('click', () => {
      const { projectName, projectId } = activeProjectContext();
      copyText(`Projeto ativo: ${projectName}\nID do projeto: ${projectId || 'não selecionado'}`)
        .then(() => setCopyStatus('Contexto copiado.'))
        .catch(() => setCopyStatus('Não foi possível copiar.'));
    });

    document.getElementById('btn-copy-gpt-custom-instructions')?.addEventListener('click', () => {
      const text = document.getElementById('gpt-custom-instructions-text')?.textContent || '';
      copyText(text)
        .then(() => alert('Instruções do Custom GPT copiadas com sucesso!'))
        .catch(() => alert('Não foi possível copiar as instruções.'));
    });
  }

  
  let paramEditor = null;
  let currentParamFile = null;
  let currentParamType = null;

  function createParametrizationPanel() {
    const panel = createPanel('parametrization', false);
    panel.innerHTML = `
      <div class="settings-card card parametrization-card" style="height: 100%;">
        <div class="card-header" style="border-bottom: 1px solid var(--border-color); padding-bottom: 12px; margin-bottom: 16px;">
          <h4 style="margin: 0; font-size: 16px; display: flex; align-items: center; gap: 8px;"><i data-lucide="file-edit"></i> Parametrização Base</h4>
        </div>
        <div class="card-body parametrization-grid" style="display: flex; gap: 16px; height: calc(100vh - 180px); min-height: 500px; padding: 0;">
          <div class="parametrization-sidebar" style="width: 250px; border-right: 1px solid var(--border-color); padding-right: 16px; overflow-y: auto;">
             <div style="font-weight: bold; margin-bottom: 8px; color: var(--text-light);">Templates</div>
             <ul id="parametrization-templates-list" style="list-style: none; padding: 0; margin: 0; margin-bottom: 16px; font-size: 13px; display: flex; flex-direction: column; gap: 4px;"></ul>
             <div style="font-weight: bold; margin-bottom: 8px; color: var(--text-light);">Contratos</div>
             <ul id="parametrization-contracts-list" style="list-style: none; padding: 0; margin: 0; font-size: 13px; display: flex; flex-direction: column; gap: 4px;"></ul>
          </div>
          <div class="parametrization-editor-container" style="flex: 1; display: flex; flex-direction: column; gap: 12px; position: relative; width: calc(100% - 250px);">
             <div style="display: flex; justify-content: space-between; align-items: center;">
                <span id="parametrization-current-file" style="font-weight: 500; font-family: var(--font-mono); color: var(--color-primary);">Selecione um arquivo...</span>
                <button class="btn btn-primary btn-sm" id="btn-save-parametrization" disabled><i data-lucide="save"></i> Salvar</button>
             </div>
             <div style="flex: 1; border: 1px solid var(--border-color); border-radius: 4px; position: relative; display: flex; flex-direction: column;" id="parametrization-cm-wrapper">
                <textarea id="parametrization-editor"></textarea>
             </div>
          </div>
        </div>
      </div>
    `;
    return panel;
  }

  function renderParamList(elementId, items, type) {
    const list = document.getElementById(elementId);
    if (!list) return;
    list.innerHTML = items.map(item => `
      <li>
        <a href="#" data-param-file="${item}" data-param-type="${type}" class="param-file-link" style="color: var(--text-muted); text-decoration: none; padding: 4px 8px; display: block; border-radius: 4px;">
          <i data-lucide="file-text" style="width: 14px; height: 14px; margin-right: 6px; vertical-align: text-bottom;"></i>${item}
        </a>
      </li>
    `).join('');
  }

  function initParamEditor() {
    if (paramEditor) return;
    const textarea = document.getElementById('parametrization-editor');
    if (!textarea) return;
    
    paramEditor = CodeMirror.fromTextArea(textarea, {
      mode: 'markdown',
      theme: 'darcula',
      lineNumbers: true,
      lineWrapping: true,
      viewportMargin: Infinity
    });
    paramEditor.setSize('100%', '100%');
    
    paramEditor.on('change', () => {
       document.getElementById('btn-save-parametrization').disabled = false;
    });
  }

  function loadParamFile(file, type) {
    currentParamFile = file;
    currentParamType = type;
    document.getElementById('parametrization-current-file').textContent = file;
    document.getElementById('btn-save-parametrization').disabled = true;
    
    document.querySelectorAll('.param-file-link').forEach(link => {
       if (link.dataset.paramFile === file && link.dataset.paramType === type) {
           link.style.background = 'var(--bg-lighter)';
           link.style.color = 'var(--text-light)';
       } else {
           link.style.background = 'transparent';
           link.style.color = 'var(--text-muted)';
       }
    });

    fetch(`/api/system/parameters/content?type=${type}&filename=${file}`)
      .then(res => res.json())
      .then(data => {
        if (data.status === 'success') {
          if (!paramEditor) initParamEditor();
          paramEditor.setValue(data.content);
          document.getElementById('btn-save-parametrization').disabled = true;
        }
      });
  }

  function wireParametrization() {
    fetch('/api/system/parameters')
      .then(res => res.json())
      .then(data => {
         if (data.status === 'success') {
            renderParamList('parametrization-templates-list', data.templates, 'template');
            renderParamList('parametrization-contracts-list', data.contracts, 'contract');
            if (typeof window.refreshLucideIcons === 'function') window.refreshLucideIcons();
            
            document.querySelectorAll('.param-file-link').forEach(link => {
               link.addEventListener('click', (e) => {
                  e.preventDefault();
                  loadParamFile(link.dataset.paramFile, link.dataset.paramType);
               });
            });
         }
      });
      
    document.getElementById('btn-save-parametrization')?.addEventListener('click', () => {
       if (!currentParamFile || !currentParamType || !paramEditor) return;
       const btn = document.getElementById('btn-save-parametrization');
       const originalText = btn.innerHTML;
       btn.innerHTML = 'Salvando...';
       btn.disabled = true;
       
       fetch(`/api/system/parameters/content?type=${currentParamType}&filename=${currentParamFile}`, {
           method: 'POST',
           headers: { 'Content-Type': 'application/json' },
           body: JSON.stringify({ content: paramEditor.getValue() })
       }).then(() => {
           btn.innerHTML = 'Salvo!';
           setTimeout(() => { btn.innerHTML = originalText; btn.disabled = true; }, 2000);
       }).catch(() => {
           btn.innerHTML = 'Erro!';
           setTimeout(() => { btn.innerHTML = originalText; btn.disabled = false; }, 2000);
       });
    });
  }

  function mountSkillsPanel(panel) {
    panel.innerHTML = '<section class="ok-skills"><div class="ok-skills-head"><p>Instruções reutilizáveis para a IA. Crie ou selecione uma skill para configurar o modo de execução em Workflows e Harness, logo acima das instruções.</p><button type="button" class="btn btn-secondary" data-skill-new>Nova skill</button></div><div class="ok-skills-scopes" role="group" aria-label="Escopo das skills"><button type="button" class="btn btn-secondary" data-skill-scope="project" aria-pressed="true">Do projeto</button><button type="button" class="btn btn-secondary" data-skill-scope="global" aria-pressed="false">Globais</button></div><p data-skill-scope-note></p><p data-skill-status role="status"></p><div class="ok-skills-grid"><div><input class="text-input" data-skill-search placeholder="Pesquisar skills" aria-label="Pesquisar skills"><div class="ok-skills-filters"><select class="text-input" data-skill-category-filter aria-label="Filtrar categoria"></select><select class="text-input" data-skill-enabled-filter aria-label="Filtrar status"><option value="">Todos os status</option><option value="enabled">Ativas</option><option value="disabled">Desativadas</option></select></div><div data-skill-list></div></div><form data-skill-form hidden><label>Nome (comando)<input class="text-input" name="name" required maxlength="40" pattern="[a-z0-9]+(-[a-z0-9]+)*" placeholder="revisar-componente"></label><label>Categoria<input class="text-input" name="category" maxlength="80" list="okestre-skill-categories" placeholder="Geral"><datalist id="okestre-skill-categories"></datalist></label><label>Descrição<input class="text-input" name="description" maxlength="200"></label><section class="ok-skill-editor" data-skill-editor><div class="ok-skill-editor-head"><strong>Instruções</strong><div class="ok-skill-editor-modes" role="group" aria-label="Modo de edição"><button type="button" data-skill-editor-mode="visual" aria-pressed="true">Visual</button><button type="button" data-skill-editor-mode="markdown" aria-pressed="false">Markdown</button><button type="button" data-skill-editor-mode="preview" aria-pressed="false">Visualizar</button></div></div><div data-skill-toolbar role="toolbar" aria-label="Formatação das instruções"></div><div data-skill-rich></div><textarea class="text-input" name="content" aria-label="Instruções Markdown" maxlength="16000" rows="16" hidden></textarea><div class="ok-skill-editor-footer"><span data-skill-editor-note role="status"></span><small data-skill-count></small></div></section><section class="ok-skill-parameters" data-skill-parameters><div class="ok-param-head"><strong>Parâmetros e variáveis</strong><div class="ok-param-actions"><button type="button" class="btn btn-secondary" data-param-scan>Detectar variáveis</button><button type="button" class="btn btn-secondary" data-param-add>Adicionar parâmetro</button></div></div><p>Use {{nome}} nas instruções. Skills permanentes e automáticas precisam de valores padrão para parâmetros obrigatórios.</p><div data-param-list></div><details><summary>Prévia com valores padrão</summary><pre data-param-preview></pre></details></section><label class="ok-skill-check"><input type="checkbox" name="enabled" checked> Skill habilitada</label><section class="ok-skill-references"><div class="ok-param-head"><strong>Documentos e referências</strong><button type="button" class="btn btn-secondary" data-reference-add>Adicionar referência</button></div><p>Vincule documentos da biblioteca .documents ou adicione texto reutilizável. Os arquivos vinculados são lidos na versão salva mais recente, no projeto ativo. Em skills globais, o mesmo caminho é resolvido em cada projeto. Referências obrigatórias indisponíveis impedem a execução; opcionais são omitidas com aviso. Limites: 8 referências, 12.000 caracteres por fonte e 32.000 por execução.</p><div data-reference-list></div></section><section class="ok-skill-activation"><strong>Ativação</strong><p>O comando /nome funciona para toda skill habilitada.</p><label class="ok-skill-check"><input type="checkbox" name="alwaysApply"> Aplicar sempre</label><label class="ok-skill-check"><input type="checkbox" name="automatic"> Ativação automática e contextual</label><div data-activation-rules hidden><label>Correspondência<select class="text-input" name="activationMatch"><option value="any">Qualquer gatilho (OU)</option><option value="all">Todos os gatilhos (E)</option></select></label><label>Palavras-chave ou frases<textarea class="text-input" name="activationTerms" rows="4" placeholder="design system&#10;criar componente"></textarea></label><label>Excluir quando contiver<textarea class="text-input" name="activationExclusions" rows="3" placeholder="apenas documentação"></textarea></label><label>Prioridade (0–100)<input class="text-input" type="number" name="activationPriority" min="0" max="100" step="1" value="50"></label><p>Uma frase por linha. Correspondência de palavras completas, sem distinguir acentos ou maiúsculas. Até 5 skills automáticas por solicitação, limitadas a 24.000 caracteres de instruções. Comandos explícitos e skills permanentes não entram nesse limite.</p></div><details><summary>Testar ativação</summary><label>Solicitação de teste<textarea class="text-input" data-activation-prompt rows="3" maxlength="32000" placeholder="Crie um componente Checkbox"></textarea></label><button class="btn btn-secondary" type="button" data-activation-test>Testar gatilhos</button><p data-activation-result role="status"></p></details></section><div class="ok-skills-actions"><button class="btn btn-primary" type="submit">Salvar skill</button><button class="btn btn-secondary" type="button" data-skill-cancel>Cancelar</button><button class="btn btn-secondary" type="button" data-skill-delete hidden>Excluir</button></div></form></div></section>';
    const form=panel.querySelector('[data-skill-form]'), fields=form.elements;
    let instructionEditor;
    const drawer=window.okestreRightDrawer.mount(document.querySelector('.ok-workspace-surface'),{onClose:()=>closeEditor()});
    drawer.root.classList.add('ok-skills-dock');
    const $=s=>panel.querySelector(s)||drawer.root.querySelector(s);
    function showDrawer(title,kicker){const ai=document.getElementById('btn-page-assistant');if(ai?.getAttribute('aria-expanded')==='true')ai.click();drawer.show(title,kicker);}
    const nativeView=document.createElement('div');nativeView.className='ok-native-skill-detail';nativeView.hidden=true;drawer.body.append(form,nativeView);
    const nativeScope=document.createElement('button');nativeScope.type='button';nativeScope.className='btn btn-secondary';nativeScope.dataset.skillScope='native';nativeScope.textContent='Nativas';$('.ok-skills-scopes').prepend(nativeScope);
    $('.ok-skills-scopes').classList.add('ok-tabs');
    panel.querySelectorAll('[data-skill-scope]').forEach(button=>button.classList.add('ok-tab'));
    $('.ok-skills-head p').textContent='Explore os contratos oficiais do Okestre ou crie suas próprias instruções reutilizáveis.';
    const library=$('[data-skill-list]'), libraryHeading=document.createElement('div');libraryHeading.className='ok-skills-list-heading';libraryHeading.innerHTML='<h2></h2><small></small>';library.before(libraryHeading);
    let nativeRows=[],nativeLoading=true,nativeError='',nativeSeq=0,nativeRequest=0,nativeSelected=null,view='native';
    async function loadNative(){
      const seq=++nativeSeq;nativeLoading=true;nativeError='';render();
      try{const response=await fetch('/api/agent/skills/native',{headers:promptRequestHeaders()});if(!response.ok)throw Error('Não foi possível carregar as skills nativas.');const data=await response.json();if(seq===nativeSeq)nativeRows=data.skills||[];}
      catch(error){if(seq===nativeSeq)nativeError=error.message;}
      finally{if(seq===nativeSeq){nativeLoading=false;render();}}
    }
    async function openNative(row){
      if(busy||!confirmDiscard())return;
      const seq=++nativeRequest;nativeSelected=row.name;form.hidden=true;instructionEditor?.close();editing=null;
      nativeView.hidden=false;nativeView.replaceChildren();showDrawer(row.title,'Skill nativa · '+(row.category||'Harness'));render();
      const loading=document.createElement('p');loading.textContent='Carregando contrato oficial…';nativeView.append(loading);
      try{
        const response=await fetch('/api/agent/skills/native/'+encodeURIComponent(row.name),{headers:promptRequestHeaders()});if(!response.ok)throw Error('Não foi possível abrir a skill nativa.');
        const data=await response.json();if(seq!==nativeRequest||nativeView.hidden)return;nativeView.replaceChildren();
        const panels=document.createElement('div');panels.className='ok-native-skill-panels';nativeView.append(panels);const items=[];
        function section(key,label){const node=document.createElement('section');node.className='ok-drawer-section';panels.append(node);items.push({key,label,panel:node});return node;}
        function text(parent,tag,value,cls){const el=document.createElement(tag);el.textContent=value;if(cls)el.className=cls;parent.append(el);return el;}
        const overview=section('overview','Visão geral');text(overview,'h3','Sobre a skill');
        text(overview,'p',data.activation==='manual'?'Comando explícito para preparar documentos do pacote Harness.':'Contrato aplicado automaticamente no contexto '+(data.category||'Harness')+'.');
        const meta=document.createElement('dl');meta.className='ok-native-skill-meta';overview.append(meta);
        for(const [label,value] of [['Identificador',data.name],['Origem','Okestre · Nativa'],['Versão','v'+data.version],['Ativação',data.activation==='manual'?'Manual':'Contextual'],['Destino',data.path||'Pacote Harness'],['Template',data.template||'Contrato nativo']]){text(meta,'dt',label);text(meta,'dd',value);}
        text(overview,'p','Somente leitura. O contrato oficial não pode ser editado ou excluído aqui.','ok-skill-muted');
        const instructions=section('instructions','Instruções');text(instructions,'h3','Contrato oficial compartilhado');text(instructions,'pre',data.instructions,'ok-skill-source ok-skill-instructions-source');
        if(data.template_content!==null){const template=section('template','Template');text(template,'h3',data.template);text(template,'p','SHA-256: '+data.sha256,'ok-skill-muted');text(template,'pre',data.template_content,'ok-skill-source');}
        const contract=section('contract',data.workflow?'Workflow':'Contrato');
        if(data.workflow){for(const [i,step] of data.workflow.steps.entries()){text(contract,'h3',(i+1)+'. '+step.title);text(contract,'p',step.instructions);}}
        else if(data.contract){text(contract,'h3','Contrato de execução');text(contract,'pre',JSON.stringify(data.contract,null,2),'ok-skill-source');}
        else{text(contract,'h3','Metadados do contrato');text(contract,'pre',JSON.stringify({name:data.name,scope:data.scope,version:data.version,activation:data.activation,path:data.path,template:data.template,sha256:data.sha256||null},null,2),'ok-skill-source');}
        drawer.tabs(nativeView,items);
      }catch(error){if(seq===nativeRequest&&!nativeView.hidden)loading.textContent=error.message;}
    }
    // Workflows share the skill's scope, revision and unsaved-draft lifecycle.
    const workflowBox=document.createElement('section');
    workflowBox.className='ok-skill-references';
    workflowBox.dataset.skillWorkflow='true';
    workflowBox.innerHTML='<div class="ok-param-head"><strong>Workflows e Harness</strong></div><label>Modo de execução<select class="text-input" data-workflow-mode><option value="none">Skill padrão</option><option value="sequential">Workflow sequencial (somente leitura)</option><option value="harness">Preparação do Harness</option><option value="visual">Fluxo visual do projeto (consulta)</option></select></label><p data-workflow-note></p><div data-workflow-steps></div><button type="button" class="btn btn-secondary" data-workflow-add>Adicionar etapa</button>';
    $('[data-skill-editor]').before(workflowBox);
    const workflowMode=workflowBox.querySelector('[data-workflow-mode]'), workflowSteps=workflowBox.querySelector('[data-workflow-steps]'), workflowAdd=workflowBox.querySelector('[data-workflow-add]'), workflowNote=workflowBox.querySelector('[data-workflow-note]');
    function readWorkflowSteps(){return [...workflowSteps.children].map(row=>({title:row.querySelector('input').value.trim(),instructions:row.querySelector('textarea').value.trim()}));}
    function renderWorkflowSteps(steps){
      workflowSteps.replaceChildren();
      steps.forEach((step,index)=>{
        const row=document.createElement('div');row.className='ok-skill-references';
        row.innerHTML='<div class="ok-param-head"><strong></strong><div class="ok-param-actions"><button type="button" class="btn btn-secondary" data-up>Subir</button><button type="button" class="btn btn-secondary" data-down>Descer</button><button type="button" class="btn btn-secondary" data-remove>Remover</button></div></div><label>Título<input class="text-input" maxlength="100" required></label><label>Instruções da etapa<textarea class="text-input" rows="3" maxlength="2000" required></textarea></label>';
        row.querySelector('strong').textContent='Etapa '+(index+1);
        row.querySelector('input').value=step.title||'';row.querySelector('textarea').value=step.instructions||'';
        const move=delta=>{const values=readWorkflowSteps();[values[index],values[index+delta]]=[values[index+delta],values[index]];renderWorkflowSteps(values);};
        row.querySelector('[data-up]').disabled=index===0;row.querySelector('[data-up]').onclick=()=>move(-1);
        row.querySelector('[data-down]').disabled=index===steps.length-1;row.querySelector('[data-down]').onclick=()=>move(1);
        row.querySelector('[data-remove]').onclick=()=>renderWorkflowSteps(readWorkflowSteps().filter((_,i)=>i!==index));
        workflowSteps.append(row);
      });
      workflowAdd.disabled=steps.length>=6;
    }
    function refreshWorkflow(){
      const mode=workflowMode.value;workflowSteps.hidden=mode!=='sequential';workflowAdd.hidden=mode!=='sequential';
      workflowNote.textContent=mode==='visual'?'Executa o fluxo oficial salvo e ativo em Fluxo do projeto, em modo de consulta. Condições: arquivo existe: .documents/arquivo.md; arquivo ausente: .documents/arquivo.md; pedido contém: texto; pedido não contém: texto. Nós de aprovação pausam com ID de retomada. Testes e deploy não são executados. Invoque pelo comando /nome.':mode==='harness'?'Discovery, TAP, REQs e RFs → Arquitetura global e modular → Tasks e estimativa. Somente documentos oficiais podem ser alterados. A execução técnica requer aprovação separada.':mode==='sequential'?'Até 6 etapas em ordem. A saída de cada etapa alimenta a próxima. Somente ferramentas de consulta; invoque pelo comando /nome.':'A Skill mantém o comportamento atual.';
      for(const input of workflowSteps.querySelectorAll('input,textarea'))input.required=mode==='sequential';
    }
    function resetWorkflow(value={}){workflowMode.value=value.mode||'none';renderWorkflowSteps(value.steps||[]);refreshWorkflow();}
    function workflowValue(){return {mode:workflowMode.value,steps:workflowMode.value==='sequential'?readWorkflowSteps():[]};}
    workflowMode.onchange=()=>{if(workflowMode.value!=='none'){fields.alwaysApply.checked=false;fields.automatic.checked=false;refreshActivation();}refreshWorkflow();};
    workflowAdd.onclick=()=>{const steps=readWorkflowSteps();if(steps.length<6)renderWorkflowSteps([...steps,{title:'',instructions:''}]);};
    resetWorkflow();
    const formSections=[];
    const general=document.createElement('section');general.className='ok-drawer-section';
    for(const field of [fields.name,fields.category,fields.description,fields.enabled])general.append(field.closest('label'));
    const formBody=document.createElement('div');formBody.className='ok-skill-form-body';
    const actions=$('.ok-skills-actions');form.insertBefore(formBody,actions);
    for(const [key,label,node] of [['general','Geral',general],['instructions','Instruções',$('[data-skill-editor]')],['parameters','Parâmetros',$('[data-skill-parameters]')],['references','Referências',$('[data-reference-list]').closest('.ok-skill-references')],['workflow','Workflow',workflowBox],['activation','Ativação',$('.ok-skill-activation')]]){const section=document.createElement('section');section.className='ok-drawer-section';section.append(node);formBody.append(section);formSections.push({key,label,panel:section});}
    const editorTabs=drawer.tabs(form,formSections);
    const drawerStatus=document.createElement('p');drawerStatus.className='ok-skill-drawer-status';drawerStatus.setAttribute('role','status');actions.before(drawerStatus);
    form.addEventListener('invalid',event=>editorTabs.reveal(event.target),true);
    const referenceEditor=window.okestreSkillReferences.mount($('[data-reference-list]').closest('.ok-skill-references'),{project:()=>activeProjectContext().projectId,headers:promptRequestHeaders});
    const parameterEditor=window.okestreSkillParameters.mount($('[data-skill-parameters]'),{content:()=>instructionEditor?.value()??fields.content.value,insert:token=>instructionEditor?.insertVariable(token)});
    $('[data-skill-editor]').addEventListener('skill-editor-change',()=>parameterEditor.refresh());
    function editorInstance(){
      if(!instructionEditor){
        if(typeof window.mountOkestreSkillEditor!=='function')throw Error('Editor indisponível. Recarregue o Okestre.');
        instructionEditor=window.mountOkestreSkillEditor($('[data-skill-editor]'),fields.content);
      }
      return instructionEditor;
    }
    const lines=value=>value.split('\n').map(s=>s.trim()).filter(Boolean);
    const activationValue=()=>({automatic:fields.automatic.checked,match:fields.activationMatch.value,terms:lines(fields.activationTerms.value),exclusions:lines(fields.activationExclusions.value),priority:Number(fields.activationPriority.value||50)});
    function refreshActivation(){$('[data-activation-rules]').hidden=!fields.automatic.checked;}
    function setActivation(config={}){
      fields.automatic.checked=!!config.automatic;fields.activationMatch.value=config.match||'any';
      fields.activationTerms.value=(config.terms||[]).join('\n');fields.activationExclusions.value=(config.exclusions||[]).join('\n');fields.activationPriority.value=config.priority??50;
      $('[data-activation-prompt]').value='';$('[data-activation-result]').textContent='';refreshActivation();
    }
    fields.alwaysApply.onchange=()=>{if(fields.alwaysApply.checked)fields.automatic.checked=false;refreshActivation();};
    fields.automatic.onchange=()=>{if(fields.automatic.checked)fields.alwaysApply.checked=false;refreshActivation();};
    const reasonLabels={manual:'Comando explícito',always:'Aplicar sempre',automatic:'Gatilhos correspondentes',disabled:'Skill desativada',manual_only:'Somente comando manual',excluded:'Termo de exclusão encontrado',no_match:'Gatilhos insuficientes'};
    let probeGeneration=0;
    $('[data-activation-test]').onclick=async()=>{
      const seq=++probeGeneration,context=generation,draft=draftSnapshot(),prompt=$('[data-activation-prompt]').value,result=$('[data-activation-result]');
      result.textContent='Avaliando…';
      try{
        const response=await fetch('/api/agent/skills/test-activation',{method:'POST',headers:promptRequestHeaders(true),body:JSON.stringify({name:fields.name.value,enabled:fields.enabled.checked,alwaysApply:fields.alwaysApply.checked,activation:activationValue(),prompt})});
        const data=await response.json();
        if(seq!==probeGeneration||context!==generation||draft!==draftSnapshot()||form.hidden||prompt!==$('[data-activation-prompt]').value)return;
        if(!response.ok)throw Error(typeof data.detail==='string'?data.detail:(data.detail||[]).map(x=>x.msg).join(' · '));
        result.textContent=(data.selected?'Ativaria: ':'Não ativaria: ')+(reasonLabels[data.reason]||data.reason)+(data.matched?.length?' · '+data.matched.join(', '):'')+(data.excluded?.length?' · '+data.excluded.join(', '):'')+'. Avaliação individual, antes dos limites e da prioridade entre skills.';
      }catch(error){if(seq===probeGeneration&&context===generation&&!form.hidden)result.textContent=error.message;}
    };
    const defaults = ['Geral','Builder','Design System','Frontend','Backend','Database','Segurança','Qualidade','Documentação','DevOps','Harness'];
    let rows = [], revision = '', projectId = '', scope = 'project', editing = null, generation = 0, busy = false;
    const status = text => { $('[data-skill-status]').textContent=text;drawerStatus.textContent=text;drawerStatus.hidden=!text; };
    const endpoint = () => scope === 'global' ? '/api/agent/skills' : '/api/projects/'+encodeURIComponent(projectId)+'/agent/skills';
    const categories = () => [...new Set((view==='native'?nativeRows:rows).map(s=>s.category||'Geral'))].sort((a,b)=>a.localeCompare(b,'pt-BR'));
    function categoryOptions() {
      const filter=$('[data-skill-category-filter]'), selected=filter.value;
      filter.replaceChildren(new Option('Todas as categorias',''));
      for(const name of categories())filter.append(new Option(name,name));
      filter.value=categories().includes(selected)?selected:'';
      $('#okestre-skill-categories').replaceChildren(...[...new Set([...defaults,...categories()])].map(name=>new Option(name,name)));
    }
    const render = () => {
      categoryOptions();
      const list = $('[data-skill-list]'), query = $('[data-skill-search]').value.toLowerCase(), category=$('[data-skill-category-filter]').value, enabled=$('[data-skill-enabled-filter]').value;
      list.replaceChildren();libraryHeading.querySelector('h2').textContent=view==='native'?'Biblioteca nativa':view==='global'?'Skills globais':'Skills do projeto';
      $('[data-skill-enabled-filter]').hidden=view==='native';
      const filteredNative=nativeRows.filter(s=>(s.title+' '+s.name+' '+(s.category||'Harness')+' '+(s.path||'')).toLowerCase().includes(query)&&(!category||category===(s.category||'Harness')));
      if(view==='native'){
        for(const row of filteredNative){
          const card=document.createElement('button');card.type='button';card.className='ok-skill-card ok-native-skill-card';card.dataset.nativeSkill=row.name;card.setAttribute('aria-pressed',String(nativeSelected===row.name&&!nativeView.hidden));
          const icon=document.createElement('span');icon.className='ok-skill-card-icon';icon.textContent='✧';
          const title=document.createElement('strong');title.textContent=row.title;
          const name=document.createElement('span');name.textContent=row.name;name.className='ok-skill-card-command';
          const desc=document.createElement('span');desc.textContent=row.description||(row.activation==='manual'?'Preparação documental do pacote Harness.':row.path||'Contrato oficial do Harness');
          const meta=document.createElement('div');meta.className='ok-skill-meta';for(const value of ['Nativa',row.category||'Harness','v'+row.version,row.activation==='manual'?'Manual':'Automática']){const tag=document.createElement('small');tag.textContent=value;meta.append(tag);}
          card.append(icon,title,name,desc,meta);card.onclick=()=>openNative(row);card.disabled=busy;list.append(card);
        }
        if(!list.childNodes.length){const empty=document.createElement('p');empty.className='ok-skill-empty';empty.textContent=nativeLoading?'Carregando biblioteca…':nativeError||'Nenhuma skill encontrada.';list.append(empty);}
        libraryHeading.querySelector('small').textContent=filteredNative.length+' skills';
      }else{
      for (const row of rows.filter(s => (s.name+' '+s.description+' '+(s.category||'Geral')).toLowerCase().includes(query) && (!category||category===(s.category||'Geral')) && (!enabled||(enabled==='enabled')===(s.enabled!==false)))) {
        const button = document.createElement('button'); button.type='button'; button.className='ok-skill-row ok-skill-card';
        button.setAttribute('aria-pressed', String(editing===row.name && !form.hidden));
        const title=document.createElement('strong');title.textContent='/'+row.name;
        const desc=document.createElement('span');desc.textContent=row.description || 'Sem descrição';
        const meta=document.createElement('div');meta.className='ok-skill-meta';meta.setAttribute('aria-hidden','true');
        const categoryTag=document.createElement('small');categoryTag.textContent=row.category||'Geral';meta.append(categoryTag);
        const scopeTag=document.createElement('small');scopeTag.textContent=scope==='global'?'Global':'Projeto';meta.append(scopeTag);
        const icon=document.createElement('span');icon.className='ok-skill-card-icon';icon.textContent='✧';button.append(icon,title,desc,meta);
        if(row.enabled===false || row.alwaysApply || row.activation?.automatic){const tag=document.createElement('small');tag.textContent=row.enabled===false?'Desativada':row.alwaysApply?'Sempre ativa':'Automática · '+row.activation.priority;button.append(tag);}
        button.onclick=()=>edit(row);button.disabled=busy;list.append(button);
      }
      if(!list.childNodes.length){const empty=document.createElement('p');empty.textContent=rows.length?'Nenhuma skill encontrada.':scope==='global'?'Nenhuma skill global cadastrada.':'Nenhuma skill cadastrada neste projeto.';list.append(empty);}
      libraryHeading.querySelector('small').textContent=list.querySelectorAll('.ok-skill-card').length+' skills';
      }
      $('[data-skill-new]').disabled=busy||!revision||rows.length>=40;
      panel.querySelectorAll('[data-skill-scope]').forEach(el=>{el.disabled=busy;el.setAttribute('aria-pressed',String(el.dataset.skillScope===view));});
    };
    function edit(row) {
      if(!confirmDiscard())return;
      nativeRequest++;nativeSelected=null;nativeView.hidden=true;view=scope;
      $('[data-skill-scope-note]').textContent=scope==='global'?'Disponíveis em todos os seus projetos.':'Disponíveis somente em '+(activeProjectContext().projectName||'um projeto selecionado')+'.';
      editing=row?.name??null;form.reset();form.hidden=false;showDrawer(row?'/'+row.name:'Nova skill',scope==='global'?'Skill global':'Skill do projeto');editorTabs.select('general');
      for(const key of ['name','description','content']) fields[key].value=row?.[key]||'';
      fields.category.value=row?.category||'Geral';
      try{editorInstance().reset(row?.content||'');}catch(error){form.hidden=true;drawer.hide();status(error.message);return;}
      fields.enabled.checked=row?.enabled!==false;
      fields.alwaysApply.checked=!!row?.alwaysApply;
      parameterEditor.reset(row?.parameters||[]);setActivation(row?.activation);referenceEditor.reset(row?.references||[]);resetWorkflow(row?.workflow);
      baseline=draftSnapshot();$('[data-skill-delete]').hidden=!row;status('');render();fields.name.focus();
    }
    let baseline='';
    const projectDrafts=new Map();
    function draftSnapshot(){return JSON.stringify([fields.name.value,fields.description.value,fields.category.value,fields.enabled.checked,fields.alwaysApply.checked,instructionEditor?.value()??fields.content.value,parameterEditor.value(),activationValue(),referenceEditor.value(),workflowValue()]);}
    function dirty(){return !form.hidden&&baseline!==draftSnapshot();}
    function confirmDiscard(){return !dirty()||window.confirm('Descartar alterações não salvas da skill?');}
    function closeEditor(){if(busy||!confirmDiscard())return false;const selected=nativeSelected||editing;nativeRequest++;nativeSelected=null;nativeView.hidden=true;form.hidden=true;instructionEditor?.close();editing=null;drawer.hide();render();const card=[...library.querySelectorAll('button')].find(el=>el.dataset.nativeSkill===selected||el.querySelector('strong')?.textContent==='/'+selected);(card||$('[data-skill-new]')).focus({preventScroll:true});return true;}
    async function load() {
      if(view==='native'&&!nativeRows.length)loadNative();
      const currentProject=String(activeProjectContext().projectId||'');
      if(!form.hidden&&dirty()&&(scope==='global'||currentProject===projectId))return;
      if(scope==='project'&&projectId&&currentProject!==projectId&&dirty())projectDrafts.set(projectId,{snapshot:draftSnapshot(),baseline,editing,revision});
      instructionEditor?.close();nativeRequest++;nativeSelected=null;nativeView.hidden=true;drawer.hide(false);
      const seq=++generation;const project=activeProjectContext();projectId=String(project.projectId||'');revision='';rows=[];editing=null;busy=false;form.hidden=true;
      drawer.setBusy(false);form.querySelectorAll('input,textarea,select,button').forEach(el=>el.disabled=false);
      $('[data-skill-scope-note]').textContent=view==='native'?'Contratos oficiais, versionados e mantidos pelo Okestre.':scope==='global'?'Disponíveis em todos os seus projetos. Uma skill de projeto com o mesmo comando tem prioridade.':'Disponíveis somente em '+(projectId?project.projectName:'um projeto selecionado')+'. Uma skill local desativada também bloqueia a global de mesmo nome.';
      render();
      if(scope==='project'&&!projectId){status('Selecione um projeto ou acesse as Skills globais.');return;}
      status('Carregando skills…');
      try{
        const response=await fetch(endpoint(),{headers:promptRequestHeaders()});
        const data=await response.json();if(!response.ok)throw Error(typeof data.detail==='string'?data.detail:'Falha ao carregar skills.');
        if(seq!==generation)return;rows=data.skills;revision=data.revision;status('');render();
        const draft=scope==='project'?projectDrafts.get(projectId):null;
        if(draft){
          projectDrafts.delete(projectId);
          edit(rows.find(row=>row.name===draft.editing)||null);
          const [name,description,category,enabled,alwaysApply,content,parameters,activation,references,workflow]=JSON.parse(draft.snapshot);
          fields.name.value=name;fields.description.value=description;fields.category.value=category;fields.enabled.checked=enabled;fields.alwaysApply.checked=alwaysApply;editorInstance().reset(content);parameterEditor.reset(parameters||[]);setActivation(activation);referenceEditor.reset(references||[]);resetWorkflow(workflow);editing=draft.editing;baseline=draft.baseline;
          const conflict=draft.revision!==revision;if(conflict)revision=draft.revision;
          status(conflict?'Rascunho recuperado. A lista foi alterada; copie as instruções antes de cancelar e recarregar.':'Rascunho recuperado. Salve para confirmar as alterações.');render();
        }
      }catch(error){if(seq===generation)status(error.message);}
    }
    async function save(next) {
      if(busy||!revision||(scope==='project'&&String(activeProjectContext().projectId)!==projectId))return;
      const seq=generation,savedScope=scope,savedProject=projectId,url=endpoint();busy=true;drawer.setBusy(true);instructionEditor?.setLocked(true);parameterEditor.setLocked(true);referenceEditor.setLocked(true);form.querySelectorAll('input,textarea,select,button').forEach(el=>el.disabled=true);render();
      try{
        const response=await fetch(url,{method:'PUT',headers:promptRequestHeaders(true),body:JSON.stringify({revision,skills:next})});
        const data=await response.json();if(!response.ok)throw Error(typeof data.detail==='string'?data.detail:Array.isArray(data.detail)?data.detail.map(x=>x.msg).join(' · '):'Revise os campos da skill.');
        window.dispatchEvent(new CustomEvent('okestre:skills-changed',{detail:{projectId:savedProject,scope:savedScope}}));
        if(savedScope==='project')projectDrafts.delete(savedProject);
        if(seq!==generation)return;rows=data.skills;revision=data.revision;editing=null;form.hidden=true;drawer.hide();instructionEditor?.close();status('Skills salvas.');
      }catch(error){if(seq===generation)status(error.message);}
      finally{if(seq===generation){busy=false;drawer.setBusy(false);form.querySelectorAll('input,textarea,select,button').forEach(el=>el.disabled=false);instructionEditor?.setLocked(false);parameterEditor.setLocked(false);referenceEditor.setLocked(false);render();}}
    }
    panel.querySelectorAll('[data-skill-scope]').forEach(el=>el.onclick=()=>{
      if(busy||view===el.dataset.skillScope||!closeEditor())return;
      view=el.dataset.skillScope;scope=view==='native'?'project':view;
      $('[data-skill-search]').value='';$('[data-skill-category-filter]').value='';$('[data-skill-enabled-filter]').value='';load();
    });
    $('[data-skill-new]').onclick=()=>edit(null);
    $('[data-skill-search]').oninput=render;
    $('[data-skill-category-filter]').onchange=render;
    $('[data-skill-enabled-filter]').onchange=render;
    $('[data-skill-cancel]').onclick=closeEditor;
    $('[data-skill-delete]').onclick=()=>{if(editing&&confirm('Excluir /'+editing+'?'))save(rows.filter(s=>s.name!==editing));};
    form.onsubmit=event=>{
      event.preventDefault();if(busy)return;
      const name=fields.name.value.trim();
      if(rows.some(s=>s.name===name&&s.name!==editing)){editorTabs.select('general');status('Já existe uma skill com esse nome neste escopo.');return;}
      const content=(instructionEditor?.value()??fields.content.value).trim();
      if(!content||Array.from(content).length>8000){editorTabs.select('instructions');status('Informe as instruções (até 8.000 caracteres).');return;}
      const parameters=parameterEditor.value();
      if(new Set(parameters.map(p=>p.name)).size!==parameters.length){editorTabs.select('parameters');status('Identificadores de parâmetros duplicados.');return;}
      const activation=activationValue();
      if(activation.automatic&&!activation.terms.length){editorTabs.select('activation');status('Informe pelo menos um gatilho para ativação automática.');return;}
      if((fields.alwaysApply.checked||activation.automatic)&&parameters.some(p=>p.required&&p.default==null)){status('Defina valores padrão para os parâmetros obrigatórios de skills permanentes ou automáticas.');return;}
      const workflow=workflowValue();
      if(workflow.mode!=='none'&&(fields.alwaysApply.checked||activation.automatic)){status('Workflows exigem ativação manual.');return;}
      if(workflow.mode==='sequential'&&(!workflow.steps.length||workflow.steps.some(s=>!s.title||!s.instructions)||new Set(workflow.steps.map(s=>s.title.toLowerCase())).size!==workflow.steps.length)){editorTabs.select('workflow');status('Informe etapas com títulos únicos e instruções.');return;}
      const references=referenceEditor.value();
      if(new Set(references.map(r=>r.title.trim().toLocaleLowerCase('pt-BR'))).size!==references.length){editorTabs.select('references');status('Títulos de referências duplicados.');return;}
      save([...rows.filter(s=>s.name!==editing),{name,parameters,activation,references,workflow,category:fields.category.value.trim()||'Geral',description:fields.description.value.trim(),content,enabled:fields.enabled.checked,alwaysApply:fields.alwaysApply.checked}]);
    };
    window.addEventListener('beforeunload',event=>{if(dirty()||busy||projectDrafts.size){event.preventDefault();event.returnValue='';}});
    form.addEventListener('keydown',event=>{if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='s'){event.preventDefault();if(!busy)form.requestSubmit();}});
    window.okestreSkills={load,closeVisible:()=>drawer.root.hidden||!panel.classList.contains('is-active')||closeEditor()};
    window.addEventListener('gitide:active-project-changed',()=>{referenceEditor.invalidate();if(scope==='global'&&!form.hidden)referenceEditor.reset(referenceEditor.value());if(activeSettingsSection==='skills'&&scope==='project')load();});
  }

  function mountPromptRegistry(panel) {
    panel.innerHTML = `<div class="registry-studio">
      <header class="registry-toolbar"><div><strong data-pr-project></strong><small>Templates de apresentação · regras de segurança permanecem independentes</small></div><button type="button" class="btn btn-secondary" data-pr-refresh>Atualizar</button></header>
      <div class="registry-grid">
        <aside class="registry-catalog"><h3>Catálogo</h3><div data-pr-catalog></div><h3>Histórico</h3><div data-pr-history></div></aside>
        <section class="registry-editor"><div class="registry-heading"><div><h3 data-pr-title>Selecione um template</h3><p data-pr-active></p></div><span data-pr-size></span></div>
        <label for="ok-pr-body">Orientações para nova versão</label><textarea id="ok-pr-body" data-pr-body spellcheck="false" placeholder="Sem orientação adicional no padrão."></textarea>
        <p class="registry-hint">Não inclua credenciais. A publicação ativa imediatamente a nova versão neste projeto. As execuções em andamento mantêm a referência original.</p>
        <div class="registry-actions"><button type="button" class="btn btn-primary" data-pr-publish>Publicar nova versão</button><button type="button" class="btn btn-secondary" data-pr-reset>Descartar rascunho</button></div>
        <section data-pr-compare hidden class="registry-compare"><h3>Comparação de versões</h3><div class="registry-diff"><div><strong data-pr-current-label></strong><pre data-pr-current></pre></div><div><strong data-pr-old-label></strong><pre data-pr-old></pre></div></div><button type="button" class="btn btn-secondary" data-pr-activate>Ativar versão selecionada</button></section>
        </section>
      </div><p role="status" aria-live="polite" data-pr-status></p></div>`;
    const $=s=>panel.querySelector(s);
    const titles={'native.agent':'Agente nativo','native.contextual':'Assistentes contextuais','builder.visual':'Builder visual','completion.guidance':'Geração de conteúdo'};
    const editor=$('[data-pr-body]'),catalog=$('[data-pr-catalog]'),history=$('[data-pr-history]'),status=$('[data-pr-status]');
    let generation=0,project='',key='',active=null,selected=null,busy=false,templates=[],versions=[],controller,draftRevision=null;
    const drafts=new Map();
    const scope=()=>JSON.stringify([project,key]);
    const contextMatches=()=>String(activeProjectContext().projectId||'')===project;
    const valid=()=>active&&contextMatches();
    const dirty=()=>active&&editor.value!==active.body;
    const storeDraft=()=>{if(active&&dirty())drafts.set(scope(),{body:editor.value,revision:draftRevision??active.revision});else if(active)drafts.delete(scope());};
    const endpoint=()=>'/api/projects/'+encodeURIComponent(project)+'/agent/prompts';
    const path=()=>endpoint()+'/'+encodeURIComponent(key);
    const notify=message=>status.textContent=message;
    const button=(label,fn,pressed=false)=>{const el=document.createElement('button');el.type='button';el.className='registry-item';el.textContent=label;el.setAttribute('aria-pressed',String(pressed));el.onclick=fn;return el;};
    function update(){
      const bytes=new TextEncoder().encode(editor.value).length;
      $('[data-pr-size]').textContent=bytes+' / 8192 bytes';
      editor.disabled=busy||!valid();
      $('[data-pr-publish]').disabled=busy||!valid()||!dirty()||draftRevision!==active?.revision||!editor.value.trim()||bytes>8192;
      $('[data-pr-reset]').disabled=busy||!dirty();
      $('[data-pr-activate]').disabled=busy||!valid()||!selected||selected.version===active?.version||dirty();
      $('[data-pr-refresh]').disabled=busy;
      catalog.querySelectorAll('button').forEach(b=>b.disabled=busy);
      history.querySelectorAll('button').forEach(b=>b.disabled=busy);
    }
    function render(){
      catalog.replaceChildren(...templates.map(t=>button(titles[t.key]||t.key,()=>choose(t.key),t.key===key)));
      history.replaceChildren(...versions.map(v=>button('v'+v.version+(v.version===0?' · Padrão':'')+(v.version===active?.version?' · Ativa':''),()=>compare(v.version),v.version===selected?.version)));
      $('[data-pr-title]').textContent=titles[key]||'Selecione um template';
      $('[data-pr-active]').textContent=active?'Versão ativa v'+active.version+' · Revisão '+active.revision+' · SHA-256 '+active.sha256:'Nenhum template carregado';
      $('[data-pr-compare]').hidden=!selected;
      if(selected&&active){
        $('[data-pr-current-label]').textContent='Ativa · v'+active.version;
        $('[data-pr-old-label]').textContent='Histórica · v'+selected.version;
        $('[data-pr-current]').textContent=active.body||'(sem orientação adicional)';
        $('[data-pr-old]').textContent=selected.body||'(sem orientação adicional)';
      }
      update();
    }
    async function request(url,data,signal){
      const response=await fetch(url,{headers:promptRequestHeaders(data!==undefined),cache:'no-store',signal,...(data===undefined?{}:{method:'POST',body:JSON.stringify(data)})});
      const result=await response.json().catch(()=>({}));
      if(!response.ok)throw Error(response.status===403?'O registro exige uma sessão administrativa.':typeof result.detail==='string'?result.detail:'Não foi possível acessar o registro.');
      return result;
    }
    function start(){controller?.abort();controller=new AbortController();busy=true;update();return ++generation;}
    async function choose(next){
      storeDraft();const seq=start();key=next;active=selected=null;draftRevision=null;versions=[];editor.value='';render();
      try{
        const data=await request(path(),undefined,controller.signal);
        if(seq!==generation||!contextMatches())return;
        active=data.active;versions=data.versions;
        const draft=drafts.get(scope());
        editor.value=draft?.body??active.body;
        draftRevision=draft?.revision??active.revision;
        if(draft&&draft.revision!==active.revision){notify('Rascunho recuperado de uma revisão anterior. Compare a versão ativa e descarte ou copie o texto antes de publicar.');}
        else notify(draft?'Rascunho recuperado.':'Template carregado.');
      }catch(error){if(seq===generation)notify(error.message);}
      finally{if(seq===generation){busy=false;render();}}
    }
    async function load(){
      storeDraft();const next=String(activeProjectContext().projectId||'');const same=next===project;const preferred=same?key:'';
      const seq=start();project=next;key='';active=selected=null;draftRevision=null;templates=[];versions=[];editor.value='';
      $('[data-pr-project]').textContent=activeProjectContext().projectName;render();
      if(!project){busy=false;notify('Selecione um projeto ativo.');update();return;}
      try{
        const data=await request(endpoint(),undefined,controller.signal);
        if(seq!==generation||!contextMatches())return;
        templates=data.templates;busy=false;
        if(templates.length)await choose(templates.some(t=>t.key===preferred)?preferred:templates[0].key);
      }catch(error){if(seq===generation){busy=false;notify(error.message);render();}}
    }
    async function compare(version){
      const seq=start();
      try{const result=await request(path()+'/versions/'+version,undefined,controller.signal);if(seq===generation&&contextMatches()){selected=result;notify('Comparação carregada.');}}
      catch(error){if(seq===generation)notify(error.message);}
      finally{if(seq===generation){busy=false;render();}}
    }
    async function mutate(action,payload){
      if(busy||!valid())return;
      const savedScope=scope(),seq=start();
      try{
        const result=await request(path()+'/'+action,payload,controller.signal);
        if(seq!==generation||!contextMatches())return;
        drafts.delete(savedScope);active=result;draftRevision=result.revision;editor.value=result.body;busy=false;
        const expected=project;await choose(key);if(project===expected&&contextMatches())notify(action==='publish'?'Nova versão publicada.':'Versão ativada.');
      }catch(error){if(seq===generation){notify(error.message);busy=false;render();}}
    }
    editor.oninput=()=>{storeDraft();update();};
    $('[data-pr-refresh]').onclick=load;
    $('[data-pr-reset]').onclick=()=>{if(active){drafts.delete(scope());editor.value=active.body;draftRevision=active.revision;choose(key);}};
    $('[data-pr-publish]').onclick=()=>{if(valid()&&dirty()&&draftRevision===active.revision&&confirm('Publicar e ativar uma nova versão neste projeto?'))mutate('publish',{body:editor.value,expected_revision:active.revision});};
    $('[data-pr-activate]').onclick=()=>{if(valid()&&selected&&!dirty()&&confirm('Ativar v'+selected.version+' neste projeto?'))mutate('activate',{version:selected.version,expected_revision:active.revision});};
    window.addEventListener('gitide:active-project-changed',()=>{if(panel.classList.contains('is-active')||project)load();});
    window.addEventListener('beforeunload',event=>{if(dirty()||drafts.size||busy){event.preventDefault();event.returnValue='';}});
    window.okestrePromptRegistry={load};
  }

  function mountEvals(panel) {
    panel.innerHTML="\n<div class=\"registry-studio finops-dashboard eval-dashboard\">\n  <header class=\"finops-toolbar\"><div class=\"finops-title\"><span class=\"finops-eyebrow\">ENGENHARIA DE QUALIDADE DE IA</span><strong data-ev-project></strong><small>Evaluation Studio · avaliações determinísticas, semânticas e RAG</small></div><button class=\"btn btn-secondary\" type=\"button\" data-ev-refresh>Atualizar</button></header>\n  <nav class=\"finops-tabs\" aria-label=\"Seções de avaliações\"><button type=\"button\" data-ev-tab=\"overview\" aria-pressed=\"true\">Visão geral</button><button type=\"button\" data-ev-tab=\"datasets\" aria-pressed=\"false\">Datasets e critérios</button><button type=\"button\" data-ev-tab=\"execute\" aria-pressed=\"false\">Executar avaliação</button><button type=\"button\" data-ev-tab=\"compare\" aria-pressed=\"false\">Comparações</button></nav>\n  <div class=\"finops-notice\">Avaliações locais e rubricas por IA opcionais. O julgamento por IA envia os casos autorizados à OpenAI, sujeito ao FinOps. Não executa ferramentas ou código. Não envie dados confidenciais.</div>\n  <div class=\"finops-status\" role=\"status\" data-ev-status></div>\n  <div class=\"finops-kpis\" data-ev-kpis></div>\n  <section class=\"finops-section\" data-ev-section=\"overview\">\n    <article class=\"registry-editor finops-card\"><div class=\"finops-card-heading\"><div><h3>Histórico de avaliações</h3><p>Pontuação ponderada e aprovação por execução</p></div><button class=\"btn btn-primary\" type=\"button\" data-ev-start>Nova avaliação</button></div><div class=\"finops-table-wrap\"><table class=\"finops-table\"><thead><tr><th>Execução</th><th>Dataset</th><th>Pontuação</th><th>Casos aprovados</th><th>Quality gate</th><th>Ações</th></tr></thead><tbody data-ev-history></tbody></table></div><div class=\"registry-actions\"><button class=\"btn btn-secondary\" type=\"button\" data-ev-more hidden>Carregar mais</button></div></article>\n    <article class=\"registry-editor finops-card\" data-ev-detail-card hidden><div class=\"finops-card-heading\"><div><h3>Detalhamento da avaliação</h3><p data-ev-detail-label></p></div><button type=\"button\" class=\"btn btn-secondary\" data-ev-export>Exportar relatório JSON</button></div><div data-ev-detail></div></article>\n  </section>\n  <section class=\"finops-section\" data-ev-section=\"datasets\" hidden>\n    <article class=\"registry-editor finops-card\"><div class=\"finops-card-heading\"><div><h3>Datasets versionados</h3><p>Casos de teste, critérios ponderados e limites de aprovação</p></div><button class=\"btn btn-primary\" type=\"button\" data-ev-new>Nova coleção</button></div><div class=\"finops-table-wrap\"><table class=\"finops-table\"><thead><tr><th>Dataset</th><th>Versão atual</th><th>Ações</th></tr></thead><tbody data-ev-datasets></tbody></table></div></article>\n    <article class=\"registry-editor finops-card\" data-ev-editor hidden><div class=\"finops-card-heading\"><div><h3 data-ev-editor-title>Novo dataset</h3><p>Uma alteração cria uma revisão; execuções antigas permanecem vinculadas à versão original.</p></div><button class=\"btn btn-secondary\" type=\"button\" data-ev-cancel>Cancelar</button></div><div class=\"finops-form-grid\"><label class=\"finops-field\"><span>Nome da coleção</span><input id=\"ev-title\" maxlength=\"120\"></label><label class=\"finops-field\"><span>Aprovação mínima por caso (%)</span><input id=\"ev-threshold\" type=\"number\" min=\"1\" max=\"100\" value=\"80\"></label></div><div data-ev-cases class=\"eval-stack\"></div><div class=\"registry-actions\"><button type=\"button\" class=\"btn btn-secondary\" data-ev-add-case>Adicionar caso</button><button type=\"button\" class=\"btn btn-primary\" data-ev-save>Salvar versão</button></div></article>\n  </section>\n  <section class=\"finops-section\" data-ev-section=\"execute\" hidden>\n    <article class=\"registry-editor finops-card\"><div class=\"finops-card-heading\"><div><h3>Execução em lote</h3><p>Para critérios RAG de recuperação, a consulta é executada automaticamente. Outros critérios exigem a saída observada. As referências e ferramentas declaradas não são evidência verificada pelo gateway.</p></div></div><div class=\"finops-form-grid\"><label class=\"finops-field\"><span>Dataset</span><select id=\"ev-run-dataset\"></select></label><label class=\"finops-field\"><span>Versão</span><select id=\"ev-run-version\"></select></label></div><label class=\"finops-field\"><span>Identificação da execução (modelo, prompt ou versão)</span><input id=\"ev-run-label\" maxlength=\"120\" placeholder=\"Ex.: Prompt v2 · resultado de teste\"></label><div data-ev-outputs class=\"eval-stack\"></div><div class=\"registry-actions\"><button class=\"btn btn-primary\" type=\"button\" data-ev-run disabled>Executar avaliação local</button></div></article>\n  </section>\n  <section class=\"finops-section\" data-ev-section=\"compare\" hidden>\n    <article class=\"registry-editor finops-card\"><div class=\"finops-card-heading\"><div><h3>Benchmark e regressões</h3><p>Compare resultados da mesma revisão e versão do avaliador.</p></div></div><div class=\"finops-form-grid\"><label class=\"finops-field\"><span>Execução de referência</span><select id=\"ev-baseline\"></select></label><label class=\"finops-field\"><span>Execução candidata</span><select id=\"ev-candidate\"></select></label></div><div class=\"registry-actions\"><button type=\"button\" class=\"btn btn-primary\" data-ev-compare>Comparar resultados</button></div><div data-ev-comparison></div></article>\n  </section>\n</div>";
    const $=s=>panel.querySelector(s),all=s=>Array.from(panel.querySelectorAll(s));
    const gateTab=document.createElement('button');gateTab.type='button';gateTab.dataset.evTab='gates';gateTab.setAttribute('aria-pressed','false');gateTab.textContent='Quality Gates';$('.finops-tabs').append(gateTab);
    const gateSection=document.createElement('section');gateSection.className='finops-section';gateSection.dataset.evSection='gates';gateSection.hidden=true;
    gateSection.innerHTML="<div class=\"finops-notice\">Políticas manuais e vínculos automáticos opcionais. AgentFlow impede o avanço entre etapas; Builder rejeita a conclusão da resposta de IA, sem desfazer alterações já realizadas.</div>\n<div class=\"finops-kpis\" data-ev-gate-kpis></div>\n<article class=\"registry-editor finops-card\"><div class=\"finops-card-heading\"><div><h3>Políticas de qualidade</h3><p>Referência fixa por revisão de dataset; alterações geram uma nova revisão da política.</p></div><button type=\"button\" class=\"btn btn-primary\" data-ev-gate-new>Nova política</button></div><div class=\"finops-table-wrap\"><table class=\"finops-table\"><thead><tr><th>Política</th><th>Revisão</th><th>Nota mínima</th><th>Ações</th></tr></thead><tbody data-ev-gate-list></tbody></table></div></article>\n<article class=\"registry-editor finops-card\" data-ev-gate-editor hidden><div class=\"finops-card-heading\"><h3 data-ev-gate-title>Nova política</h3><button class=\"btn btn-secondary\" type=\"button\" data-ev-gate-cancel>Cancelar</button></div><div class=\"finops-form-grid\"><label class=\"finops-field\"><span>Nome da política</span><input id=\"ev-gate-name\" maxlength=\"120\"></label><label class=\"finops-field\"><span>Execução de referência</span><select id=\"ev-gate-baseline\"></select></label></div><div data-ev-gate-fields class=\"eval-stack\"></div><div class=\"registry-actions\"><button class=\"btn btn-primary\" type=\"button\" data-ev-gate-save>Salvar política</button></div></article>\n<article class=\"registry-editor finops-card\"><div class=\"finops-card-heading\"><div><h3>Aplicar Quality Gate</h3><p>Selecione a política e a execução candidata. Nenhuma chamada externa será realizada.</p></div></div><div class=\"finops-form-grid\"><label class=\"finops-field\"><span>Política</span><select id=\"ev-gate-select\"></select></label><label class=\"finops-field\"><span>Execução candidata</span><select id=\"ev-gate-candidate\"></select></label></div><div class=\"registry-actions\"><button class=\"btn btn-primary\" type=\"button\" data-ev-gate-run>Verificar qualidade</button></div><div data-ev-gate-result class=\"eval-stack\"></div></article>\n<article class=\"registry-editor finops-card\"><div class=\"finops-card-heading\"><div><h3>Histórico de decisões</h3><p>Registro da política aplicada, métricas e motivos da decisão.</p></div></div><div class=\"finops-table-wrap\"><table class=\"finops-table\"><thead><tr><th>Política</th><th>Candidata</th><th>Decisão</th><th>Pontuação</th><th>Ações</th></tr></thead><tbody data-ev-gate-history></tbody></table></div><div class=\"registry-actions\"><button class=\"btn btn-secondary\" type=\"button\" data-ev-gate-more hidden>Carregar mais</button></div></article>";
    const runtimeCard=document.createElement('article');runtimeCard.className='registry-editor finops-card';runtimeCard.innerHTML="<div class=\"finops-card-heading\"><div><h3>Integrações em execução</h3><p>Quality Gates automáticos sobre a saída textual real de cada execução.</p></div></div><div class=\"finops-notice\">Requer uma referência aprovada de dataset com um único caso e critérios locais de texto/JSON. Revisão ou bloqueio impedem avanço/conclusão; não há reversão de ações nem liberação automática por aprovação humana.</div><div data-ev-runtime-bindings class=\"eval-stack\"></div>";
    gateSection.insertBefore(runtimeCard,gateSection.querySelector('[data-ev-gate-editor]').nextElementSibling);
    $('.eval-dashboard').append(gateSection);
    const bench=document.createElement('article');bench.className='registry-editor finops-card';
    bench.innerHTML="<div class=\"finops-card-heading\"><div><h3>Benchmark comparativo</h3><p>Compare até nove candidatas com uma referência comum, sem novas chamadas de IA.</p></div><button type=\"button\" class=\"btn btn-secondary\" data-ev-bench-export hidden>Exportar benchmark JSON</button></div><div class=\"finops-form-grid\"><label class=\"finops-field\"><span>Execuções candidatas (Ctrl/Shift para múltiplas)</span><select id=\"ev-bench-candidates\" multiple size=\"5\"></select></label><label class=\"finops-field\"><span>Tolerância de queda por caso (p.p.)</span><input id=\"ev-bench-tolerance\" type=\"number\" min=\"0\" max=\"100\" step=\"0.01\" value=\"0\"><small class=\"registry-hint\">Perda de aprovação ou de critério obrigatório sempre sinaliza regressão. Use a execução de referência acima.</small></label></div><p class=\"registry-hint\">Somente execuções da mesma revisão, contrato e modelo julgador. Se necessário, carregue mais registros no histórico. O custo informado inclui somente o julgamento vinculado, não embeddings nem geração da resposta candidata.</p><div class=\"registry-actions\"><button type=\"button\" class=\"btn btn-primary\" data-ev-benchmark>Gerar benchmark</button></div><div data-ev-bench-result class=\"eval-stack\"></div>";
    $('[data-ev-section="compare"]').append(bench);
    const el=(tag,t,cls)=>{const e=document.createElement(tag);if(t!==undefined)e.textContent=t;if(cls)e.className=cls;return e;};
    const kinds={exact:'Correspondência exata',contains:'Contém texto',not_contains:'Não contém texto',json_object:'Objeto JSON válido',json_keys:'Campos JSON obrigatórios',reference_ids:'Referências esperadas (declaradas)',tool_sequence:'Sequência de ferramentas (declarada)',llm_judge:'Rubrica semântica (IA)',rag_precision:'RAG · Precision@K (fontes)',rag_recall:'RAG · Recall@K',rag_mrr:'RAG · ranking recíproco',rag_citations:'RAG · validade das citações'};
    const reasons={satisfied:'Critério atendido',missing_requirement:'Requisito ausente',contradiction:'Contradição',insufficient_evidence:'Evidência insuficiente',irrelevant:'Irrelevante',other:'Outro motivo',missing_output:'Saída ausente',retrieval_fallback:'Fallback de recuperação'};
    const ragKinds=['rag_precision','rag_recall','rag_mrr','rag_citations'];
    const modes={lexical:'Lexical',semantic:'Semântico',hybrid:'Híbrido'};
    const listKinds=['json_keys','reference_ids','tool_sequence'];
    const pct=n=>n==null?'—':(n/100).toLocaleString('pt-BR',{maximumFractionDigits:2})+'%';
    const count=n=>Number(n).toLocaleString('pt-BR');
    let gateData=null,gateEditor=null,gateDecisions=[],gateOffset=null;
    let pid='',seq=0,busy=false,controller=null,datasets=[],runs=[],offset=null,editor=null,cases=[],selected=null,judgeInfo=null,ragCatalog=null,report=null,benchmarkReport=null,tab='overview';
    const moneyBRL=n=>n==null?'—':new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL',maximumFractionDigits:6}).format(n/1000000);
    const base=()=>'/api/projects/'+encodeURIComponent(pid)+'/evals';
    const valid=n=>n===seq&&pid===activeProjectContext().projectId;
    const status=(t,error=false)=>{const b=$('[data-ev-status]');b.textContent=t;b.classList.toggle('is-error',error);};
    function show(name){tab=name;all('[data-ev-tab]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.evTab===name)));all('[data-ev-section]').forEach(s=>s.hidden=s.dataset.evSection!==name);}
    function btn(label,fn,cls='btn btn-secondary'){const b=el('button',label,cls);b.type='button';b.onclick=fn;return b;}
    function td(value){return el('td',value);}
    function badge(passed){return el('span',passed?'Aprovado':'Reprovado','finops-badge '+(passed?'reconciled':'unknown'));}
    function field(label,control){const f=el('label',undefined,'finops-field');control.setAttribute('aria-label',label);f.append(el('span',label),control);return f;}
    function input(value='',max=120){const e=el('input');e.value=value;e.maxLength=max;return e;}
    function area(value='',max=12000){const e=el('textarea');e.value=value;e.maxLength=max;e.rows=3;return e;}
    function select(options,value){const e=el('select');for(const [v,t] of options){const o=el('option',t);o.value=v;e.append(o);}if(value!=null)e.value=value;return e;}
    function empty(body,cols,msg){const row=el('tr'),cell=el('td',msg,'finops-empty');cell.colSpan=cols;row.append(cell);body.append(row);}
    async function request(path,body,method=body===undefined?'GET':'POST'){const r=await fetch(path,{method,headers:promptRequestHeaders(body!==undefined),cache:'no-store',signal:controller.signal,...(body===undefined?{}:{body:JSON.stringify(body)})});const d=await r.json();if(!r.ok)throw Error(typeof d.detail==='string'?d.detail:'Falha HTTP '+r.status);return d;}
    function reset(){$('[data-ev-runtime-bindings]').replaceChildren();gateData=null;gateEditor=null;gateDecisions=[];gateOffset=null;$('[data-ev-gate-editor]').hidden=true;$('#ev-gate-name').value='';for(const s of ['[data-ev-gate-kpis]','[data-ev-gate-list]','[data-ev-gate-history]','[data-ev-gate-result]','[data-ev-gate-fields]','#ev-gate-select','#ev-gate-candidate','#ev-gate-baseline'])$(s).replaceChildren();$('[data-ev-gate-more]').hidden=true;benchmarkReport=null;editor=null;cases=[];selected=null;judgeInfo=null;ragCatalog=null;report=null;datasets=[];runs=[];offset=null;lockSelectors(false);$('[data-ev-editor]').hidden=true;$('[data-ev-detail-card]').hidden=true;$('[data-ev-run]').disabled=true;$('#ev-run-label').value='';for(const s of ['[data-ev-cases]','[data-ev-outputs]','[data-ev-history]','[data-ev-datasets]','[data-ev-detail]','[data-ev-comparison]','[data-ev-kpis]','#ev-run-dataset','#ev-run-version','#ev-baseline','#ev-candidate','#ev-bench-candidates','[data-ev-bench-result]'])$(s).replaceChildren();$('[data-ev-bench-export]').hidden=true;}
    function lockSelectors(value){$('#ev-run-dataset').disabled=value;$('#ev-run-version').disabled=value;}
    async function task(fn,loading='Carregando…'){if(!pid||pid!==activeProjectContext().projectId||busy)return;controller?.abort();controller=new AbortController();const n=++seq;busy=true;lockSelectors(true);status(loading);try{await fn(n);if(valid(n))status('Dados atualizados.');}catch(e){if(valid(n)&&e.name!=='AbortError')status(e.message,true);}finally{if(valid(n)){busy=false;lockSelectors(false);}}}
    function kpi(label,value,sub){const c=el('article',undefined,'finops-kpi');c.append(el('span',label,'finops-kpi-label'),el('strong',value,'finops-kpi-value'),el('small',sub));return c;}
    function renderSummary(d,more=false){
      datasets=d.datasets;runs=more?[...runs,...d.runs]:d.runs;offset=d.next_offset;
      const s=d.summary;
      $('[data-ev-kpis]').replaceChildren(kpi('Datasets',count(datasets.length),'Coleções versionadas'),kpi('Avaliações',count(s.runs),'Execuções registradas'),kpi('Taxa de aprovação',s.runs?pct(s.passed*10000/s.runs):'—',count(s.passed)+' aprovadas'),kpi('Pontuação média',pct(s.avg_score),'Média ponderada por execução'));
      const ds=$('[data-ev-datasets]');ds.replaceChildren();
      for(const d of datasets){const row=el('tr'),actions=td();actions.append(btn('Editar',()=>openEditor(d)),btn('Excluir',()=>{if(confirm('Excluir este dataset, todas as suas versões e avaliações?'))task(async n=>{await request(base()+'/datasets/'+encodeURIComponent(d.id),undefined,'DELETE');if(valid(n)){reset();await refresh(n);}},'Excluindo…');}));row.append(td(d.title),td('v'+d.revision),actions);ds.append(row);}
      if(!datasets.length)empty(ds,3,'Nenhum dataset. Crie uma coleção de testes.');
      const history=$('[data-ev-history]');history.replaceChildren();
      for(const r of runs){const row=el('tr'),name=td(),quality=td(),action=td();name.append(el('strong',r.label),el('small',new Date(r.created_at).toLocaleString('pt-BR')),el('small',(r.judge_model?'IA · '+r.judge_model:'Determinístico')+(r.rag_mode?' · RAG '+modes[r.rag_mode]:'')));quality.append(badge(r.passed));action.append(btn('Detalhes',()=>openDetail(r.id)));row.append(name,td(r.title+' · v'+r.revision),td(pct(r.score)),td(r.passed_cases+'/'+r.case_count),quality,action);history.append(row);}
      if(!runs.length)empty(history,6,'Nenhuma avaliação registrada.');
      $('[data-ev-more]').hidden=offset==null;
      const old=$('#ev-run-dataset').value;
      $('#ev-run-dataset').replaceChildren(...select([['','Selecione um dataset'],...datasets.map(d=>[d.id,d.title])]).children);
      if(datasets.some(d=>d.id===old))$('#ev-run-dataset').value=old;
      const options=[['','Selecione uma execução'],...runs.map(r=>[r.id,r.label+' · '+r.title+' v'+r.revision])];
      for(const id of ['#ev-baseline','#ev-candidate']){const control=$(id),previous=control.value;control.replaceChildren(...select(options).children);if(runs.some(r=>r.id===previous))control.value=previous;}
      updateBenchCandidates();if(gateData)updateGateCandidates();
    }
    function updateBenchCandidates(){
      const baseRun=runs.find(r=>r.id===$('#ev-baseline').value),picker=$('#ev-bench-candidates'),previous=new Set(Array.from(picker.selectedOptions,o=>o.value));
      const eligible=baseRun?runs.filter(r=>r.id!==baseRun.id&&r.dataset_id===baseRun.dataset_id&&r.revision===baseRun.revision&&r.judge_model===baseRun.judge_model):[];
      picker.replaceChildren(...select(eligible.map(r=>[r.id,r.label+' · '+pct(r.score)])).children);
      for(const o of picker.options)o.selected=previous.has(o.value);
    }
    $('#ev-baseline').addEventListener('change',updateBenchCandidates);
    async function refresh(n,more=false){const d=await request(base()+'?offset='+String(more?offset:0));if(valid(n))renderSummary(d,more);}
    function load(){const ctx=activeProjectContext();controller?.abort();seq++;busy=false;pid=ctx.projectId;reset();show('overview');$('[data-ev-project]').textContent=ctx.projectName||'Nenhum projeto selecionado';if(pid)task(n=>refresh(n));else status('Selecione um projeto.');}
    function newCase(){return {id:'case_'+Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join(''),name:'',input:'',rules:[{kind:'contains',weight:100,required:true,expected:''}]};}
    function renderCases(){
      const box=$('[data-ev-cases]');box.replaceChildren();
      cases.forEach((c,i)=>{
        const card=el('div',undefined,'eval-case'),head=el('div',undefined,'finops-card-heading');head.append(el('h3','Caso '+(i+1)),btn('Remover caso',()=>{if(cases.length>1){cases.splice(i,1);renderCases();}}));card.append(head);
        const name=input(c.name);name.oninput=()=>c.name=name.value;
        const prompt=area(c.input);prompt.oninput=()=>c.input=prompt.value;
        card.append(field('Nome do caso',name),field('Entrada / contexto de teste',prompt));
        c.rules.forEach((rule,j)=>{
          const block=el('div',undefined,'eval-rule'),grid=el('div',undefined,'finops-form-grid finops-three');
          const kind=select(Object.entries(kinds),rule.kind),weight=input(String(rule.weight));weight.type='number';weight.min=1;weight.max=100;weight.oninput=()=>rule.weight=Number(weight.value);
          const required=el('input');required.type='checkbox';required.checked=rule.required;required.onchange=()=>rule.required=required.checked;
          kind.onchange=()=>{rule.kind=kind.value;rule.expected=ragKinds.includes(kind.value)?(kind.value==='rag_citations'?{k:5}:{k:5,minimum:80,sources:[]}):kind.value==='json_object'?null:listKinds.includes(kind.value)?[]:'';renderCases();};
          const flag=el('label',undefined,'eval-required');flag.append(required,el('span','Obrigatório'));
          grid.append(field('Critério '+(j+1),kind),field('Peso',weight),flag);
          block.append(grid);
          if(ragKinds.includes(rule.kind)){
            const e=rule.expected,k=input(String(e.k));k.type='number';k.min=1;k.max=10;k.oninput=()=>e.k=Number(k.value);block.append(field('Quantidade de trechos (K)',k));
            if(rule.kind!=='rag_citations'){
              const minimum=input(String(e.minimum));minimum.type='number';minimum.min=1;minimum.max=100;minimum.oninput=()=>e.minimum=Number(minimum.value);block.append(field('Métrica mínima (%)',minimum));
              const options=(ragCatalog?.sources||[]).map(r=>[r.id,r.path+' · '+r.status]);for(const id of e.sources)if(!options.some(o=>o[0]===id))options.push([id,'Fonte removida · '+id]);
              const picker=select(options);picker.multiple=true;picker.size=Math.min(6,Math.max(2,options.length));for(const o of picker.options)o.selected=e.sources.includes(o.value);picker.onchange=()=>e.sources=Array.from(picker.selectedOptions,o=>o.value);block.append(field('Fontes relevantes esperadas',picker),el('p','Selecione as fontes de referência (Ctrl/Shift para múltiplas). Precisão conta fontes distintas entre os primeiros K trechos. Use a entrada do caso como consulta de busca.','registry-hint'));
            }else block.append(el('p','Verifica os identificadores K-… da resposta contra os trechos recuperados nesta avaliação. Não comprova a veracidade das afirmações.','registry-hint'));
          }else if(rule.kind!=='json_object'){const expected=area(listKinds.includes(rule.kind)?(Array.isArray(rule.expected)?rule.expected.join('\n'):''):rule.expected??'');expected.oninput=()=>rule.expected=listKinds.includes(rule.kind)?expected.value.split('\n').map(x=>x.trim()).filter(Boolean):expected.value;block.append(field(listKinds.includes(rule.kind)?'Valores esperados (um por linha)':rule.kind==='llm_judge'?'Rubrica de aprovação (até 2000 caracteres)':'Texto esperado',expected));if(rule.kind==='llm_judge'){expected.maxLength=2000;block.append(el('p','Defina condições claras de aprovação. O julgamento é probabilístico e não comprova fatos externos.','registry-hint'));}}
          block.append(btn('Remover critério',()=>{if(c.rules.length>1){c.rules.splice(j,1);renderCases();}}));card.append(block);
        });
        card.append(btn('Adicionar critério',()=>{if(c.rules.length<8){c.rules.push({kind:'contains',weight:100,required:true,expected:''});renderCases();}}));box.append(card);
      });
    }
    function edit(v){editor=v;cases=v?structuredClone(v.spec.cases):[newCase()];$('#ev-title').value=v?.title||'';$('#ev-title').readOnly=!!v;$('#ev-threshold').value=v?.spec.threshold||80;$('[data-ev-editor-title]').textContent=v?'Nova revisão de '+v.title:'Novo dataset';$('[data-ev-editor]').hidden=false;show('datasets');renderCases();}
    function openEditor(d){task(async n=>{const v=await request(base()+'/datasets/'+encodeURIComponent(d.id));const catalog=await request(base()+'/rag/sources');if(valid(n)){ragCatalog=catalog;edit(v);}});}
    async function chooseVersion(n){const id=$('#ev-run-dataset').value,revision=Number($('#ev-run-version').value);selected=null;judgeInfo=null;$('[data-ev-outputs]').replaceChildren();$('[data-ev-run]').disabled=true;if(!id||!revision)return;const v=await request(base()+'/datasets/'+encodeURIComponent(id)+'?revision='+revision);if(!valid(n)||$('#ev-run-dataset').value!==id||Number($('#ev-run-version').value)!==revision)return;selected=v;
      const hasJudge=v.spec.cases.some(c=>c.rules.some(r=>r.kind==='llm_judge'));
      const hasRag=v.spec.cases.some(c=>c.rules.some(r=>ragKinds.includes(r.kind)));
      if(hasRag){const catalog=await request(base()+'/rag/sources');if(!valid(n))return;const mode=select([['lexical','Lexical · local, sem cobrança'],...(catalog.mode==='lexical'?[]:[[catalog.mode,modes[catalog.mode]+' · embeddings OpenAI']])]);mode.id='ev-rag-mode';$('[data-ev-outputs]').append(field('Modo de recuperação RAG',mode),el('p','A recuperação usa o índice real. Até 20 consultas locais ou 5 consultas vetoriais por avaliação. Fallback lexical não aprova um teste vetorial.','finops-notice'));}
      if(hasJudge){judgeInfo=await request(base()+'/judge');if(!valid(n))return;$('[data-ev-outputs]').append(el('p',judgeInfo.available?'Avaliador: '+judgeInfo.model+' · até uma chamada paga, máximo 5 casos e 20 rubricas. Confirme o envio no momento da execução.':'Configure a OpenAI API para avaliar este dataset.','finops-notice'));}
      $('[data-ev-run]').textContent=hasJudge?'Avaliar com IA e regras locais':hasRag?'Executar avaliação RAG':'Executar avaliação local';
      for(const c of v.spec.cases){const card=el('div',undefined,'eval-case');card.dataset.caseId=c.id;card.append(el('h3',c.name),el('p',c.input,'eval-input-preview'),el('p',c.rules.map(r=>kinds[r.kind]+' · peso '+r.weight+(r.required?' · obrigatório':'')).join(' | '),'registry-hint'));
        if(c.rules.every(r=>['rag_precision','rag_recall','rag_mrr'].includes(r.kind))){card.append(el('p','Recuperação automática · não requer resposta candidata.','registry-hint'));$('[data-ev-outputs]').append(card);continue;}
        const include=el('input');include.type='checkbox';include.dataset.evInclude='';const label=el('label',undefined,'eval-required');label.append(include,el('span','Incluir resultado deste caso'));
        const text=area();text.dataset.evText='';const refs=area('',20000);refs.dataset.evRefs='';const tools=area('',20000);tools.dataset.evTools='';
        const details=el('details',undefined,'finops-details');details.append(el('summary','Evidências declaradas (opcional)'),field('IDs de referência, um por linha',refs),field('Ferramentas, uma por linha em ordem',tools));
        card.append(label,field('Resposta / saída observada',text),details);text.oninput=()=>include.checked=true;refs.oninput=tools.oninput=()=>include.checked=true;$('[data-ev-outputs]').append(card);
      }$('[data-ev-run]').disabled=hasJudge&&!judgeInfo?.available;
    }
    function chooseDataset(){const d=datasets.find(d=>d.id===$('#ev-run-dataset').value);$('#ev-run-version').replaceChildren(...select(d?Array.from({length:d.revision},(_,i)=>[String(d.revision-i),'Versão '+(d.revision-i)]):[['','—']]).children);task(chooseVersion);}
    function openDetail(id){task(async n=>{const d=await request(base()+'/runs/'+encodeURIComponent(id));if(!valid(n))return;report=d;show('overview');$('[data-ev-detail-card]').hidden=false;$('[data-ev-detail-label]').textContent=d.label+' · v'+d.revision+' · '+pct(d.score)+(d.judge_model?' · IA: '+d.judge_model:' · Determinístico');const box=$('[data-ev-detail]');box.replaceChildren();if(d.rag_mode)box.append(el('p','RAG · '+modes[d.rag_mode]+' · índice '+d.rag_index_digest.slice(0,12),'registry-hint'));if(d.rag_metrics?.length){const metrics=el('div',undefined,'finops-kpis');for(const m of d.rag_metrics)metrics.append(kpi(kinds[m.kind]+' · K='+m.k,pct(m.mean),count(m.observations)+' observações · '+count(m.fallbacks)+' fallbacks'));box.append(metrics);}if(d.judge_run_id)box.append(el('p','Rastreamento e custo no FinOps: '+d.judge_run_id,'registry-hint'));for(const c of d.results){const row=el('div',undefined,'eval-case');const head=el('div',undefined,'finops-card-heading');head.append(el('strong',(c.name||c.case_id)+' · '+pct(c.score)+(c.missing?' · resultado ausente':'')),badge(c.passed));row.append(head);for(const r of c.rules){const line=el('div',undefined,'finops-stat');line.append(el('span',kinds[r.kind]+' · peso '+r.weight+(r.required?' · obrigatório':'')+(r.reason?' · '+(reasons[r.reason]||r.reason):'')+(r.metric!=null?' · '+pct(r.metric)+' · K='+r.k:'')),badge(r.passed));row.append(line);}if(c.retrieval){const r=c.retrieval,detail=el('details',undefined,'finops-details');detail.append(el('summary','Recuperação · '+modes[r.mode]+' · '+r.hits.length+' trechos'+(r.fallback?' · fallback: '+r.fallback:'')));for(const [i,h] of r.hits.entries())detail.append(el('p','#'+(i+1)+' · '+h.citation+' · fonte '+h.source_id+' · revisão '+h.revision,'eval-input-preview'));row.append(detail);}box.append(row);}});}
    all('[data-ev-tab]').forEach(b=>b.onclick=()=>{show(b.dataset.evTab);if(b.dataset.evTab==='gates')task(n=>loadGates(n));});
    $('[data-ev-refresh]').onclick=load;$('[data-ev-more]').onclick=()=>task(n=>refresh(n,true));
    $('[data-ev-new]').onclick=()=>task(async n=>{const catalog=await request(base()+'/rag/sources');if(valid(n)){ragCatalog=catalog;edit(null);}});$('[data-ev-cancel]').onclick=()=>{$('[data-ev-editor]').hidden=true;editor=null;cases=[];};
    $('[data-ev-add-case]').onclick=()=>{if(cases.length<50){cases.push(newCase());renderCases();}};
    $('[data-ev-save]').onclick=()=>{const payload={title:$('#ev-title').value.trim(),spec:{threshold:Number($('#ev-threshold').value),cases:structuredClone(cases)},expected_revision:editor?.revision??null};const target=editor?'/datasets/'+encodeURIComponent(editor.dataset_id):'/datasets';task(async n=>{await request(base()+target,payload);if(valid(n)){$('[data-ev-editor]').hidden=true;editor=null;await refresh(n);}},'Salvando versão…');};
    $('[data-ev-start]').onclick=()=>show('execute');$('#ev-run-dataset').onchange=chooseDataset;$('#ev-run-version').onchange=()=>task(chooseVersion);
    $('[data-ev-run]').onclick=()=>{if(!selected||selected.dataset_id!==$('#ev-run-dataset').value||selected.revision!==Number($('#ev-run-version').value))return;const outputs={};const lines=e=>e.value.split('\n').map(x=>x.trim()).filter(Boolean);for(const c of all('[data-ev-outputs] [data-case-id]'))if(c.querySelector('[data-ev-include]')?.checked)outputs[c.dataset.caseId]={text:c.querySelector('[data-ev-text]').value,references:lines(c.querySelector('[data-ev-refs]')),tools:lines(c.querySelector('[data-ev-tools]'))};const payload={dataset_id:selected.dataset_id,revision:selected.revision,label:$('#ev-run-label').value.trim(),outputs};const ragMode=$('#ev-rag-mode')?.value;if(ragMode){if(ragMode!=='lexical'&&!confirm('Autorizar consultas de embeddings OpenAI para avaliar a recuperação '+modes[ragMode]+'? Pode gerar cobrança pelo FinOps.'))return;payload.rag_mode=ragMode;}if(selected.spec.cases.some(c=>c.rules.some(r=>r.kind==='llm_judge'))){if(!judgeInfo?.available)return;if(!confirm('Enviar os casos e respostas selecionados à OpenAI ('+judgeInfo.model+') para julgamento? Pode gerar cobrança. O FinOps aplica o orçamento vigente, se configurado.'))return;payload.judge_model=judgeInfo.model;}task(async n=>{const run=await request(base()+'/runs',payload);if(valid(n)){selected=null;$('[data-ev-outputs]').replaceChildren();$('[data-ev-run]').disabled=true;$('#ev-run-label').value='';$('#ev-run-dataset').value='';await refresh(n);show('overview');status('Avaliação concluída · '+pct(run.score));}},payload.judge_model?'Avaliando com IA…':payload.rag_mode?'Consultando o Knowledge Engine…':'Avaliando localmente…');};
    $('[data-ev-compare]').onclick=()=>{const a=$('#ev-baseline').value,b=$('#ev-candidate').value;if(!a||!b||a===b){status('Selecione duas execuções diferentes.',true);return;}task(async n=>{const d=await request(base()+'/compare?baseline='+encodeURIComponent(a)+'&candidate='+encodeURIComponent(b));if(!valid(n))return;const box=$('[data-ev-comparison]');box.replaceChildren(el('h3','Variação: '+(d.delta>0?'+':'')+(d.delta/100).toLocaleString('pt-BR')+' p.p.'),el('p',count(d.regressions)+' regressões de aprovação · '+count(d.improvements)+' melhorias de aprovação'));if(d.rag_baseline)box.append(el('p','RAG: '+modes[d.rag_baseline]+' → '+modes[d.rag_candidate]+(d.index_changed?' · Atenção: índice alterado entre execuções.':' · Mesmos metadados do índice.'),'finops-notice'));for(const m of d.rag_metrics||[]){const line=el('div',undefined,'finops-stat');line.append(el('span',kinds[m.kind]+' · K='+m.k+' · '+pct(m.before)+' → '+pct(m.after)),el('strong',m.delta==null?'Sem comparação':(m.delta>0?'+':'')+(m.delta/100).toLocaleString('pt-BR')+' p.p.'));box.append(line);}for(const c of d.changes){const line=el('div',undefined,'finops-stat');line.append(el('span',(c.name||c.case_id)+' · '+(c.delta/100).toLocaleString('pt-BR')+' p.p.'),badge(c.after));box.append(line);}});};
    const gateLabels={min_score:'Pontuação mínima (%)',min_pass_rate:'Casos aprovados (%)',tolerance:'Tolerância por caso (p.p.)',block_required:'Bloquear falha em critério obrigatório',block_regressions:'Bloquear regressões',block_index_change:'Bloquear alteração no índice RAG',block_fallback:'Bloquear fallback de recuperação',review_judge:'Exigir revisão quando houver julgamento por IA'};
    const gateReasons={score_below_minimum:'Pontuação inferior ao mínimo',pass_rate_below_minimum:'Taxa de aprovação abaixo do mínimo',required_failed:'Critério obrigatório não atendido',missing_output:'Resultado ausente',regression:'Regressão detectada',index_changed:'Índice de conhecimento alterado',retrieval_fallback:'Fallback de recuperação',retrieval_mode_changed:'Modo de recuperação diferente',probabilistic_judge:'Julgamento probabilístico'};
    const outcomeLabels={approved:'Aprovado',review:'Revisão necessária',blocked:'Bloqueado'};
    function gateBadge(outcome){return el('span',outcomeLabels[outcome],'finops-badge '+({approved:'reconciled',review:'pending',blocked:'unknown'}[outcome]));}
    function updateGateCandidates(){
      const g=gateData?.gates.find(g=>g.id===$('#ev-gate-select').value),picker=$('#ev-gate-candidate'),previous=picker.value;
      const ref=g&&runs.find(r=>r.id===g.baseline);
      const eligible=g?runs.filter(r=>r.id!==g.baseline&&r.dataset_id===g.dataset_id&&r.revision===g.dataset_revision&&(!ref||r.judge_model===ref.judge_model)):[];
      picker.replaceChildren(...select([['','Selecione a candidata'],...eligible.map(r=>[r.id,r.label+' · '+pct(r.score)])]).children);if(eligible.some(r=>r.id===previous))picker.value=previous;
      $('[data-ev-gate-run]').disabled=!g||!eligible.length;
    }
    function editGate(g){
      gateEditor=g;$('#ev-gate-name').value=g?.title||'';$('[data-ev-gate-title]').textContent=g?'Editar política · revisão '+g.revision:'Nova política';
      const eligible=g?runs.filter(r=>r.dataset_id===g.dataset_id&&r.revision===g.dataset_revision):runs;
      const options=[['','Selecione a referência'],...eligible.map(r=>[r.id,r.label+' · '+r.title+' v'+r.revision])];
      if(g&&!eligible.some(r=>r.id===g.baseline))options.push([g.baseline,'Referência atual · '+g.baseline]);
      $('#ev-gate-baseline').replaceChildren(...select(options,g?.baseline||'').children);
      const box=$('[data-ev-gate-fields]');box.replaceChildren();
      const policy=g?.policy||gateData.defaults,grid=el('div',undefined,'finops-form-grid finops-three');
      for(const [key,value] of Object.entries(policy)){
        const control=el('input');control.dataset.gatePolicy=key;
        if(typeof value==='boolean'){control.type='checkbox';control.checked=value;const label=el('label',undefined,'eval-required');label.append(control,el('span',gateLabels[key]));box.append(label);}
        else{control.type='number';control.min=0;control.max=100;control.step='0.01';control.value=String(value/100);grid.append(field(gateLabels[key],control));}
      }
      box.prepend(grid);box.append(el('p','Opções de bloqueio desmarcadas encaminham a ocorrência para revisão, não aprovação automática. Resultados ausentes sempre bloqueiam.','registry-hint'));
      $('[data-ev-gate-editor]').hidden=false;
    }
    function displayGateDecision(d){
      const box=$('[data-ev-gate-result]');box.replaceChildren();
      const card=el('div',undefined,'eval-case'),head=el('div',undefined,'finops-card-heading');head.append(el('h3',d.gate_title+' · revisão '+d.gate_revision),gateBadge(d.outcome));card.append(head,el('p',d.candidate_label+' × '+d.baseline_label,'registry-hint'));
      const metrics=el('div',undefined,'finops-kpis');metrics.append(kpi('Pontuação',pct(d.score),'Mínimo '+pct(d.policy.min_score)),kpi('Casos aprovados',pct(d.pass_rate),'Mínimo '+pct(d.policy.min_pass_rate)),kpi('Regressões',count(d.regressions),'Critérios obrigatórios falhos: '+count(d.required_failures)),kpi('Casos ausentes',count(d.missing_cases),'Fallbacks: '+count(d.fallback_cases)));card.append(metrics);
      if(d.runtime)card.append(el('p','Origem: '+(d.runtime.target==='agentflow'?'AgentFlow':'Builder')+' · execução '+d.runtime.run_id+(d.runtime.node_id?' · nó '+d.runtime.node_id:'')+' · vínculo v'+d.runtime.binding_revision,'registry-hint'));
      if(!d.reasons.length)card.append(el('p','Todos os critérios da política foram atendidos.','registry-hint'));
      for(const r of d.reasons){const line=el('div',undefined,'finops-stat');line.append(el('span',gateReasons[r.code]||r.code),gateBadge(r.severity));card.append(line);}
      card.append(el('small','Decisão registrada em '+new Date(d.created_at).toLocaleString('pt-BR')+' · administrador #'+d.actor,'registry-hint'),btn('Exportar decisão JSON',()=>{if(pid!==activeProjectContext().projectId)return;const url=URL.createObjectURL(new Blob([JSON.stringify(d,null,2)],{type:'application/json'}));const a=el('a');a.href=url;a.download='okestre-quality-gate-'+d.id+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}));
      box.append(card);
    }
    function renderRuntimeBindings(data){
      const box=$('[data-ev-runtime-bindings]');box.replaceChildren();
      for(const b of data.bindings){
        const card=el('div',undefined,'eval-case'),head=el('div',undefined,'finops-card-heading'),title=b.target==='agentflow'?'AgentFlow':'Builder';
        const current=gateData.gates.find(g=>g.id===b.gate_id),stale=b.gate_id&&(!current||current.revision!==b.gate_revision);
        head.append(el('h3',title),el('span',stale?'Revinculação necessária':b.gate_id?'Ativo · v'+b.gate_revision:'Desativado','finops-badge '+(stale?'unknown':b.gate_id?'reconciled':'pending')));card.append(head);
        const opts=[['','Desativado'],...gateData.gates.map(g=>[g.id,g.title+' · v'+g.revision])];if(b.gate_id&&!current)opts.push([b.gate_id,'Política indisponível']);
        const picker=select(opts,b.gate_id||'');picker.id='ev-runtime-'+b.target;
        const node=input(b.node_id||'',64);node.id='ev-runtime-node-'+b.target;
        card.append(field('Quality Gate — '+title,picker));
        if(b.target==='agentflow')card.append(field('ID do nó (vazio = todas as etapas IA)',node),el('p','Se o nó não existir no fluxo ativo, a execução será impedida. O vínculo é avaliado quando o nó for executado.','registry-hint'));
        else card.append(el('p','Valida a resposta final da IA após as operações do editor. Não certifica a interface, código ou artefato visual.','registry-hint'));
        const save=btn('Salvar vínculo',()=>{const gate=gateData.gates.find(g=>g.id===picker.value);if(picker.value&&!gate){status('Selecione uma política disponível.',true);return;}if(!confirm(gate?'Vincular esta política às próximas execuções de '+title+'?':'Desativar o Quality Gate de '+title+'?'))return;task(async n=>{await request(base()+'/runtime/'+b.target,{gate_id:gate?.id??null,gate_revision:gate?.revision??null,node_id:gate&&b.target==='agentflow'?node.value.trim()||null:null,expected_revision:b.revision});if(valid(n))await loadGates(n);},'Salvando vínculo…');},'btn btn-primary');save.dataset.evRuntimeSave=b.target;card.append(save);box.append(card);
      }
    }
    async function loadGates(n,more=false){
      const d=await request(base()+'/gates?offset='+String(more?gateOffset:0));if(!valid(n))return;const bindings=await request(base()+'/runtime');if(!valid(n))return;gateData=d;renderRuntimeBindings(bindings);gateDecisions=more?[...gateDecisions,...d.decisions]:d.decisions;gateOffset=d.next_offset;
      $('[data-ev-gate-kpis]').replaceChildren(kpi('Políticas',count(d.gates.length),'Configurações registradas'),kpi('Aprovadas',count(d.summary.approved),'Decisões'),kpi('Em revisão',count(d.summary.review),'Decisões'),kpi('Bloqueadas',count(d.summary.blocked),'Decisões'));
      const list=$('[data-ev-gate-list]');list.replaceChildren();
      for(const g of d.gates){const row=el('tr'),action=td();action.append(btn('Editar',()=>editGate(g)));row.append(td(g.title),td('v'+g.revision),td(pct(g.policy.min_score)),action);list.append(row);}
      if(!d.gates.length)empty(list,4,'Nenhuma política cadastrada.');
      const picker=$('#ev-gate-select'),previous=picker.value;picker.replaceChildren(...select([['','Selecione uma política'],...d.gates.map(g=>[g.id,g.title+' · v'+g.revision])]).children);if(d.gates.some(g=>g.id===previous))picker.value=previous;updateGateCandidates();
      const history=$('[data-ev-gate-history]');history.replaceChildren();for(const d of gateDecisions){const row=el('tr'),decision=td(),action=td();decision.append(gateBadge(d.outcome));action.append(btn('Detalhes',()=>displayGateDecision(d)));row.append(td(d.gate_title+' · v'+d.gate_revision),td(d.candidate_label),decision,td(pct(d.score)),action);history.append(row);}
      if(!gateDecisions.length)empty(history,5,'Nenhuma decisão registrada.');
      $('[data-ev-gate-more]').hidden=gateOffset==null;
    }
    $('[data-ev-gate-new]').onclick=()=>{if(gateData&&!busy)editGate(null);};
    $('[data-ev-gate-cancel]').onclick=()=>{$('[data-ev-gate-editor]').hidden=true;gateEditor=null;};
    $('#ev-gate-select').onchange=updateGateCandidates;
    $('[data-ev-gate-more]').onclick=()=>task(n=>loadGates(n,true));
    $('[data-ev-gate-save]').onclick=()=>{const policy={};for(const e of all('[data-gate-policy]')){const value=e.type==='checkbox'?e.checked:Math.round(Number(e.value)*100);if(e.type!=='checkbox'&&(e.value===''||!e.checkValidity())){status('Informe percentuais válidos.',true);return;}policy[e.dataset.gatePolicy]=value;}const body={title:$('#ev-gate-name').value.trim(),baseline:$('#ev-gate-baseline').value,policy,expected_revision:gateEditor?.revision??null},path='/gates'+(gateEditor?'/'+encodeURIComponent(gateEditor.id):'');task(async n=>{await request(base()+path,body);if(valid(n)){gateEditor=null;$('[data-ev-gate-editor]').hidden=true;await loadGates(n);}},'Salvando política…');};
    $('[data-ev-gate-run]').onclick=()=>{const g=gateData?.gates.find(g=>g.id===$('#ev-gate-select').value),candidate=$('#ev-gate-candidate').value;if(!g||!candidate){status('Selecione política e candidata.',true);return;}task(async n=>{const d=await request(base()+'/gates/'+encodeURIComponent(g.id)+'/decisions',{candidate,expected_revision:g.revision});if(valid(n)){await loadGates(n);if(valid(n))displayGateDecision(d);}},'Verificando qualidade…');};
    function renderBenchmark(d){
      benchmarkReport=d;const box=$('[data-ev-bench-result]');box.replaceChildren();$('[data-ev-bench-export]').hidden=false;
      const ref=d.runs[0],byId=new Map(d.comparisons.map(c=>[c.run_id,c]));
      box.append(el('p',d.dataset_title+' · v'+d.revision+' · tolerância '+pct(d.tolerance).replace('%',' p.p.'),'registry-hint'));
      const wrap=el('div',undefined,'finops-table-wrap'),table=el('table',undefined,'finops-table'),thead=el('thead'),header=el('tr'),body=el('tbody');
      for(const t of ['Execução','Qualidade','Variação','Regressões','Duração','Tokens do juiz','Custo do juiz (R$)'])header.append(el('th',t));thead.append(header);table.append(thead,body);wrap.append(table);box.append(wrap);
      for(const r of d.runs){const c=byId.get(r.id),row=el('tr'),name=td(),quality=td(),cost=td();name.append(el('strong',r.label),el('small',c?'Candidata':'Referência'));quality.append(el('strong',pct(r.score)),badge(r.passed));cost.append(el('strong',moneyBRL(r.judge_cost_brl_micro)),el('small',({estimated:'Estimado',reconciled:'Reconciliado',unknown:'Não conhecido',not_called:'Sem julgamento'})[r.judge_cost_status]));row.append(name,quality,td(c?(c.delta/100).toLocaleString('pt-BR')+' p.p.':'—'),td(c?count(c.regressions):'—'),td(r.duration_ms==null?'—':(r.duration_ms/1000).toLocaleString('pt-BR',{maximumFractionDigits:3})+' s'),td(r.judge_tokens==null?'—':count(r.judge_tokens)),cost);body.append(row);}
      box.append(el('p',d.fx?'Referência cambial vigente: '+moneyBRL(d.fx.brl_per_usd)+' por dólar. Valores de julgamento podem mudar com reconciliação/câmbio.':'Configure o câmbio no FinOps para exibir custos em reais.','registry-hint'));
      const warningLabels={index_changed:'Índice alterado entre execuções',probabilistic_judge:'Julgamento probabilístico',retrieval_mode_changed:'Modo de recuperação diferente',retrieval_fallback:'Fallback de recuperação'};
      for(const c of d.comparisons){const run=d.runs.find(r=>r.id===c.run_id),card=el('div',undefined,'eval-case'),head=el('div',undefined,'finops-card-heading');head.append(el('h3',run.label+' × '+ref.label),el('span',count(c.regressions)+' regressões','finops-badge '+(c.regressions?'unknown':'reconciled')));card.append(head,el('p',count(c.approval_losses)+' perdas de aprovação · '+count(c.required_losses)+' perdas de critérios obrigatórios · '+count(c.score_improvements)+' melhorias de pontuação','registry-hint'));if(c.warnings.length)card.append(el('p',c.warnings.map(w=>warningLabels[w]||w).join(' · '),'finops-notice'));
        for(const m of c.paired_rag_metrics){const line=el('div',undefined,'finops-stat');line.append(el('span',kinds[m.kind]+' · K='+m.k+' · '+pct(m.before)+' → '+pct(m.after)),el('strong',count(m.paired)+' pares ('+m.before_count+'/'+m.after_count+' observações)'));card.append(line);}
        const details=el('details',undefined,'finops-details');details.append(el('summary','Casos e critérios alterados'));
        for(const x of c.changes){const line=el('div',undefined,'finops-stat');line.append(el('span',x.name+' · '+pct(x.before)+' → '+pct(x.after)),el('strong',x.regression?'Regressão':(x.delta/100).toLocaleString('pt-BR')+' p.p.'));details.append(line);for(const q of x.rule_changes)details.append(el('p',kinds[q.kind]+' · '+(q.required?'Obrigatório · ':'')+(q.before?'Aprovado → Reprovado':'Reprovado → Aprovado'),'registry-hint'));}
        card.append(details);box.append(card);
      }
    }
    $('[data-ev-benchmark]').onclick=()=>{const baseline=$('#ev-baseline').value,candidates=Array.from($('#ev-bench-candidates').selectedOptions,o=>o.value),raw=$('#ev-bench-tolerance').value,tolerance=Math.round(Number(raw)*100);if(!baseline||!candidates.length||candidates.length>9||raw===''||!Number.isInteger(tolerance)||tolerance<0||tolerance>10000){status('Selecione a referência, de 1 a 9 candidatas e uma tolerância válida.',true);return;}task(async n=>{benchmarkReport=null;$('[data-ev-bench-result]').replaceChildren();$('[data-ev-bench-export]').hidden=true;const d=await request(base()+'/benchmark',{baseline,candidates,tolerance});if(valid(n))renderBenchmark(d);},'Comparando execuções registradas…');};
    $('[data-ev-bench-export]').onclick=()=>{if(!benchmarkReport||pid!==activeProjectContext().projectId)return;const url=URL.createObjectURL(new Blob([JSON.stringify(benchmarkReport,null,2)],{type:'application/json'}));const a=el('a');a.href=url;a.download='okestre-benchmark-'+benchmarkReport.baseline+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
    $('[data-ev-export]').onclick=()=>{if(!report||pid!==activeProjectContext().projectId)return;const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));const a=el('a');a.href=url;a.download='okestre-eval-'+report.id+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
    window.addEventListener('gitide:active-project-changed',()=>{controller?.abort();seq++;busy=false;pid='';reset();if(panel.classList.contains('is-active'))load();});
    window.okestreEvals={load};
  }

  function mountFinOps(panel) {
    panel.innerHTML="\n<div class=\"registry-studio finops-dashboard\">\n  <header class=\"finops-toolbar\">\n    <div class=\"finops-title\"><span class=\"finops-eyebrow\">GESTÃO FINANCEIRA DE IA</span><strong data-fin-project></strong><small>Custos e orçamento por projeto · BRL</small></div>\n    <div class=\"finops-toolbar-actions\"><label class=\"finops-field\"><span>Competência (UTC)</span><input id=\"fin-period\" type=\"month\"></label><button type=\"button\" class=\"btn btn-secondary\" data-fin-refresh>Atualizar</button></div>\n  </header>\n  <nav class=\"finops-tabs\" aria-label=\"Seções do FinOps\">\n    <button type=\"button\" data-fin-tab=\"overview\" aria-pressed=\"true\">Visão geral</button>\n    <button type=\"button\" data-fin-tab=\"transactions\" aria-pressed=\"false\">Transações</button>\n    <button type=\"button\" data-fin-tab=\"budget\" aria-pressed=\"false\">Orçamento e câmbio</button>\n    <button type=\"button\" data-fin-tab=\"rates\" aria-pressed=\"false\">Tarifas</button>\n    <button type=\"button\" data-fin-tab=\"provider\" aria-pressed=\"false\">Conferência</button>\n  </nav>\n  <div class=\"finops-notice\" data-fin-fx-banner><span data-fin-fx-note>Carregando referência cambial…</span><button class=\"btn btn-secondary\" type=\"button\" data-fin-fx-open>Configurar câmbio</button></div>\n  <div class=\"finops-status\" role=\"status\" data-fin-status></div>\n  <div class=\"finops-kpis\" data-fin-summary aria-label=\"Indicadores financeiros\"></div>\n  <section data-fin-section=\"overview\" class=\"finops-section\">\n    <div class=\"finops-overview-grid\">\n      <article class=\"registry-editor finops-card\"><div class=\"finops-card-heading\"><div><h3>Consumo do orçamento</h3><p>Limite vigente · valores conhecidos e reservas</p></div><button class=\"btn btn-secondary\" type=\"button\" data-fin-budget-open>Gerenciar</button></div><div data-fin-budget-chart></div></article>\n      <article class=\"registry-editor finops-card\"><div class=\"finops-card-heading\"><div><h3>Distribuição de custos</h3><p>Valores contabilizados na competência</p></div></div><div data-fin-distribution></div></article>\n    </div>\n    <article class=\"registry-editor finops-card\"><div class=\"finops-card-heading\"><div><h3>Evolução diária</h3><p>Custos conhecidos por dia de admissão da chamada (UTC)</p></div><div class=\"finops-legend\"><span><i class=\"finops-inference\"></i>Inferência</span><span><i class=\"finops-embedding\"></i>Embeddings</span></div></div><div data-fin-daily></div></article>\n    <div class=\"finops-overview-grid\">\n      <article class=\"registry-editor finops-card\"><div class=\"finops-card-heading\"><div><h3>Custos por operação</h3><p>Chamadas e tokens observados</p></div></div><div data-fin-operations></div></article>\n      <article class=\"registry-editor finops-card\"><div class=\"finops-card-heading\"><div><h3>Codex · assinatura</h3><p>Observações de uso, sem cobrança pela API</p></div></div><div data-fin-codex></div></article>\n    </div>\n  </section>\n  <section data-fin-section=\"transactions\" class=\"finops-section\" hidden>\n    <article class=\"registry-editor finops-card\">\n      <div class=\"finops-card-heading\"><div><h3>Histórico financeiro</h3><p data-fin-count>Registros da competência</p></div><div class=\"finops-filters\"><label class=\"finops-field\"><span>Categoria</span><select id=\"fin-filter-kind\"><option value=\"\">Todas</option><option value=\"inference\">Inferência</option><option value=\"embedding\">Embeddings</option></select></label><label class=\"finops-field\"><span>Situação</span><select id=\"fin-filter-status\"><option value=\"\">Todas</option><option value=\"estimated\">Estimado</option><option value=\"reconciled\">Reconciliado</option><option value=\"pending\">Pendente</option><option value=\"unknown\">Desconhecido</option></select></label></div></div>\n      <div class=\"finops-table-wrap\"><table class=\"finops-table\"><thead><tr><th>Data / operação</th><th>Modelo / categoria</th><th>Situação</th><th>Tokens</th><th class=\"finops-numeric\">Custo</th><th class=\"finops-numeric\">Reserva</th><th>Ações</th></tr></thead><tbody data-fin-entries></tbody></table></div>\n      <div class=\"finops-card-heading\"><p class=\"registry-hint\">Custos estimados não equivalem à fatura. Reservas pendentes só podem ser reconciliadas após 24 horas e conferência externa.</p><button type=\"button\" class=\"btn btn-secondary\" data-fin-next hidden>Carregar mais</button></div>\n      <section class=\"finops-inline-editor\" data-fin-reconcile-box hidden><div class=\"finops-card-heading\"><h3>Reconciliar transação</h3><button type=\"button\" class=\"btn btn-secondary\" data-fin-reconcile-cancel>Cancelar</button></div><p data-fin-reconcile-description></p><label class=\"finops-field\"><span>Valor conferido (R$)</span><input id=\"fin-reconcile-value\" inputmode=\"decimal\"></label><div class=\"registry-actions\"><button type=\"button\" class=\"btn btn-primary\" data-fin-reconcile-save>Confirmar reconciliação</button></div></section>\n    </article>\n  </section>\n  <section data-fin-section=\"budget\" class=\"finops-section\" hidden>\n    <article class=\"registry-editor finops-card\"><div class=\"finops-card-heading\"><div><h3>Referência cambial</h3><p>Conversão em reais para todo o painel</p></div></div><div class=\"finops-form-grid\"><label class=\"finops-field\"><span>Reais por 1 dólar (R$)</span><input id=\"fin-fx\" inputmode=\"decimal\" placeholder=\"Informe a taxa de referência\"></label><div class=\"finops-field\"><span>Última atualização</span><strong data-fin-fx-date>—</strong></div></div><p class=\"registry-hint\">Use a cotação de referência adotada pela sua empresa. Não é uma cotação automática. A alteração recalcula a visualização do histórico e o equivalente em reais dos limites existentes; os valores originais e o limite efetivo do provedor não são reescritos. Reaplique o orçamento se desejar manter o mesmo limite nominal em reais.</p><div class=\"registry-actions\"><button type=\"button\" class=\"btn btn-primary\" data-fin-fx-save>Salvar referência</button></div></article>\n    <article class=\"registry-editor finops-card\"><div class=\"finops-card-heading\"><div><h3>Orçamento mensal</h3><p>Política vigente do projeto, em reais na referência atual</p></div></div><div class=\"finops-form-grid finops-three\"><label class=\"finops-field\"><span>Limite mensal (R$)</span><input id=\"fin-limit\" inputmode=\"decimal\" data-fin-money></label><label class=\"finops-field\"><span>Reserva por inferência (R$)</span><input id=\"fin-inference\" inputmode=\"decimal\" data-fin-money></label><label class=\"finops-field\"><span>Reserva por embedding (R$)</span><input id=\"fin-embedding\" inputmode=\"decimal\" data-fin-money></label></div><p class=\"registry-hint\">Limite zero desativa o bloqueio. A reserva é uma margem por chamada, não um teto de cobrança. Consumo desconhecido bloqueia novas chamadas quando o orçamento está ativo. Codex por assinatura não entra neste orçamento.</p><div class=\"registry-actions\"><button type=\"button\" class=\"btn btn-primary\" data-fin-policy data-fin-money>Salvar orçamento</button></div></article>\n  </section>\n  <section data-fin-section=\"rates\" class=\"finops-section\" hidden>\n    <article class=\"registry-editor finops-card\"><div class=\"finops-card-heading\"><div><h3>Tarifas por modelo</h3><p>Valores de referência em reais por milhão de tokens</p></div><button type=\"button\" class=\"btn btn-secondary\" data-fin-new-rate>Nova tarifa</button></div>\n      <div class=\"finops-table-wrap\"><table class=\"finops-table\"><thead><tr><th>Modelo</th><th>Categoria</th><th class=\"finops-numeric\">Entrada</th><th class=\"finops-numeric\">Saída</th><th class=\"finops-numeric\">Cache</th><th>Ações</th></tr></thead><tbody data-fin-rates></tbody></table></div>\n      <div class=\"finops-inline-editor\"><h3 data-fin-rate-heading>Cadastrar tarifa</h3><div class=\"finops-form-grid\"><label class=\"finops-field\"><span>ID exato do modelo</span><input id=\"fin-model\" maxlength=\"120\" placeholder=\"ID do modelo configurado\"></label><label class=\"finops-field\"><span>Categoria</span><select id=\"fin-kind\"><option value=\"inference\">Inferência</option><option value=\"embedding\">Embeddings</option></select></label></div>\n      <div class=\"finops-form-grid finops-three\"><label class=\"finops-field\"><span>Entrada (R$ / 1 milhão)</span><input id=\"fin-input\" inputmode=\"decimal\" data-fin-money></label><label class=\"finops-field\"><span>Saída (R$ / 1 milhão)</span><input id=\"fin-output\" inputmode=\"decimal\" data-fin-money></label><label class=\"finops-field\"><span>Cache (R$ / 1 milhão, opcional)</span><input id=\"fin-cached\" inputmode=\"decimal\" data-fin-money placeholder=\"Sem tarifa diferenciada\"></label></div><p class=\"registry-hint\">Confira as tarifas do seu provedor. Alterações valem para novas reservas; o histórico mantém as tarifas originais. Não inclui impostos ou spread cambial.</p><div class=\"registry-actions\"><button type=\"button\" class=\"btn btn-primary\" data-fin-rate data-fin-money>Salvar tarifa</button></div></div>\n      <details class=\"finops-details\"><summary>Importar tarifas JSON em lote</summary><p class=\"registry-hint\">Formato em reais: {\"version\":1,\"currency\":\"BRL\",\"rates\":[{\"model\":\"ID\",\"kind\":\"inference\",\"input\":10,\"output\":40,\"cached_input\":2.5}]}. Valores ilustrativos. Arquivos antigos sem moeda mantêm a moeda original do provedor.</p><div class=\"finops-form-grid\"><label class=\"finops-field\"><span>Arquivo JSON (até 512 KiB)</span><input id=\"fin-rate-file\" type=\"file\" accept=\".json,application/json\"></label><div class=\"registry-actions\"><button type=\"button\" class=\"btn btn-secondary\" data-fin-import-rates>Importar tarifas</button></div></div></details>\n    </article>\n  </section>\n  <section data-fin-section=\"provider\" class=\"finops-section\" hidden>\n    <article class=\"registry-editor finops-card\"><div class=\"finops-card-heading\"><div><h3>Conferência com o provedor</h3><p>Comparação informativa de custos, sem alterar transações ou reservas</p></div></div><div data-fin-provider-costs></div>\n      <div class=\"finops-inline-editor\"><label class=\"finops-field\"><span>ID do projeto OpenAI</span><input id=\"fin-provider-project\" placeholder=\"proj_...\" maxlength=\"105\"></label>\n      <details class=\"finops-details\" data-fin-sync><summary>Sincronizar diretamente com a OpenAI</summary><p class=\"registry-hint\">Consulta de leitura dos dias UTC encerrados. A chave administrativa temporária não é salva e nenhuma inferência é executada.</p><label class=\"finops-field\"><span>Chave administrativa da organização</span><input id=\"fin-admin-key\" type=\"password\" autocomplete=\"off\" spellcheck=\"false\" maxlength=\"521\"></label><div class=\"registry-actions\"><button type=\"button\" class=\"btn btn-primary\" data-fin-sync-costs>Consultar custos na OpenAI</button></div></details>\n      <details class=\"finops-details\"><summary>Importar custos por arquivo JSON</summary><p class=\"registry-hint\">Resposta completa da Costs API, filtrada e agrupada pelo projeto OpenAI, na competência selecionada. A moeda original é preservada e a visualização usa a referência em reais.</p><label class=\"finops-field\"><span>Resposta JSON (até 512 KiB)</span><input id=\"fin-cost-file\" type=\"file\" accept=\".json,application/json\"></label><div class=\"registry-actions\"><button type=\"button\" class=\"btn btn-secondary\" data-fin-import-costs>Importar custos</button></div></details></div>\n    </article>\n  </section>\n</div>";

    const $=s=>panel.querySelector(s), all=s=>Array.from(panel.querySelectorAll(s));
    const el=(tag,t,cls)=>{const e=document.createElement(tag);if(t!==undefined)e.textContent=t;if(cls)e.className=cls;return e;};
    const month=()=>new Date().toISOString().slice(0,7);
    const count=n=>n==null?'—':Number(n).toLocaleString('pt-BR');
    const fmt=(n,d=2)=>Number(n).toLocaleString('pt-BR',{minimumFractionDigits:d,maximumFractionDigits:6});
    const moneyFmt=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL',minimumFractionDigits:2,maximumFractionDigits:6});
    const op={agent:'Agente',page:'Assistente contextual',workflow:'AgentFlow',completion:'Conclusão',builder:'Builder',knowledge:'Conhecimento'};
    const kinds={inference:'Inferência',embedding:'Embeddings'};
    const states={estimated:'Estimado',reconciled:'Reconciliado',pending:'Pendente',unknown:'Desconhecido'};
    let pid='',seq=0,offset=0,controller=null,busy=false,fx=null,reconcile=null;
    const base=()=>'/api/projects/'+encodeURIComponent(pid)+'/finops';
    const valid=n=>n===seq&&pid===activeProjectContext().projectId;
    const status=(t,error=false)=>{const box=$('[data-fin-status]');box.textContent=t;box.classList.toggle('is-error',error);};
    const money=n=>n==null||!fx?'—':moneyFmt.format(n*fx/1e12);
    const decimal=n=>n==null||!fx?'':fmt(n*fx/1e12);
    const parse=v=>{
      const raw=String(v).trim();
      if(!/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,6})?$/.test(raw))throw Error('Informe um valor positivo ou zero em formato brasileiro, com vírgula e até seis casas decimais.');
      const s=raw.replace(/\./g,'').replace(',','.');
      const [whole,part='']=s.split('.');
      const value=Number(whole)*1000000+Number(part.padEnd(6,'0'));
      if(!Number.isSafeInteger(value)||value<0||value>1e14)throw Error('Valor fora dos limites.');
      return value;
    };
    function showTab(name){
      all('[data-fin-tab]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.finTab===name)));
      all('[data-fin-section]').forEach(s=>s.hidden=s.dataset.finSection!==name);
      if(name!=='provider')$('#fin-admin-key').value='';
      if(name!=='transactions')closeReconcile();
    }
    function closeReconcile(){reconcile=null;$('[data-fin-reconcile-box]').hidden=true;$('#fin-reconcile-value').value='';}
    function clearRate(){$('#fin-model').value='';$('#fin-model').readOnly=false;$('#fin-kind').disabled=false;$('#fin-kind').value='inference';$('#fin-input').value='';$('#fin-output').value=fx?'0,00':'';$('#fin-cached').value='';$('[data-fin-rate-heading]').textContent='Cadastrar tarifa';kindChanged();}
    function kindChanged(){const embed=$('#fin-kind').value==='embedding';$('#fin-output').disabled=!fx||embed;$('#fin-cached').disabled=!fx||embed;if(embed){$('#fin-output').value=fx?'0,00':'';$('#fin-cached').value='';}}
    function reset(){offset=0;fx=null;closeReconcile();$('[data-fin-fx-note]').textContent='Carregando referência cambial…';$('#fin-limit').value='';$('#fin-inference').value='';$('#fin-embedding').value='';$('#fin-fx').value='';$('[data-fin-fx-date]').textContent='—';clearRate();for(const sel of ['[data-fin-summary]','[data-fin-rates]','[data-fin-provider-costs]','[data-fin-entries]','[data-fin-budget-chart]','[data-fin-distribution]','[data-fin-daily]','[data-fin-operations]','[data-fin-codex]'])$(sel).replaceChildren();$('[data-fin-next]').hidden=true;all('[data-fin-money]').forEach(e=>{e.disabled=true;});}
    async function request(path,body){const response=await fetch(path,{method:body===undefined?'GET':'POST',headers:promptRequestHeaders(body!==undefined),signal:controller.signal,cache:'no-store',...(body===undefined?{}:{body:JSON.stringify(body)})});const data=await response.json();if(!response.ok)throw Error(typeof data.detail==='string'?data.detail:'Falha HTTP '+response.status);return data;}
    function requireFx(){if(!fx)throw Error('Configure a referência cambial antes de editar valores em reais.');return fx;}
    function empty(box,msg){box.append(el('p',msg,'finops-empty'));}
    function kpi(label,value,sub,cls){const c=el('article',undefined,'finops-kpi'+(cls?' '+cls:''));c.append(el('span',label,'finops-kpi-label'),el('strong',value,'finops-kpi-value'),el('small',sub));return c;}
    function track(value,max,cls){const t=el('div',undefined,'finops-track'),b=el('span',undefined,cls||'finops-inference');b.style.width=(max>0?Math.max(0,Math.min(100,value/max*100)):0)+'%';t.append(b);return t;}
    function stat(label,val){const row=el('div',undefined,'finops-stat');row.append(el('span',label),el('strong',val));return row;}
    function renderOverview(data){
      const s=data.summary,p=data.policy,total=s.inference+s.embedding,used=total+s.held,limit=p.monthly_limit;
      const summary=$('[data-fin-summary]');summary.replaceChildren(
        kpi('Custo contabilizado',money(total),count(s.requests)+' chamadas registradas'),
        kpi('Saldo disponível',limit?money(data.available):'Sem limite',limit?'Orçamento vigente':'Bloqueio desativado',data.over_budget?'finops-danger':''),
        kpi('Reservas em aberto',money(s.held),count(s.pending)+' pendentes · '+count(s.unknown)+' desconhecidas'),
        kpi('Custo do provedor',money(data.provider_costs?.amount),data.provider_costs?'Cobertura importada / consultada':'Nenhuma conferência'));
      const budget=$('[data-fin-budget-chart]');budget.replaceChildren();
      budget.append(el('strong',limit?money(used)+' / '+money(limit):money(used),'finops-big-number'));
      if(limit){
        const pct=used/limit*100;
        budget.append(track(used,limit,data.over_budget?'finops-over':'finops-inference'),stat('Comprometido',fmt(pct,0)+'%'),stat('Saldo',money(data.available)));
        if(data.over_budget)budget.append(el('p','Orçamento local excedido.','finops-alert'));
      }else budget.append(el('p','Nenhum limite ativo.','registry-hint'));
      if(s.unknown)budget.append(el('p','Há registros de consumo desconhecido.','finops-alert'));
      const distribution=$('[data-fin-distribution]');distribution.replaceChildren();
      for(const [name,value,cls] of [['Inferência',s.inference,'finops-inference'],['Embeddings',s.embedding,'finops-embedding']]){
        distribution.append(stat(name,money(value)),track(value,total,cls));
      }
      if(!total)empty(distribution,'Nenhum custo conhecido nesta competência.');
      const daily=$('[data-fin-daily]');daily.replaceChildren();
      if(!fx)empty(daily,'Defina a referência cambial para visualizar os valores.');
      else if(!data.daily.length)empty(daily,'Nenhuma chamada registrada nesta competência.');
      else{
        const rows=new Map(data.daily.map(x=>[x.day,x])),[year,m]=data.period.split('-').map(Number);
        const days=new Date(Date.UTC(year,m,0)).getUTCDate(),max=Math.max(1,...data.daily.map(x=>x.inference+x.embedding));
        const graph=el('div',undefined,'finops-chart');
        for(let day=1;day<=days;day++){
          const label=String(day).padStart(2,'0'),v=rows.get(data.period+'-'+label)||{inference:0,embedding:0,requests:0};
          const column=el('div',undefined,'finops-chart-column');
          const bars=el('div',undefined,'finops-bars');const a=el('span',undefined,'finops-inference'),b=el('span',undefined,'finops-embedding');
          a.style.height=v.inference/max*100+'%';b.style.height=v.embedding/max*100+'%';bars.append(a,b);
          const description=label+'/'+String(m).padStart(2,'0')+' · '+money(v.inference+v.embedding)+' · '+count(v.requests)+' chamadas';
          column.title=description;column.setAttribute('aria-label',description);column.append(bars,el('small',label));graph.append(column);
        }
        daily.append(el('small','Pico diário: '+money(Math.max(...data.daily.map(x=>x.inference+x.embedding))),'registry-hint'),graph);
      }
      const ops=$('[data-fin-operations]');ops.replaceChildren();
      for(const row of data.operations){const item=el('div',undefined,'finops-op-row');item.append(stat(op[row.operation]||row.operation,money(row.amount)),track(row.amount,total),el('small',count(row.requests)+' chamadas · '+count(row.total_tokens)+' tokens reportados'));ops.append(item);}
      if(!data.operations.length)empty(ops,'Sem operações contabilizadas.');
      const codex=$('[data-fin-codex]');codex.replaceChildren(kpi('Execuções registradas',count(data.codex.runs),count(data.codex.observed_runs)+' com contadores'));
      if(data.codex.latest_observation)codex.append(stat('Último contador de thread',count(data.codex.latest_observation.total_tokens)+' tokens'));
      codex.append(el('p','Codex: os contadores de thread não são somados aos tokens faturados da API.','registry-hint'));
    }
    function emptyRow(table,cols,msg){const tr=el('tr'),td=el('td',msg,'finops-empty');td.colSpan=cols;tr.append(td);table.append(tr);}
    function td(text,cls){return el('td',text,cls);}
    function renderRates(data){
      const rates=$('[data-fin-rates]');rates.replaceChildren();
      for(const r of data.rates){
        const tr=el('tr'),action=td(),b=el('button','Editar','btn btn-secondary');b.type='button';b.disabled=!fx;
        b.onclick=()=>{$('#fin-model').value=r.model;$('#fin-model').readOnly=true;$('#fin-kind').value=r.kind;$('#fin-kind').disabled=true;$('#fin-input').value=decimal(r.input_rate);$('#fin-output').value=decimal(r.output_rate);$('#fin-cached').value=decimal(r.cached_rate);$('[data-fin-rate-heading]').textContent='Editar tarifa';kindChanged();$('#fin-input').focus();};
        action.append(b);tr.append(td(r.model),td(kinds[r.kind]),td(money(r.input_rate),'finops-numeric'),td(money(r.output_rate),'finops-numeric'),td(money(r.cached_rate),'finops-numeric'),action);rates.append(tr);
      }
      if(!data.rates.length)emptyRow(rates,6,'Nenhuma tarifa cadastrada.');
    }
    function renderProvider(data){
      const imported=data.provider_costs,box=$('[data-fin-provider-costs]');box.replaceChildren();
      if(!imported){empty(box,'Nenhuma conferência nesta competência.');return;}
      $('#fin-provider-project').value=imported.provider_project;
      const date=t=>new Date(t*1000).toISOString().slice(0,10).split('-').reverse().join('/');
      box.append(stat('Total do provedor',money(imported.amount)),stat('Total local no mês',money(data.summary.inference+data.summary.embedding)),stat('Cobertura UTC',date(imported.covered_start)+' até '+date(imported.covered_end)+' (fim exclusivo)'),stat('Origem',imported.source==='provider_api'?'Consulta direta à OpenAI':'Importação JSON'),el('p','Coberturas e cobranças podem divergir. Conferido em '+new Date(imported.imported_at).toLocaleString('pt-BR')+' · administrador #'+imported.imported_by,'registry-hint'));
    }
    function renderEntries(data,more){
      const table=$('[data-fin-entries]');
      if(!more)table.replaceChildren();
      for(const row of data.entries){
        const tr=el('tr'),when=td(),model=td(),state=td(),tokens=td(),action=td();
        when.append(el('strong',new Date(row.started_at).toLocaleDateString('pt-BR')),el('small',op[row.operation]||row.operation));when.title=row.run_id;
        model.append(el('strong',row.model||'Tarifa ausente'),el('small',kinds[row.kind]));
        state.append(el('span',states[row.status]||row.status,'finops-badge '+row.status));
        if(row.status==='reconciled')state.title='Administrador #'+row.reconciled_by+' · estimativa original '+money(row.original_estimate);
        tokens.append(el('strong',count(row.total_tokens)),el('small','E '+count(row.input_tokens)+' · S '+count(row.output_tokens)+' · C '+count(row.cached_input_tokens)));
        if(row.status==='unknown'||row.status==='estimated'||(row.status==='pending'&&Date.now()-Date.parse(row.started_at)>86400000)){
          const b=el('button','Reconciliar','btn btn-secondary');b.type='button';b.disabled=!fx;
          b.onclick=()=>{if(!fx||pid!==activeProjectContext().projectId)return;reconcile=row;$('[data-fin-reconcile-box]').hidden=false;$('[data-fin-reconcile-description]').textContent=(row.model||'Tarifa ausente')+' · '+states[row.status]+' · confirme o valor conferido com o provedor; zero somente se não houve cobrança.';$('#fin-reconcile-value').value=decimal(row.amount);$('#fin-reconcile-value').focus();};action.append(b);
        }else action.textContent='—';
        tr.append(when,model,state,tokens,td(money(row.amount),'finops-numeric'),td(money(row.reserved),'finops-numeric'),action);table.append(tr);
      }
      if(!more&&!data.entries.length)emptyRow(table,7,'Nenhuma transação neste filtro.');
      offset=data.next_offset;$('[data-fin-next]').hidden=offset==null;
      $('[data-fin-count]').textContent=count(data.filtered_count)+' registros · '+count(Math.min(data.filtered_count,table.querySelectorAll('tr').length-(data.filtered_count?0:1)))+' exibidos';
    }
    function render(data,more){
      fx=data.fx?.brl_per_usd??null;
      if(!more){
        all('[data-fin-money]').forEach(e=>{e.disabled=!fx;});kindChanged();
        const p=data.policy;
        $('#fin-limit').value=decimal(p.monthly_limit);$('#fin-inference').value=decimal(p.inference_hold);$('#fin-embedding').value=decimal(p.embedding_hold);
        $('#fin-fx').value=fx?fmt(fx/1000000,4):'';
        $('[data-fin-fx-date]').textContent=data.fx?new Date(data.fx.updated_at).toLocaleString('pt-BR'):'Não configurada';
        $('[data-fin-fx-note]').textContent=fx?'Valores em reais · referência de '+moneyFmt.format(fx/1000000)+' por dólar · não inclui impostos ou spread.':'Configure a referência cambial para visualizar e editar valores em reais. Os registros originais estão preservados.';
        $('[data-fin-fx-banner]').classList.toggle('needs-fx',!fx);
        clearRate();renderOverview(data);renderRates(data);renderProvider(data);
      }
      renderEntries(data,more);
    }
    async function load(more=false){
      controller?.abort();controller=new AbortController();const n=++seq;
      const ctx=activeProjectContext(),changed=pid!==ctx.projectId;
      if(changed){pid=ctx.projectId;showTab('overview');$('#fin-filter-kind').value='';$('#fin-filter-status').value='';$('#fin-provider-project').value='';$('#fin-admin-key').value='';}
      if(changed||!more){reset();}
      $('[data-fin-project]').textContent=ctx.projectName||'Nenhum projeto selecionado';
      if(!$('#fin-period').value)$('#fin-period').value=month();
      if(!pid){busy=false;status('Selecione um projeto.');return;}
      busy=true;status('Carregando histórico…');
      const query=new URLSearchParams({period:$('#fin-period').value,offset:String(more?offset||0:0)});
      if($('#fin-filter-kind').value)query.set('kind',$('#fin-filter-kind').value);
      if($('#fin-filter-status').value)query.set('status',$('#fin-filter-status').value);
      try{const data=await request(base()+'?'+query);if(valid(n)){if(more&&fx!==(data.fx?.brl_per_usd??null)){await load();return;}render(data,more);status('Histórico carregado.');}}
      catch(e){if(valid(n)&&e.name!=='AbortError')status(e.message,true);}
      finally{if(valid(n))busy=false;}
    }
    async function mutate(path,body,message='Salvando…'){
      if(busy||!pid||pid!==activeProjectContext().projectId)return;
      controller?.abort();controller=new AbortController();const n=++seq;busy=true;status(message);
      try{await request(base()+path,body);if(valid(n))await load();}
      catch(e){if(valid(n)&&e.name!=='AbortError')status(e.message,true);}
      finally{if(valid(n))busy=false;}
    }
    all('[data-fin-tab]').forEach(b=>b.onclick=()=>showTab(b.dataset.finTab));
    $('[data-fin-fx-open]').onclick=$('[data-fin-budget-open]').onclick=()=>showTab('budget');
    $('[data-fin-refresh]').onclick=()=>load();$('#fin-period').onchange=()=>load();
    $('#fin-filter-kind').onchange=$('#fin-filter-status').onchange=()=>load();
    $('[data-fin-next]').onclick=()=>{if(!busy&&offset!=null)load(true);};
    $('#fin-kind').onchange=kindChanged;$('[data-fin-new-rate]').onclick=()=>{clearRate();$('#fin-model').focus();};
    $('[data-fin-fx-save]').onclick=()=>{try{const rate=parse($('#fin-fx').value);if(rate<10000||rate>100000000)throw Error('Informe uma taxa de referência válida, entre 0,01 e 100 reais por dólar.');if(!fx||rate===fx||confirm('Alterar a referência recalcula os equivalentes em reais, sem alterar o limite efetivo ou os valores originais. Continuar?'))mutate('/fx',{brl_per_usd:rate});}catch(e){status(e.message,true);}};
    $('[data-fin-policy]').onclick=()=>{try{const body={fx_rate:requireFx(),monthly_limit:parse($('#fin-limit').value),inference_hold:parse($('#fin-inference').value),embedding_hold:parse($('#fin-embedding').value)};if(confirm('Aplicar orçamento local ao projeto ativo?'))mutate('/policy',body);}catch(e){status(e.message,true);}};
    $('[data-fin-rate]').onclick=()=>{try{const body={fx_rate:requireFx(),model:$('#fin-model').value.trim(),kind:$('#fin-kind').value,input_rate:parse($('#fin-input').value),output_rate:parse($('#fin-output').value),cached_rate:$('#fin-cached').value.trim()===''?null:parse($('#fin-cached').value)};mutate('/rates',body);}catch(e){status(e.message,true);}};
    $('[data-fin-reconcile-cancel]').onclick=closeReconcile;
    $('[data-fin-reconcile-save]').onclick=()=>{if(!reconcile)return;try{const row=reconcile,body={fx_rate:requireFx(),amount:parse($('#fin-reconcile-value').value)};if(confirm('Registrar o valor conferido desta transação?'))mutate('/entries/'+encodeURIComponent(row.id)+'/reconcile',body);}catch(e){status(e.message,true);}};
    async function importFile(kind){
      if(busy||!pid||pid!==activeProjectContext().projectId)return;
      const startPid=pid,n=seq,period=$('#fin-period').value;
      const input=kind==='rates'?$('#fin-rate-file'):$('#fin-cost-file');
      const file=input.files[0],providerProject=$('#fin-provider-project').value.trim();
      try{
        if(!file||file.size>524288)throw Error('Selecione um JSON de até 512 KiB.');
        if(kind==='costs'&&!/^proj_[A-Za-z0-9_-]+$/.test(providerProject))throw Error('Informe o ID do projeto OpenAI.');
        const raw=await file.text();
        if(!valid(n)||pid!==startPid||period!==$('#fin-period').value)return;
        if(!confirm(kind==='rates'?'Importar e atualizar as tarifas deste projeto?':'Importar a conferência deste projeto e mês?'))return;
        await mutate('/import/'+kind,kind==='rates'?{raw,fx_rate:fx}:{raw,period,provider_project:providerProject});
        input.value='';
      }catch(e){if(valid(n))status(e.message,true);}
    }
    $('[data-fin-import-rates]').onclick=()=>importFile('rates');
    $('[data-fin-import-costs]').onclick=()=>importFile('costs');
    const localSync=['localhost','127.0.0.1','[::1]'].includes(location.hostname);
    $('[data-fin-sync]').hidden=!localSync;
    $('[data-fin-sync-costs]').onclick=async()=>{
      if(!localSync||busy||!pid||pid!==activeProjectContext().projectId)return;
      const input=$('#fin-admin-key'),key=input.value.trim(),remote=$('#fin-provider-project').value.trim(),period=$('#fin-period').value;
      input.value='';
      if(!/^sk-admin-[A-Za-z0-9_-]{8,512}$/.test(key)||!/^proj_[A-Za-z0-9_-]+$/.test(remote)){status('Informe o projeto OpenAI e a chave administrativa.',true);return;}
      if(!confirm('Consultar os custos do projeto OpenAI informado e atualizar a conferência deste mês?'))return;
      await mutate('/sync/costs',{period,provider_project:remote,admin_key:key},'Consultando custos na OpenAI…');
    };
    window.addEventListener('gitide:active-project-changed',()=>{controller?.abort();seq++;pid='';busy=false;reset();clearRate();$('#fin-provider-project').value='';$('#fin-rate-file').value='';$('#fin-cost-file').value='';$('#fin-admin-key').value='';$('#fin-fx').value='';$('#fin-period').value=month();showTab('overview');if(panel.classList.contains('is-active'))load();});
    window.okestreFinOps={load};
  }

  function mountObservability(panel) {
    panel.innerHTML=`<div class="registry-studio knowledge-studio">
      <header class="registry-toolbar"><div><strong data-ob-project></strong><small>Rastreamento local por projeto · Em andamento e histórico</small></div><button class="btn btn-secondary" type="button" data-ob-refresh>Atualizar</button></header>
      <div class="knowledge-summary" data-ob-summary></div>
      <section class="registry-editor"><h3>Execuções em andamento</h3><p class="registry-hint">Atualização a cada 2 segundos enquanto este painel estiver visível. Exibe as execuções do gateway neste processo.</p><div class="knowledge-sources" data-ob-live></div></section>
      <section class="registry-editor"><h3>Filtros</h3>
        <div class="knowledge-input-row"><label for="ob-provider">Provedor</label><select id="ob-provider"><option value="">Todos</option><option value="openai">OpenAI API</option><option value="codex-cli">Codex</option><option value="local">Conhecimento local</option></select>
        <label for="ob-operation">Operação</label><select id="ob-operation"><option value="">Todas</option><option value="agent">Agente</option><option value="builder">Builder</option><option value="workflow">AgentFlow / Workflow</option><option value="page">Assistente contextual</option><option value="completion">Conclusão</option><option value="knowledge">Conhecimento</option></select></div>
        <p class="registry-hint">Tokens somente quando informados pelo provedor. Contadores de thread Codex não equivalem a consumo faturado da execução. Duração de adaptador inclui ferramentas. Nenhum prompt, argumento ou resultado é armazenado neste painel.</p>
        <div role="status" data-ob-status></div>
        <div class="knowledge-sources" data-ob-runs></div>
        <button type="button" class="btn btn-secondary" data-ob-next hidden>Carregar mais</button>
      </section>
      <section class="registry-editor"><h3>Detalhe da execução</h3><div data-ob-detail></div><button type="button" class="btn btn-secondary" data-ob-export disabled>Exportar trace JSON</button></section>
      <section class="registry-editor"><h3>Retenção local</h3><label><input id="ob-enabled" type="checkbox"> Registrar novas execuções</label>
        <div class="knowledge-input-row"><label for="ob-days">Dias de retenção (1–90)</label><input id="ob-days" type="number" min="1" max="90" value="30"><button type="button" class="btn btn-primary" data-ob-save>Aplicar</button></div>
        <p class="registry-hint">Até 2.000 traces por projeto, 20.000 no perfil e 256 spans por trace. Limpeza ocorre ao gravar, consultar ou alterar a política. Desativar não apaga o histórico. O log de atividades anterior é independente.</p>
        <button type="button" class="btn btn-secondary" data-ob-clear>Limpar histórico deste projeto</button>
      </section>
    </div>`;
    const $=s=>panel.querySelector(s);
    let project='',seq=0,cursor=null,detail=null,controller=null;
    const base=()=>'/api/projects/'+encodeURIComponent(project)+'/observability';
    const valid=n=>n===seq&&project===activeProjectContext().projectId;
    const status=t=>{$('[data-ob-status]').textContent=t;};
    const el=(tag,t)=>{const e=document.createElement(tag);e.textContent=t;return e;};
    function resetDetail(){detail=null;$('[data-ob-detail]').replaceChildren();$('[data-ob-export]').disabled=true;}
    async function request(path,method='GET',body){
      const response=await fetch(path,{method,headers:promptRequestHeaders(body!==undefined),signal:controller?.signal,cache:'no-store',...(body!==undefined?{body:JSON.stringify(body)}:{})});
      if(!response.ok)throw Error('Falha na consulta (HTTP '+response.status+').');
      return response.json();
    }
    async function select(run){
      controller?.abort();controller=new AbortController();const n=++seq;resetDetail();
      try{
        const data=await request(base()+'/runs/'+encodeURIComponent(run.run_id));
        if(!valid(n))return;
        detail=data;const box=$('[data-ob-detail]');
        box.append(el('strong',data.run_id),el('p',data.operation+' · '+data.provider+' · '+data.outcome+' · '+data.duration_ms+' ms'));
        if(data.usage_kind)box.append(el('p','Tokens: '+(data.input_tokens??'—')+' entrada / '+(data.output_tokens??'—')+' saída / '+(data.total_tokens??'—')+' total · '+data.usage_kind));
        for(const span of data.spans){
          const card=document.createElement('article');card.className='knowledge-source';
          card.append(el('strong','#'+span.id+' '+span.kind+(span.name?' · '+span.name:'')+' · '+span.outcome),
            el('small','+'+span.offset_ms+' ms · '+span.duration_ms+' ms'+(span.parent_id?' · pai #'+span.parent_id:'')));
          const bar=document.createElement('progress');bar.max=Math.max(1,data.duration_ms);bar.value=Math.min(bar.max,span.duration_ms);bar.setAttribute('aria-label','Duração relativa do span');card.append(bar);
          const meta=['mode','fallback','hits','context_bytes','citations','added','provider_called'].filter(k=>k in span).map(k=>k+': '+span[k]).join(' · ');
          if(meta)card.append(el('p',meta));box.append(card);
        }
        if(data.dropped_spans)box.append(el('p',data.dropped_spans+' spans omitidos pelo limite.'));
        $('[data-ob-export]').disabled=false;
      }catch(e){if(valid(n)&&e.name!=='AbortError')status(e.message);}
    }
    async function load(more=false){
      controller?.abort();controller=new AbortController();const n=++seq;
      const context=activeProjectContext();
      if(!more||project!==context.projectId){project=context.projectId;cursor=null;resetDetail();$('[data-ob-runs]').replaceChildren();$('[data-ob-summary]').textContent='';}
      $('[data-ob-project]').textContent=context.projectName;
      $('[data-ob-next]').hidden=true;
      if(!project){status('Selecione um projeto.');return;}
      status('Carregando execuções…');
      const query=new URLSearchParams({limit:'50'});
      if($('#ob-provider').value)query.set('provider',$('#ob-provider').value);
      if($('#ob-operation').value)query.set('operation',$('#ob-operation').value);
      if(more&&cursor)query.set('before',cursor);
      try{
        const data=await request(base()+'?'+query);
        if(!valid(n))return;
        $('#ob-enabled').checked=data.policy.enabled;$('#ob-days').value=data.policy.retention_days;
        const s=data.summary;
        $('[data-ob-summary]').textContent=s.runs+' execuções · '+s.completed+' concluídas · '+(s.runs-s.completed)+' não concluídas · média '+s.avg_duration_ms+' ms · '+s.tool_calls+' ferramentas';
        const metrics=$('[data-ob-summary]');
        metrics.append(el('p','P95: '+(s.p95_duration_ms??'—')+' ms · Tokens OpenAI API reportados: '+(s.api_usage?.total_tokens??'—')+' · '+(s.api_usage?.measured_runs??0)+' execuções medidas'));
        if(s.outcomes)metrics.append(el('p',Object.entries(s.outcomes).map(([key,value])=>key+': '+value).join(' · ')));
        for(const run of data.runs){
          const card=document.createElement('article');card.className='knowledge-source';
          card.append(el('strong',run.operation+' · '+run.provider+' · '+run.outcome),el('small',new Date(run.started_at).toLocaleString()+' · '+run.duration_ms+' ms · '+run.tool_calls+' ferramentas'));
          const button=el('button','Ver trace');button.type='button';button.className='btn btn-secondary';button.onclick=()=>select(run);card.append(button);$('[data-ob-runs]').append(card);
        }
        cursor=data.next_before;$('[data-ob-next]').hidden=!cursor;
        status(data.runs.length?'Histórico carregado.':'Nenhuma execução neste filtro.');
      }catch(e){if(valid(n)&&e.name!=='AbortError')status(e.message);}
    }
    async function mutate(path,method,body){
      if(!project||project!==activeProjectContext().projectId)return;
      controller?.abort();controller=new AbortController();const n=++seq;
      try{await request(path,method,body);if(valid(n))await load();}
      catch(e){if(valid(n)&&e.name!=='AbortError')status(e.message);}
    }
    $('[data-ob-refresh]').onclick=()=>load();
    $('[data-ob-next]').onclick=()=>load(true);
    $('#ob-provider').onchange=$('#ob-operation').onchange=()=>load();
    $('[data-ob-save]').onclick=()=>{if(!$('#ob-days').reportValidity())return;mutate(base()+'/policy','POST',{enabled:$('#ob-enabled').checked,retention_days:Number($('#ob-days').value)});};
    $('[data-ob-clear]').onclick=()=>{if(confirm('Limpar somente os traces do projeto ativo?'))mutate(base(),'DELETE');};
    $('[data-ob-export]').onclick=()=>{
      if(!detail||project!==activeProjectContext().projectId)return;
      const url=URL.createObjectURL(new Blob([JSON.stringify(detail,null,2)],{type:'application/json'}));
      const a=document.createElement('a');a.href=url;a.download='okestre-trace-'+detail.run_id+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    };
    window.addEventListener('gitide:active-project-changed',()=>{controller?.abort();seq++;project='';resetDetail();$('[data-ob-runs]').replaceChildren();$('[data-ob-summary]').textContent='';if(panel.classList.contains('is-active'))load();});
    let liveBusy=false;
    async function refreshLive(){
      if(liveBusy||!project||project!==activeProjectContext().projectId||!panel.classList.contains('is-active')||!panel.getClientRects().length||document.hidden)return;
      const pid=project,n=seq;
      liveBusy=true;
      try{
        const response=await fetch(base()+'/live',{headers:promptRequestHeaders(),cache:'no-store',signal:AbortSignal.timeout(5000)});
        if(!response.ok)throw Error('HTTP '+response.status);
        const data=await response.json();
        if(!valid(n)||project!==pid||!panel.classList.contains('is-active'))return;
        const box=$('[data-ob-live]');box.replaceChildren();
        if(!data.enabled){box.append(el('p','Rastreamento desativado neste projeto.'));return;}
        if(!data.runs.length){box.append(el('p','Nenhuma execução em andamento.'));return;}
        for(const run of data.runs){
          const card=document.createElement('article');card.className='knowledge-source';
          card.append(el('strong',run.operation+' · '+run.provider+' · Em andamento'),
            el('small',run.run_id+' · '+run.duration_ms+' ms · '+run.tool_calls+' ferramentas'));
          for(const span of run.spans.slice(-20))card.append(el('p','#'+span.id+' '+span.kind+(span.name?' · '+span.name:'')+' · '+span.outcome+' · '+span.duration_ms+' ms'));
          box.append(card);
        }
      }catch(e){if(valid(n)&&project===pid)$('[data-ob-live]').textContent='Rastreamento ao vivo indisponível.';}
      finally{liveBusy=false;}
    }
    window.addEventListener('gitide:active-project-changed',()=>{$('[data-ob-live]').replaceChildren();});
    setInterval(refreshLive,2000);
    window.okestreObservability={load};
  }

  function mountKnowledgePanel(panel) {
    panel.innerHTML=`<div class="registry-studio knowledge-studio">
      <header class="registry-toolbar"><div><strong data-kn-project></strong><small>Conhecimento por projeto · Busca textual ou vetorial</small></div><button type="button" class="btn btn-secondary" data-kn-refresh>Atualizar</button></header>
      <div class="knowledge-summary" data-kn-summary></div>
      <section class="registry-editor"><h3>Busca vetorial</h3>
        <label for="kn-mode">Modo de recuperação do projeto</label>
        <div class="knowledge-input-row"><select id="kn-mode"><option value="lexical">Textual (local)</option><option value="semantic">Semântica</option><option value="hybrid">Híbrida (textual + semântica)</option></select><button type="button" class="btn btn-secondary" data-kn-save-mode>Aplicar modo</button></div>
        <p class="registry-hint">Semântica e híbrida enviam segmentos durante a geração de embeddings e consultas à OpenAI API, inclusive em execuções Codex, com possíveis custos adicionais. O modelo de embeddings é text-embedding-3-small. Vetores ficam no índice local. O modo textual não chama o provedor. Gere os vetores explicitamente nas fontes já indexadas, em lotes de até 32 segmentos.</p>
        <p data-kn-vector-status class="registry-hint"></p>
      </section>
      <section class="registry-editor"><h3>Adicionar fonte</h3>
        <form data-kn-register><label for="kn-path">Caminho relativo ao projeto</label>
        <div class="knowledge-input-row"><input id="kn-path" required maxlength="500" placeholder="docs/requisitos.md" autocomplete="off"><button class="btn btn-primary" type="submit">Cadastrar fonte</button></div></form>
        <p class="registry-hint">Arquivos UTF-8, Markdown, código, Tiptap (.documents/business-editor/*.json), PDF com texto, DOCX, XLSX e PPTX, até 512 KiB por arquivo e texto extraído. PDF/Office: até 40 páginas, planilhas ou slides; XLSX usa valores armazenados, sem calcular fórmulas. Não há OCR, suporte a formatos Office antigos ou execução de macros. Não cadastre segredos. A indexação cria uma cópia local do texto; remover a fonte não remove o arquivo original. Alterações no arquivo exigem reindexação.</p>
        <p class="registry-hint">Para permitir consultas do agente e do Builder, habilite search_knowledge em Configurações → API Agents. Somente sessões administrativas podem usar a ferramenta. Trechos recuperados serão enviados ao provedor de IA selecionado quando a ferramenta for chamada; isso pode consumir a cota da conta. No AgentFlow, inclua search_knowledge nas ferramentas permitidas da etapa.</p>
        <h3>Fontes cadastradas</h3><div data-kn-sources class="knowledge-sources"></div>
      </section>
      <section class="registry-editor"><h3>Consultar conhecimento</h3>
        <form data-kn-search><label for="kn-query">Termos da busca</label>
        <div class="knowledge-input-row"><input id="kn-query" required maxlength="500" placeholder="arquitetura persistência" autocomplete="off"><button class="btn btn-primary" type="submit">Buscar</button></div></form>
        <p class="registry-hint">No modo textual todos os termos precisam ocorrer no segmento. Nos modos vetoriais, a consulta utiliza embeddings; a busca textual permanece disponível em caso de indisponibilidade. Fontes alteradas, removidas ou desativadas são ignoradas.</p>
        <div data-kn-results class="knowledge-sources"></div>
        <details data-kn-preview hidden><summary>Prévia do contexto estruturado</summary><p data-kn-budget></p><pre data-kn-context></pre></details>
      </section>
      <p role="status" aria-live="polite" data-kn-status></p>
      </div>`;
    const $=s=>panel.querySelector(s);
    let project='',generation=0,controller=null,busy=false,rows=[],vectors={mode:'lexical',counts:{}};
    const matches=()=>String(activeProjectContext().projectId||'')===project;
    const live=seq=>seq===generation&&matches();
    const notify=message=>{$('[data-kn-status]').textContent=message;};
    const node=(tag,text,cls)=>{const el=document.createElement(tag);el.textContent=text;if(cls)el.className=cls;return el;};
    const button=(label,action)=>{const el=node('button',label,'btn btn-secondary');el.type='button';el.onclick=action;return el;};
    const url=()=>'/api/projects/'+encodeURIComponent(project)+'/knowledge';
    function clearResults(){
      $('[data-kn-results]').replaceChildren();$('[data-kn-preview]').hidden=true;
      $('[data-kn-context]').textContent='';$('[data-kn-budget]').textContent='';
    }
    function update(){
      panel.querySelectorAll('button,input,select').forEach(el=>el.disabled=busy||(!project&&!el.hasAttribute('data-kn-refresh')));
    }
    function render(){
      const count=rows.reduce((sum,row)=>sum+row.chunk_count,0);
      $('#kn-mode').value=vectors.mode;
      $('[data-kn-vector-status]').textContent='Modo ativo: '+({lexical:'textual',semantic:'semântica',hybrid:'híbrida'})[vectors.mode]+' · '+Object.values(vectors.counts||{}).reduce((a,b)=>a+b,0)+' vetores locais';
      $('[data-kn-summary]').textContent=rows.length+' fontes · '+rows.filter(r=>r.status==='indexed').length+' indexadas · '+count+' segmentos';
      const entries=rows.map(row=>{
        const card=document.createElement('article');card.className='knowledge-source';
        card.append(node('strong',row.relative_path),node('small',({pending:'Pendente',indexed:'Indexada (última leitura)',disabled:'Desativada'})[row.status]+' · '+row.chunk_count+' segmentos · revisão '+row.revision+' · '+(vectors.counts?.[row.source_id]||0)+' vetores'));
        const actions=document.createElement('div');actions.className='knowledge-actions';
        if(row.enabled)actions.append(button(row.status==='indexed'?'Reindexar':'Indexar',()=>mutate(row,'index')));
        if(vectors.mode!=='lexical'&&row.status==='indexed'&&(vectors.counts?.[row.source_id]||0)<row.chunk_count)actions.append(button('Gerar vetores',()=>{if(confirm('Enviar até 32 segmentos desta fonte à OpenAI API? A operação pode gerar cobrança.'))mutate(row,'vectors');}));
        actions.append(button(row.enabled?'Desativar':'Ativar',()=>mutate(row,'enabled',{enabled:!row.enabled})),
          button('Remover',()=>{if(confirm('Remover a fonte e seus segmentos do índice? O arquivo original será preservado.'))mutate(row,'remove');}));
        card.append(actions);return card;
      });
      $('[data-kn-sources]').replaceChildren(...(entries.length?entries:[node('p','Nenhuma fonte cadastrada.','registry-hint')]));
      update();
    }
    function start(){
      controller?.abort();controller=new AbortController();busy=true;update();return ++generation;
    }
    async function request(path,data,signal){
      const res=await fetch(path,{headers:promptRequestHeaders(data!==undefined),cache:'no-store',signal,...(data===undefined?{}:{method:'POST',body:JSON.stringify(data)})});
      const result=await res.json().catch(()=>({}));
      if(!res.ok)throw Error(res.status===403?'O conhecimento exige uma sessão administrativa.':typeof result.detail==='string'?result.detail:'Não foi possível concluir a operação.');
      return result;
    }
    async function load(){
      const next=String(activeProjectContext().projectId||'');
      const changed=next!==project;const seq=start();project=next;rows=[];vectors={mode:'lexical',counts:{}};
      if(changed){$('#kn-path').value='';$('#kn-query').value='';}
      $('[data-kn-project]').textContent=activeProjectContext().projectName;
      clearResults();render();
      if(!project){busy=false;notify('Selecione um projeto ativo.');update();return;}
      notify('Carregando fontes…');
      try{const data=await request(url()+'/sources',undefined,controller.signal);const vectorData=await request(url()+'/vectors',undefined,controller.signal);
        if(live(seq)){rows=data.sources;vectors=vectorData;notify('Fontes carregadas.');}
      }catch(error){if(live(seq))notify(error.message);}
      finally{if(live(seq)){busy=false;render();}}
    }
    async function mutate(row,action,extra={}){
      if(busy||!matches()||!project)return;
      const seq=start();clearResults();notify('Processando…');
      const target=row?url()+'/sources/'+encodeURIComponent(row.source_id)+'/'+action:url()+'/sources';
      const body=row?{expected_revision:row.revision,...extra}:extra;
      try{
        await request(target,body,controller.signal);
        if(!live(seq))return;
        const data=await request(url()+'/sources',undefined,controller.signal);const vectorData=await request(url()+'/vectors',undefined,controller.signal);
        if(!live(seq))return;
        rows=data.sources;vectors=vectorData;if(!row)$('#kn-path').value='';notify('Operação concluída.');
      }catch(error){if(live(seq))notify(error.message);}
      finally{if(live(seq)){busy=false;render();}}
    }
    $('[data-kn-register]').onsubmit=e=>{e.preventDefault();mutate(null,'register',{relative_path:$('#kn-path').value.trim()});};
    $('[data-kn-refresh]').onclick=load;
    $('[data-kn-save-mode]').onclick=async()=>{
      if(busy||!matches()||!project)return;
      const mode=$('#kn-mode').value;
      if(mode===vectors.mode)return;
      if(mode!=='lexical'&&!confirm('Ativar busca vetorial neste projeto? Consultas do Knowledge Studio, agentes, Builder e AgentFlow poderão ser enviadas à OpenAI API, mesmo usando Codex, com cobrança independente.')){$('#kn-mode').value=vectors.mode;return;}
      const seq=start();clearResults();
      try{const data=await request(url()+'/vectors',{mode},controller.signal);if(live(seq)){vectors=data;notify('Modo de recuperação atualizado.');}}
      catch(error){if(live(seq))notify(error.message);}
      finally{if(live(seq)){busy=false;render();}}
    };
    $('[data-kn-search]').onsubmit=async e=>{
      e.preventDefault();if(busy||!matches()||!project)return;
      const query=$('#kn-query').value.trim();const seq=start();clearResults();notify('Pesquisando no índice do projeto…');
      try{
        const data=await request(url()+'/context',{query},controller.signal);
        if(!live(seq))return;
        const evidence=JSON.parse(data.context);
        const result=evidence.map(entry=>{
          const article=document.createElement('article');article.className='knowledge-source';
          article.append(node('strong',entry.path),node('small',entry.citation+' · '+(entry.location_kind==='extracted_lines'?'Linhas extraídas ':'Linhas ')+entry.start_line+'–'+entry.end_line),node('pre',entry.text));
          return article;
        });
        $('[data-kn-results]').replaceChildren(...(result.length?result:[node('p','Nenhuma evidência atual disponível. Reindexe as fontes alteradas.','registry-hint')]));
        $('[data-kn-context]').textContent=JSON.stringify(evidence,null,2);
        $('[data-kn-budget]').textContent=data.context_bytes+' / '+data.max_context_bytes+' bytes no contexto. '+(data.provider_called?'Provedor de embeddings acionado.':'Nenhum envio à IA para embeddings.');
        $('[data-kn-preview]').hidden=!result.length;
        notify(result.length+' evidências recuperadas · '+(data.retrieval?.mode||'lexical')+(data.retrieval?.fallback?' · fallback textual: '+data.retrieval.fallback: '')+'.');
      }catch(error){if(live(seq))notify(error.message);}
      finally{if(live(seq)){busy=false;update();}}
    };
    window.addEventListener('gitide:active-project-changed',()=>{
      if(panel.classList.contains('is-active'))load();
      else {controller?.abort();generation++;project='';busy=false;rows=[];vectors={mode:'lexical',counts:{}};clearResults();render();}
    });
    window.okestreKnowledge={load};
  }

  function initSettingsTabs() {

    const layout = document.querySelector('#tab-settings .settings-dashboard-layout');
    if (!layout || layout.dataset.settingsTabsReady === 'true') return;

    const cards = Array.from(layout.children).filter((child) => child.classList?.contains('settings-card'));
    const agentCard = cards[0];
    const gptCard = cards[1];
    const prodValidatorCard = cards[2];
    const securityRulesCard = cards[3];
    if (!agentCard || !gptCard) return;

    layout.dataset.settingsTabsReady = 'true';
    layout.classList.add('gitide-settings-tabs-ready');
    layout.removeAttribute('style');

    const sections = settingsSections.filter(section =>
      (section.id !== 'prod-validator' || prodValidatorCard) &&
      (section.id !== 'security-rules' || securityRulesCard));
    const home = createSettingsHome(sections);
    const detail = document.createElement('section');
    detail.className = 'settings-hub-detail';
    detail.innerHTML = '<nav class="settings-hub-breadcrumb" aria-label="Navegação de configurações"><button type="button" class="settings-hub-back"><i data-lucide="arrow-left" aria-hidden="true"></i> Configurações</button><i data-lucide="chevron-right" aria-hidden="true"></i><span class="settings-hub-current" aria-current="page"></span></nav><header class="settings-hub-header"><h1 class="settings-hub-detail-title" tabindex="-1"></h1><p class="settings-hub-detail-description"></p></header>';
    detail.querySelector('.settings-hub-back').addEventListener('click', () => setActiveTab(null));

    const content = document.createElement('div');
    content.className = 'settings-tabs-content';

    
    const promptPanel = createPromptCopyPanel();
    const parametrizationPanel = createParametrizationPanel();

    const agentPanel = createPanel('agent-config', false);
    const gptPanel = createPanel('gpt-action', false);
    const mcpPanel = createPanel('mcp-connections', false);
    window.mcpConnectionsPanel = window.mountMcpConnections(mcpPanel);
    const auditPanel = createPanel('mcp-audit', false);
    window.mcpAuditPanel = window.mountMcpAudit(auditPanel);
    const integrationsPanel = createPanel('integrations', false);
    window.integrationsPanel = window.mountIntegrations(integrationsPanel);
    window.addEventListener('gitide:mcp-show-connection', (event) => {
      window.mcpConnectionsPanel.selectConnection(event.detail);
      setActiveTab('mcp-connections');
    });
    const prodValidatorPanel = createPanel('prod-validator', false);
    const securityRulesPanel = createPanel('security-rules', false);

    agentPanel.appendChild(agentCard);
    gptPanel.appendChild(gptCard);
    if (prodValidatorCard) prodValidatorPanel.appendChild(prodValidatorCard);
    if (securityRulesCard) securityRulesPanel.appendChild(securityRulesCard);
    
    content.appendChild(promptPanel);
    createProjectDeletionDialog();
    content.appendChild(parametrizationPanel);

    const skillsPanel = createPanel('skills', false);
    mountSkillsPanel(skillsPanel);
    content.appendChild(skillsPanel);
    const registryPanel = createPanel('prompt-registry', false);
    mountPromptRegistry(registryPanel);
    content.appendChild(registryPanel);
    const knowledgePanel=createPanel('knowledge',false);
    mountKnowledgePanel(knowledgePanel);
    content.appendChild(knowledgePanel);
    const tracePanel=createPanel('observability',false);
    mountObservability(tracePanel);
    content.appendChild(tracePanel);
    const finopsPanel=createPanel('finops',false);
    mountFinOps(finopsPanel);
    content.appendChild(finopsPanel);
    const evalPanel=createPanel('evals',false);
    mountEvals(evalPanel);
    content.appendChild(evalPanel);
    content.appendChild(agentPanel);
    content.appendChild(gptPanel);
    if (window.OKESTRE_INTEGRATED_ENGINE) {
      const connections=createPanel('desktop-connections',false);
      connections.id='desktop-connections-panel';
      content.appendChild(connections);
    }
    content.appendChild(mcpPanel);
    content.appendChild(auditPanel);
    content.appendChild(integrationsPanel);
    if (prodValidatorCard) content.appendChild(prodValidatorPanel);
    if (securityRulesCard) content.appendChild(securityRulesPanel);

    detail.append(content);
    layout.replaceChildren(home, detail);
    layout.classList.add('settings-hub');
    window.okestreSettings = {
      openHome: () => setActiveTab(null, false),
      openSection: id => {
        if (typeof window.switchTab === 'function') window.switchTab('tab-settings');
        setActiveTab(id);
      }
    };
    setActiveTab(null, false);
    if(window.OKESTRE_INTEGRATED_ENGINE && new URL(location.href).searchParams.get('settings')==='connections') {
      if(typeof window.switchTab==='function') window.switchTab('tab-settings');
      setActiveTab('desktop-connections',false);
    }
    if (new URL(location.href).searchParams.get('supabase') === 'connected') setActiveTab('integrations', false);

    
    wirePromptActions();
    window.addEventListener('gitide:active-project-changed', refreshProjectDeletion);
    window.addEventListener('gitide:projects-loaded', refreshProjectDeletion);
    refreshProjectDeletion();
    wireParametrization();

    document.getElementById('project-selector')?.addEventListener('change', () => refreshPromptCopyFromProject(true));
    window.addEventListener('gitide:active-project-changed', () => refreshPromptCopyFromProject(true));
    window.addEventListener('gitide:projects-loaded', () => refreshPromptCopyFromProject(true));
    refreshPromptCopyFromProject();

    if (typeof window.refreshLucideIcons === 'function') window.refreshLucideIcons();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initSettingsTabs);
  } else {
    initSettingsTabs();
  }
})();
