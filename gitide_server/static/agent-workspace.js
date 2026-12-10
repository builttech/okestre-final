/* Native agent workspace. Uses the existing project history and SSE contracts. */
const agentUI = { config: null, run: null, attachments: [], historyEpoch: 0, historyError: false, historyLoading: false, saves: new Map(), follow: true };
const aiElement = id => document.getElementById(id);
const aiIcons = () => window.lucide?.createIcons();
const aiSameProject = id => String(id) === String(state.activeProjectId);
const aiClock = value => new Date(value || Date.now()).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

function aiNotice(message = '', error = false) {
    const node = aiElement('ai-notice');
    node.hidden = !message;
    node.textContent = message;
    node.classList.toggle('is-error', error);
}

function aiRefresh() {
    const busy = !!agentUI.run;
    const config = agentUI.config;
    const ready = !!state.activeProjectId && !!config?.ready && !agentUI.historyError && !agentUI.historyLoading;
    const input = aiElement('agent-user-prompt');
    input.disabled = !state.activeProjectId || busy;
    aiElement('btn-send-agent-prompt').disabled = busy || !ready || !input.value.trim();
    aiElement('btn-send-agent-prompt').hidden = busy;
    aiElement('ai-stop').hidden = !busy;
    aiElement('ai-run-progress').hidden = !busy;
    for (const id of ['btn-clear-agent-chat', 'btn-agent-history', 'ai-attach', 'ai-active-file']) aiElement(id).disabled = busy || !state.activeProjectId;
    aiElement('ai-active-file').disabled ||= !state.activeFilepath;
    aiElement('btn-agent-export').disabled = !state.agentChatMessages.length;
    aiElement('ai-status').textContent = busy ? 'Em execução' : !state.activeProjectId ? 'Selecione um projeto' : agentUI.historyError ? 'Histórico indisponível' : !config ? 'Configuração indisponível' : !config.ready ? 'Configuração necessária' : 'Pronto para começar';
    aiElement('ai-status').dataset.busy = String(busy);
    aiElement('ai-model-label').textContent = config?.model || 'Configurar modelo';
    aiElement('ai-model-button').title = config ? `${config.provider} · ${config.model || 'Modelo não selecionado'}` : 'Configurar modelo';
    aiElement('ai-project-label').textContent = state.activeProject?.name || 'Selecione um projeto';
    aiElement('ai-context-project').textContent = state.activeProject?.name || 'Nenhum projeto';
    aiElement('ai-context-path').textContent = state.activeProject?.path || 'Contexto do projeto selecionado';
    aiElement('ai-char-count').textContent = `${input.value.length.toLocaleString('pt-BR')} / 10.000`;
    aiElement('ai-event-count').textContent = state.agentWorkflowEvents.length;
    aiElement('ai-activity-empty').hidden = !!state.agentWorkflowEvents.length;
    const tools = config?.tools || [];
    aiElement('ai-tool-count').textContent = tools.length;
    aiElement('ai-tool-list').innerHTML = tools.length ? tools.map(tool => `<span class="ai-tool-chip" title="${escapeHtml(tool.description || tool.name)}">${escapeHtml(tool.name.replaceAll('_', ' '))}</span>`).join('') : '<p class="ai-muted">Nenhuma ferramenta habilitada.</p>';
}

window.okestreAgentUI = {
    setConfig(config) {
        agentUI.config = { provider: config.provider, model: config.model,
            ready: config.provider === 'codex-cli' || (!!config.model && config.provider === 'openai' && (config.api_key_configured || config.environment_key_available)),
            tools: (config.available_tools || []).filter(tool => (config.enabled_tools || []).includes(tool.name)) };
        if (!agentUI.config.ready) aiNotice('Configure o modelo e o acesso ao provedor para iniciar. Você pode preparar sua mensagem abaixo.');
        else aiNotice();
        aiRefresh();
    },
    configError() { agentUI.config = null; aiNotice('Não foi possível carregar a configuração. Abra as configurações e tente novamente.', true); aiRefresh(); },
    beforeProjectChange() {
        aiSaveDraft();
        if (agentUI.run) { const run = agentUI.run; persistAgentHistory(run.projectId, run.messages, run.workflow); run.controller.abort(); agentUI.run = null; }
        agentUI.historyEpoch++;
        agentUI.attachments = [];
        agentUI.historyError = false;
        agentUI.historyLoading = false;
    },
};

function getAgentWelcomeHtml() {
    return `<div class="ai-welcome"><div class="ai-welcome-symbol"><i data-lucide="sparkles"></i></div><span class="ai-eyebrow">DA IDEIA À IMPLEMENTAÇÃO</span><h1>O que vamos<br><span>construir hoje?</span></h1><p>Explore seu projeto, resolva problemas e transforme ideias em código. O contexto fica por perto. Você acompanha cada etapa.</p><div class="ai-starters">
      <button type="button" data-ai-prompt="Explique a arquitetura deste projeto e os principais pontos de entrada."><i data-lucide="scan-search"></i><strong>Entender o projeto</strong><span>Arquitetura, arquivos e decisões</span><i data-lucide="arrow-up-right"></i></button>
      <button type="button" data-ai-prompt="Investigue possíveis bugs neste projeto. Apresente evidências e uma proposta de correção antes de alterar arquivos."><i data-lucide="bug"></i><strong>Investigar um problema</strong><span>Encontre a causa, com evidências</span><i data-lucide="arrow-up-right"></i></button>
      <button type="button" data-ai-prompt="Analise os testes existentes e proponha cobertura para os comportamentos mais importantes deste projeto."><i data-lucide="flask-conical"></i><strong>Melhorar os testes</strong><span>Mais confiança nas alterações</span><i data-lucide="arrow-up-right"></i></button>
      <button type="button" data-ai-prompt="Revise a organização do código e proponha uma refatoração pequena, explicando os benefícios e como validar."><i data-lucide="blocks"></i><strong>Evoluir o código</strong><span>Clareza, estrutura e manutenção</span><i data-lucide="arrow-up-right"></i></button>
    </div><a href="#" id="link-welcome-settings">Personalizar modelo e ferramentas <i data-lucide="arrow-right"></i></a></div>`;
}

function bindAgentWelcomeSettingsLink() {
    aiElement('link-welcome-settings')?.addEventListener('click', event => { event.preventDefault(); aiOpenSettings(); });
}

function aiOpenSettings() {
    switchTab('tab-settings');
    document.querySelector('[data-settings-tab-target="agent-config"]')?.click();
}

function formatAgentMessage(text) {
    // Escape first, and keep fenced code outside prose substitutions. No generated onclick attributes.
    const inline = value => value.split(/(`[^`\n]+`)/g).map(piece => {
        if (piece.startsWith('`') && piece.endsWith('`')) return `<code>${escapeHtml(piece.slice(1, -1))}</code>`;
        return piece.split(/(\[[^\]\n]+\]\([^\s)]+\))/g).map(fragment => {
            const link = fragment.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
            if (link && /^(https?:\/\/|mailto:)/i.test(link[2])) return `<a href="${escapeHtml(link[2])}" target="_blank" rel="noopener noreferrer">${escapeHtml(link[1])}</a>`;
            return escapeHtml(fragment).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
        }).join('');
    }).join('');
    return String(text || '').split(/(```[^\n]*\n[\s\S]*?(?:```|$))/g).map(part => {
        if (part.startsWith('```')) {
            const newline = part.indexOf('\n');
            const language = part.slice(3, newline).trim() || 'código';
            const code = part.slice(newline + 1).replace(/```$/, '').replace(/\n$/, '');
            return `<div class="ai-code-block"><div><span>${escapeHtml(language)}</span><button type="button" data-ai-copy-code>Copiar código</button></div><pre tabindex="0"><code>${escapeHtml(code)}</code></pre></div>`;
        }
        return part.split(/\n{2,}/).filter(Boolean).map(block => {
            const rows = block.trim().split('\n');
            if (rows.length > 1 && rows[0].includes('|') && /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(rows[1])) {
                const cells = row => row.trim().replace(/^\||\|$/g, '').split('|').map(cell => inline(cell.trim()));
                return `<div class="ai-table-wrap"><table><thead><tr>${cells(rows[0]).map(cell => `<th>${cell}</th>`).join('')}</tr></thead><tbody>${rows.slice(2).map(row => `<tr>${cells(row).map(cell => `<td>${cell}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
            }
            if (/^\s*([-*_])\1{2,}\s*$/.test(block)) return '<hr>';
            if (/^#{1,6} /.test(block)) return block.split('\n').map(line => /^#{1,6} /.test(line) ? `<h3>${inline(line.replace(/^#+ /, ''))}</h3>` : `<p>${inline(line)}</p>`).join('');
            if (/^\s*[-*] /.test(block)) return '<ul>' + block.split('\n').map(line => `<li>${inline(line.replace(/^\s*[-*] /, ''))}</li>`).join('') + '</ul>';
            if (/^\d+\. /.test(block)) return '<ol>' + block.split('\n').map(line => `<li>${inline(line.replace(/^\d+\. /, ''))}</li>`).join('') + '</ol>';
            if (block.startsWith('> ')) return `<blockquote>${inline(block.replace(/^> /gm, '')).replaceAll('\n', '<br>')}</blockquote>`;
            return `<p>${inline(block).replaceAll('\n', '<br>')}</p>`;
        }).join('');
    }).join('');
}

function renderAgentChatHistory() {
    const node = aiElement('agent-chat-history');
    const previousScroll = node.scrollTop;
    node.innerHTML = state.agentChatMessages.length ? state.agentChatMessages.map((message, index) => `<article class="ai-message ai-message-${message.role === 'user' ? 'user' : 'assistant'}" data-message-index="${index}"><div class="ai-message-heading"><span class="ai-message-icon"><i data-lucide="${message.role === 'user' ? 'user-round' : 'sparkles'}"></i></span><strong>${message.role === 'user' ? 'Você' : 'Okestre'}</strong><time>${aiClock(message.created_at)}</time></div><div class="ai-message-content">${message.role === 'user' ? `<p class="ai-user-text">${escapeHtml(message.content)}</p>` : formatAgentMessage(message.content)}</div><div class="ai-message-actions"><button type="button" data-ai-copy-message="${index}"><i data-lucide="copy"></i> Copiar</button><button type="button" data-ai-reuse="${index}"><i data-lucide="${message.role === 'user' ? 'pencil' : 'corner-down-left'}"></i> ${message.role === 'user' ? 'Editar e reenviar' : 'Usar como contexto'}</button></div></article>`).join('') : getAgentWelcomeHtml();
    bindAgentWelcomeSettingsLink();
    aiIcons();
    node.scrollTop = !state.agentChatMessages.length ? 0 : agentUI.follow ? node.scrollHeight : previousScroll;
    aiRefresh();
}

function renderAgentWorkflowHistory() {
    const logs = aiElement('agent-monitor-logs');
    logs.replaceChildren();
    for (const item of state.agentWorkflowEvents) aiAppendTimeline(item);
    aiRefresh();
}

function aiAppendTimeline(item) {
    const icons = { status: 'loader-circle', thought: 'message-square', tool_call: 'wrench', tool_result: 'check-check', error: 'circle-alert' };
    const details = document.createElement('details');
    details.className = 'ai-event ' + (item.type === 'error' ? 'is-error' : '');
    details.innerHTML = `<summary><span class="ai-event-icon"><i data-lucide="${icons[item.type] || 'circle-dot'}"></i></span><span>${escapeHtml(item.title || 'Atividade')}<time>${aiClock(item.created_at)}</time></span><i data-lucide="chevron-down"></i></summary><pre>${escapeHtml(item.body || '')}</pre>`;
    if (item.type === 'error') details.open = true;
    aiElement('agent-monitor-logs').append(details);
    aiIcons();
}

function appendAgentMonitorEvent(_logs, _monitor, event, shouldStore = true) {
    const titles = { status: 'Atualização', thought: 'Resumo do agente', tool_call: event.tool || 'Ferramenta', tool_result: `Resultado · ${event.tool || 'ferramenta'}`, error: 'Execução interrompida' };
    const body = event.type === 'tool_call' ? JSON.stringify(event.args || {}, null, 2) : event.result ?? event.content ?? '';
    const item = { type: event.type, title: titles[event.type] || 'Atividade', body: (typeof body === 'string' ? body : JSON.stringify(body, null, 2)).slice(0, 2000), created_at: new Date().toISOString() };
    if (shouldStore) state.agentWorkflowEvents.push(item);
    state.agentWorkflowEvents = state.agentWorkflowEvents.slice(-120);
    aiAppendTimeline(item);
    aiElement('ai-run-label').textContent = event.type === 'tool_call' ? `Usando ${event.tool}…` : event.type === 'tool_result' ? 'Processando resultado…' : event.content || 'Executando…';
    aiRefresh();
}

function getRecentAgentContext() { return state.agentChatMessages.filter(item => ['user', 'assistant'].includes(item.role)).slice(-12).map(({ role, content }) => ({ role, content })); }

async function persistAgentHistory(projectId = state.activeProjectId, messages = state.agentChatMessages, workflow = state.agentWorkflowEvents) {
    if (!projectId) return;
    const body = JSON.stringify({ messages, workflow });
    const save = (agentUI.saves.get(String(projectId)) || Promise.resolve()).catch(() => {}).then(async () => {
        const response = await fetch(`/api/projects/${projectId}/agent/history`, { method: 'PUT', headers: { ...getHeaders(), 'Content-Type': 'application/json' }, body });
        if (!response.ok) throw new Error('Não foi possível salvar a conversa. Exporte uma cópia antes de sair.');
    });
    agentUI.saves.set(String(projectId), save);
    try { await save; } catch (error) { if (aiSameProject(projectId)) aiNotice(error.message, true); }
}

async function loadAgentHistory(force = false) {
    if (!state.activeProjectId || agentUI.run) return;
    if (!force && aiSameProject(state.agentHistoryLoadedProjectId)) { renderAgentChatHistory(); return; }
    const projectId = state.activeProjectId;
    const epoch = ++agentUI.historyEpoch;
    agentUI.historyLoading = true; aiRefresh();
    try {
        await agentUI.saves.get(String(projectId))?.catch(() => {});
        const response = await fetch(`/api/projects/${projectId}/agent/history`, { headers: getHeaders() });
        if (!response.ok) throw new Error('Histórico indisponível');
        const data = await response.json();
        if (data.status === 'error') throw new Error('Histórico indisponível');
        if (epoch !== agentUI.historyEpoch || !aiSameProject(projectId)) return;
        state.agentChatMessages = Array.isArray(data.messages) ? data.messages : [];
        state.agentWorkflowEvents = Array.isArray(data.workflow) ? data.workflow : [];
        state.agentHistoryLoadedProjectId = projectId;
        agentUI.historyError = false;
        aiNotice(agentUI.config?.ready ? '' : 'Configure o modelo e o acesso ao provedor para iniciar.');
    } catch {
        if (epoch !== agentUI.historyEpoch || !aiSameProject(projectId)) return;
        agentUI.historyError = true;
        aiNotice('Não foi possível carregar o histórico. Use Recarregar histórico para tentar novamente; sua conversa não será sobrescrita.', true);
    }
    agentUI.historyLoading = false;
    renderAgentChatHistory(); renderAgentWorkflowHistory();
}

async function clearAgentHistory() {
    if (!state.activeProjectId || agentUI.run) return;
    if (state.agentChatMessages.length && !window.confirm('Iniciar uma nova conversa? O histórico atual deste projeto será removido. Exporte uma cópia se quiser guardá-lo.')) return;
    const projectId = state.activeProjectId;
    try {
        await agentUI.saves.get(String(projectId))?.catch(() => {});
        const response = await fetch(`/api/projects/${projectId}/agent/history`, { method: 'DELETE', headers: getHeaders() });
        if (!response.ok) throw new Error('Não foi possível limpar a conversa.');
        if (!aiSameProject(projectId)) return;
        state.agentChatMessages = []; state.agentWorkflowEvents = [];
        agentUI.historyError = false; agentUI.follow = true;
        aiNotice(); renderAgentChatHistory(); renderAgentWorkflowHistory();
    } catch (error) { if (aiSameProject(projectId)) aiNotice(error.message, true); }
}

async function aiReviewApproval(run, ticket) {
    if (!/^[a-f0-9]{32}$/.test(ticket) || run.reviews.has(ticket)) return;
    run.reviews.add(ticket);
    const url = `/api/projects/${run.projectId}/agent/approvals/${ticket}`;
    try {
        const response = await fetch(url, {headers: getHeaders(), cache: 'no-store'});
        if (!response.ok) throw new Error('Revisão indisponível ou expirada.');
        const review = await response.json();
        if (!aiSameProject(run.projectId) || run.controller.signal.aborted || review.status !== 'pending') return;
        const approved = window.confirm('OPERAÇÃO CRÍTICA — ' + review.tool + '\n\n' +
            JSON.stringify(review.arguments, null, 2) +
            '\n\nConfira a operação. Dados sensíveis podem estar ocultos. Aprovação válida uma única vez para estes argumentos, por até cinco minutos. Aprovar?');
        if (!aiSameProject(run.projectId) || run.controller.signal.aborted) return;
        const decision = await fetch(url, {method: 'POST', headers: {...getHeaders(), 'Content-Type': 'application/json'},
            body: JSON.stringify({approved})});
        if (!decision.ok) throw new Error('Não foi possível registrar a decisão.');
        aiNotice(approved ? 'Operação aprovada. Se ainda não foi executada, repita o pedido com os mesmos argumentos.' : 'Operação rejeitada.');
    } catch (error) {
        if (aiSameProject(run.projectId)) aiNotice(error.message, true);
    }
}

async function sendPromptToAgent(event) {
    event?.preventDefault();
    const input = aiElement('agent-user-prompt');
    if (agentUI.run || !state.activeProjectId || !agentUI.config?.ready || agentUI.historyError || agentUI.historyLoading || !input.value.trim()) return;
    const prompt = input.value.trim() + agentUI.attachments.map(file => `\n\n--- Anexo de texto: ${file.name} ---\n${file.content}\n--- Fim do anexo ---`).join('');
    if (prompt.length > 12000) { aiNotice('Mensagem e anexos devem somar até 12.000 caracteres. Reduza o conteúdo antes de enviar.', true); return; }
    const run = { projectId: state.activeProjectId, controller: new AbortController(), started: Date.now(), messages: state.agentChatMessages, workflow: [], final: false, error: false, reviews: new Set() };
    const history = getRecentAgentContext();
    agentUI.run = run; agentUI.follow = true;
    state.agentWorkflowEvents = run.workflow;
    run.messages.push({ role: 'user', content: prompt, created_at: new Date().toISOString() });
    input.value = ''; agentUI.attachments = []; aiRenderAttachments(); aiSaveDraft(); aiNotice();
    renderAgentChatHistory(); renderAgentWorkflowHistory();
    appendAgentMonitorEvent(null, null, { type: 'status', content: 'Conectando ao agente…' });
    aiElement('ai-run-time').textContent = '0s';
    const timer = setInterval(() => { if (agentUI.run === run) aiElement('ai-run-time').textContent = `${Math.floor((Date.now() - run.started) / 1000)}s`; }, 1000);
    let reader;
    function consume(frame) {
        const data = frame.split('\n').filter(line => line.startsWith('data:')).map(line => line.slice(5).trimStart()).join('\n');
        if (!data || data === '[DONE]' || agentUI.run !== run || !aiSameProject(run.projectId)) return;
        const item = JSON.parse(data);
        if (['status', 'thought', 'tool_call', 'tool_result', 'error'].includes(item.type)) {
            appendAgentMonitorEvent(null, null, item);
            run.workflow = state.agentWorkflowEvents;
            if (item.type === 'tool_result') {
                try {
                    const result = typeof item.result === 'string' ? JSON.parse(item.result) : item.result;
                    if (result?.status === 'pending_approval' && typeof result.approval_id === 'string') {
                        void aiReviewApproval(run, result.approval_id);
                    }
                } catch { /* non-JSON tool result */ }
            }
            if (item.type === 'error') { run.error = true; aiNotice(item.content || 'A execução falhou. Edite sua mensagem para tentar novamente.', true); }
        } else if (item.type === 'final') {
            run.final = true;
            run.messages.push({ role: 'assistant', content: String(item.content || ''), created_at: new Date().toISOString() });
            renderAgentChatHistory();
        }
    }
    try {
        const response = await fetch(`/api/projects/${run.projectId}/agent/run`, { method: 'POST', headers: { ...getHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt, history }), signal: run.controller.signal });
        if (!response.ok) throw new Error(`O servidor recusou a execução (HTTP ${response.status}). Confira o acesso e tente novamente.`);
        if (!response.body) throw new Error('O servidor não disponibilizou o fluxo da resposta.');
        reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        while (true) {
            const { done, value } = await reader.read();
            buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });
            buffer = buffer.replaceAll('\r\n', '\n');
            let boundary;
            while ((boundary = buffer.indexOf('\n\n')) !== -1) { consume(buffer.slice(0, boundary)); buffer = buffer.slice(boundary + 2); }
            if (done) { if (buffer.trim()) consume(buffer); break; }
        }
        if (!run.final && !run.error && !run.controller.signal.aborted) throw new Error('A conexão terminou antes da resposta final. Confira a atividade antes de repetir o pedido.');
    } catch (error) {
        const message = run.controller.signal.aborted ? 'Execução interrompida. Uma operação externa já iniciada pode continuar; confira a atividade antes de repetir.' : error.message;
        run.error = true;
        if (agentUI.run === run && aiSameProject(run.projectId)) { appendAgentMonitorEvent(null, null, { type: 'error', content: message }); run.workflow = state.agentWorkflowEvents; aiNotice(message, !run.controller.signal.aborted); }
        else run.workflow.push({ type: 'error', title: 'Execução interrompida', body: message, created_at: new Date().toISOString() });
    } finally {
        clearInterval(timer); reader?.releaseLock();
        await persistAgentHistory(run.projectId, run.messages.slice(-80), run.workflow.slice(-120));
        if (agentUI.run === run) { agentUI.run = null; aiRefresh(); input.focus(); }
    }
}

function aiSaveDraft() {
    if (!state.activeProjectId) return;
    try { sessionStorage.setItem(`okestre-agent-draft:${state.activeProjectId}`, aiElement('agent-user-prompt').value); } catch {}
}
function aiRenderAttachments() {
    aiElement('ai-attachments').innerHTML = agentUI.attachments.map((file, index) => `<span><i data-lucide="file-text"></i>${escapeHtml(file.name)}<small>${file.content.length.toLocaleString('pt-BR')} caracteres</small><button type="button" data-ai-remove="${index}" aria-label="Remover ${escapeHtml(file.name)}">×</button></span>`).join('');
    aiIcons();
}
async function aiAttachFiles(files) {
    const projectId = state.activeProjectId;
    if (!projectId || agentUI.run) return;
    for (const file of files) {
        if (agentUI.attachments.length >= 4) { aiNotice('Você pode incluir até quatro arquivos de texto por mensagem.', true); break; }
        if (file.size > 12000 || !/\.(txt|md|json|jsx?|tsx?|py|html|css|csv|sql|ya?ml|xml|log)$/i.test(file.name)) { aiNotice('Use arquivos de texto ou código de até 12 KB. Imagens, áudio e documentos binários não são suportados nesta conversa.', true); continue; }
        const content = await file.text();
        if (!aiSameProject(projectId) || agentUI.run) return;
        if (content.includes('\0')) { aiNotice('O arquivo contém dados binários e não pode ser anexado.', true); continue; }
        agentUI.attachments.push({ name: file.name, content });
    }
    aiRenderAttachments();
}

document.addEventListener('DOMContentLoaded', () => {
    const input = aiElement('agent-user-prompt');
    const chat = aiElement('agent-chat-history');
    if (matchMedia('(max-width:760px)').matches) { aiElement('tab-agent').classList.add('ai-inspector-collapsed'); aiElement('ai-toggle-inspector').setAttribute('aria-expanded', 'false'); }
    function setPrompt(value) { if (agentUI.run) return; input.value = value.slice(0, 10000); input.focus(); input.dispatchEvent(new Event('input', { bubbles: true })); }
    input.addEventListener('input', () => { input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 180) + 'px'; aiSaveDraft(); aiRefresh(); });
    input.addEventListener('keydown', event => {
        if (event.key === 'Enter' && !event.shiftKey && !event.isComposing && !event.defaultPrevented && !filteredMentionFiles.length) { event.preventDefault(); sendPromptToAgent(event); }
    });
    for (const id of ['ai-settings', 'ai-model-button']) aiElement(id).addEventListener('click', aiOpenSettings);
    aiElement('ai-stop').addEventListener('click', () => agentUI.run?.controller.abort());
    aiElement('ai-attach').addEventListener('click', () => aiElement('ai-file-input').click());
    aiElement('ai-file-input').addEventListener('change', async event => { try { await aiAttachFiles(event.target.files); } catch { aiNotice('Não foi possível ler o arquivo selecionado.', true); } finally { event.target.value = ''; } });
    aiElement('agent-chat-form').addEventListener('dragover', event => { if (event.dataTransfer.types.includes('Files')) { event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; } });
    aiElement('agent-chat-form').addEventListener('drop', async event => { if (event.dataTransfer.files.length) { event.preventDefault(); try { await aiAttachFiles(event.dataTransfer.files); } catch { aiNotice('Não foi possível ler o arquivo.', true); } } });
    aiElement('ai-active-file').addEventListener('click', () => { if (state.activeFilepath) setPrompt(input.value + `\nConsidere o arquivo do projeto: ${state.activeFilepath}\n`); });
    aiElement('ai-attachments').addEventListener('click', event => { const button = event.target.closest('[data-ai-remove]'); if (button && !agentUI.run) { agentUI.attachments.splice(Number(button.dataset.aiRemove), 1); aiRenderAttachments(); } });
    aiElement('ai-toggle-inspector').addEventListener('click', event => { const button = event.currentTarget; const collapsed = aiElement('tab-agent').classList.toggle('ai-inspector-collapsed'); button.setAttribute('aria-expanded', String(!collapsed)); });
    chat.addEventListener('scroll', () => { agentUI.follow = chat.scrollHeight - chat.scrollTop - chat.clientHeight < 90; aiElement('ai-scroll-bottom').hidden = agentUI.follow; });
    aiElement('ai-scroll-bottom').addEventListener('click', () => { agentUI.follow = true; chat.scrollTo({ top: chat.scrollHeight, behavior: 'smooth' }); });
    chat.addEventListener('click', async event => {
        const starter = event.target.closest('[data-ai-prompt]');
        if (starter) setPrompt(starter.dataset.aiPrompt);
        const reuse = event.target.closest('[data-ai-reuse]');
        if (reuse) setPrompt(state.agentChatMessages[Number(reuse.dataset.aiReuse)].content);
        const copy = event.target.closest('[data-ai-copy-code], [data-ai-copy-message]');
        if (copy) {
            const value = copy.hasAttribute('data-ai-copy-code') ? copy.closest('.ai-code-block').querySelector('code').textContent : state.agentChatMessages[Number(copy.dataset.aiCopyMessage)].content;
            try { await navigator.clipboard.writeText(value); const original = copy.innerHTML; copy.textContent = 'Copiado'; setTimeout(() => { if (copy.isConnected) copy.innerHTML = original; }, 1500); } catch { aiNotice('Não foi possível copiar. Selecione o texto e use Ctrl+C.', true); }
        }
    });
    aiElement('btn-agent-export').addEventListener('click', () => {
        const markdown = `# Conversa · ${state.activeProject?.name || 'Okestre'}\n\n` + state.agentChatMessages.map(message => `## ${message.role === 'user' ? 'Você' : 'Okestre'}\n\n${message.content}`).join('\n\n---\n\n');
        const url = URL.createObjectURL(new Blob([markdown], { type: 'text/markdown;charset=utf-8' }));
        const link = document.createElement('a'); link.href = url; link.download = 'okestre-conversa.md'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
    window.addEventListener('gitide:active-project-changed', () => {
        if (agentUI.run && !aiSameProject(agentUI.run.projectId)) window.okestreAgentUI.beforeProjectChange();
        try { input.value = sessionStorage.getItem(`okestre-agent-draft:${state.activeProjectId}`) || ''; } catch { input.value = ''; }
        aiRenderAttachments(); renderAgentChatHistory(); renderAgentWorkflowHistory();
        if (state.activeTab === 'tab-agent') loadAgentConfig();
    });
    renderAgentChatHistory(); renderAgentWorkflowHistory();
});
