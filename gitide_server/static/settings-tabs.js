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
      'Use sempre o ID de projeto acima em todas as chamadas de API do Act IA.',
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
      'Crie ou atualize o pacote Harness na sequência correta e obrigatória: TAP, REQs, RFs, Design, DRI, Task List, Task Details e Estimativa.',
      'Não solicite aprovação isolada entre REQ, RF, Design, DRI, Task List, Task Details e Estimativa. Depois de criar/revisar todo o pacote, solicite a aprovação única: "Aprovado executar o pacote Harness".',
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
        '4. Design / Planejamento técnico e arquitetura',
        '5. DRI / Documento de Requisito de Interface, quando houver interface',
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
        '- revise sempre .documents/design/design.md para confirmar se a arquitetura está atualizada;',
        '- se o Design estiver desatualizado, atualize-o antes de gerar tasks;',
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
      workflowNote.textContent=mode==='visual'?'Executa o fluxo oficial salvo e ativo em Fluxo do projeto, em modo de consulta. Condições: arquivo existe: .documents/arquivo.md; arquivo ausente: .documents/arquivo.md; pedido contém: texto; pedido não contém: texto. Nós de aprovação pausam com ID de retomada. Testes e deploy não são executados. Invoque pelo comando /nome.':mode==='harness'?'Discovery, TAP, REQs e RFs → Design e DRI → Tasks e estimativa. Somente documentos oficiais podem ser alterados. A execução técnica requer aprovação separada.':mode==='sequential'?'Até 6 etapas em ordem. A saída de cada etapa alimenta a próxima. Somente ferramentas de consulta; invoque pelo comando /nome.':'A Skill mantém o comportamento atual.';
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
