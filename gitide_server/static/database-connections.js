(() => {
  'use strict';
  const labels = {supabase: 'Supabase', neon: 'Neon', postgresql: 'PostgreSQL', mysql: 'MySQL'};
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  document.addEventListener('DOMContentLoaded', () => {
    const root = document.getElementById('db-connections-hub');
    if (!root) return;
    root.innerHTML = `<header class="dbc-header"><div><span class="dbc-eyebrow">DADOS + INTELIGÊNCIA ARTIFICIAL</span>
      <h2>Seus bancos, conectados ao projeto</h2><p>Conecte uma vez. Consulte os dados e deixe a IA entender sua estrutura.</p></div>
      <button class="btn btn-secondary" data-refresh>Atualizar conexões</button></header>
      <div class="dbc-project" data-project>Selecione um projeto para começar.</div>
      <div class="dbc-providers">${Object.entries(labels).map(([id, label]) => `<button class="dbc-provider" data-provider="${id}"><span class="dbc-logo dbc-${id}" aria-hidden="true">${id === 'supabase' ? 'ϟ' : id === 'neon' ? 'N' : id === 'postgresql' ? 'P' : 'M'}</span><strong>${label}</strong><span>${['supabase','neon'].includes(id) ? 'Autorizar no navegador' : 'URL ou dados da conexão'}</span><span class="dbc-provider-action">Conectar →</span></button>`).join('')}</div>
      <p class="dbc-note">A IA acessa somente as conexões habilitadas neste projeto, em modo de leitura. Resultados consultados são enviados ao modelo configurado; credenciais ficam criptografadas no aplicativo.</p>
      <p role="status" aria-live="polite" data-message></p>
      <section class="dbc-oauth" data-oauth hidden><h3 data-oauth-title>Conectando conta</h3><p data-oauth-status></p>
        <a class="btn btn-primary" data-authorize target="_blank" rel="noopener noreferrer" hidden>Autorizar no provedor ↗</a>
        <label data-cloud-selection hidden>Projeto autorizado<select data-cloud-project></select></label>
        <button class="btn btn-primary" data-bind hidden>Conectar e habilitar IA</button><button class="btn btn-secondary" data-cancel-oauth>Cancelar</button></section>
      <div class="dbc-section-heading"><h3>Conexões do projeto</h3><span data-count>0 conexões</span></div>
      <div class="dbc-list" data-items></div>
      <section class="dbc-query" data-query-panel hidden><h3>Explorar conexão</h3><label>Banco<select data-query-connection></select></label>
        <label>Consulta SQL <span class="dbc-muted">Somente leitura · até 200 linhas / 64 KB</span><textarea data-sql spellcheck="false" rows="4">SELECT 1 AS connected</textarea></label>
        <div class="dbc-actions"><button class="btn btn-primary" data-run>Executar consulta</button><button class="btn btn-secondary" data-schema>Ver estrutura</button></div>
        <div data-results class="dbc-results" role="region" aria-label="Resultado da consulta" tabindex="0"></div></section>
      <dialog class="dbc-dialog" aria-labelledby="dbc-form-title"><form><h2 id="dbc-form-title">Conectar banco</h2><p>Teste a conexão e disponibilize os dados ao projeto.</p>
        <label>Nome da conexão<input name="name" required maxlength="100" placeholder="Ex.: Desenvolvimento"></label>
        <label>Como deseja conectar?<select name="input_mode"><option value="url">Colar URL de conexão</option><option value="fields">Preencher os dados</option></select></label>
        <label data-url-field>URL de conexão<input name="url" type="password" autocomplete="off" required placeholder="postgresql://usuario:senha@host:5432/banco"></label>
        <div class="dbc-fields" data-direct-fields hidden><label>Host<input name="host" autocomplete="off"></label><label>Porta<input name="port" type="number" min="1" max="65535"></label>
          <label>Banco<input name="database" autocomplete="off"></label><label>Usuário<input name="username" autocomplete="off"></label><label>Senha<input name="password" type="password" autocomplete="new-password"></label></div>
        <label class="dbc-check"><input name="ai_enabled" type="checkbox" checked> Permitir que a IA consulte este banco</label>
        <label class="dbc-check"><input name="local_no_tls" type="checkbox"> Banco local sem TLS (somente localhost)</label>
        <p class="dbc-note">Conexões externas usam TLS com verificação de certificado. Nenhuma senha é enviada ao modelo de IA.</p>
        <p data-form-error role="alert"></p><footer><button class="btn btn-secondary" type="button" data-close>Cancelar</button><button class="btn btn-primary" type="submit">Testar e conectar</button></footer>
      </form></dialog>`;
    const find = s => root.querySelector(s), dialog = find('dialog'), form = find('form');
    let projectId = null, csrf = '', items = [], provider = '', pending = null, generation = 0, busy = false;
    const message = text => { find('[data-message]').textContent = text; };
    async function api(path = '', method = 'GET', body, pid = projectId, token = csrf) {
      if (!pid) throw new Error('Selecione um projeto.');
      const res = await fetch(`/api/projects/${pid}/database-connections${path}`, {method, credentials:'same-origin',
        headers:{'Content-Type':'application/json','X-CSRF-Token':token}, body:body === undefined ? undefined : JSON.stringify(body)});
      if (!res.headers.get('content-type')?.includes('application/json')) throw new Error('Sessão expirada. Entre novamente no Okestre.');
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Não foi possível concluir a operação.');
      return data;
    }
    async function action(fn) {
      if (busy) return;
      busy = true;
      const buttons = [...root.querySelectorAll('button')];
      const disabled = buttons.map(b => b.disabled);
      buttons.forEach(b => { b.disabled = true; });
      try { await fn(); } catch (error) { (dialog.open ? find('[data-form-error]') : find('[data-message]')).textContent = error.message; }
      finally { busy = false; buttons.forEach((b, i) => { if (b.isConnected) b.disabled = b.hasAttribute('data-provider') ? b.dataset.blocked === 'true' : disabled[i]; }); }
    }
    function render() {
      find('[data-count]').textContent = `${items.length} ${items.length === 1 ? 'conexão' : 'conexões'}`;
      find('[data-items]').innerHTML = items.length ? items.map(item => `<article class="dbc-item"><div><strong>${escape(item.name)}</strong><p>${labels[item.provider]} · ${escape(item.database || item.remote_project || '')} · Somente leitura</p></div><span class="dbc-badge ${item.ai_enabled ? 'dbc-on' : ''}">${item.ai_enabled ? 'IA habilitada' : 'IA desabilitada'}</span><div class="dbc-actions"><button class="btn btn-secondary" data-test="${item.id}">Testar</button><button class="btn btn-secondary" data-toggle="${item.id}">${item.ai_enabled ? 'Desabilitar IA' : 'Habilitar IA'}</button><button class="btn btn-secondary" data-remove="${item.id}">Desconectar</button></div></article>`).join('') : '<div class="dbc-empty"><strong>Nenhum banco conectado</strong><p>Escolha um provedor acima. Após conectar, a IA poderá descobrir tabelas e consultar seus dados.</p></div>';
      find('[data-query-panel]').hidden = !items.length;
      const selected = find('[data-query-connection]').value;
      find('[data-query-connection]').innerHTML = items.map(item => `<option value="${item.id}">${escape(item.name)} · ${labels[item.provider]}</option>`).join('');
      if (items.some(i => i.id === selected)) find('[data-query-connection]').value = selected;
    }
    async function refresh() {
      const pid = projectId, gen = generation;
      if (!pid) { items = []; render(); return; }
      const data = await api();
      if (gen !== generation) return;
      csrf = data.csrf_token; items = data.items; render();
      root.querySelectorAll('[data-provider="supabase"],[data-provider="neon"]').forEach(b => {
        b.disabled = !data.browser_oauth;
        b.dataset.blocked = String(!data.browser_oauth);
        b.title = data.browser_oauth ? '' : 'Autorização pelo navegador disponível no Okestre Desktop local. Use PostgreSQL com URL neste servidor.';
      });
    }
    async function cancel() {
      const old = pending; pending = null;
      find('[data-oauth]').hidden = true;
      if (old) await api(`/${old.id}/cancel`, 'POST', {}, old.pid, old.csrf).catch(() => {});
    }
    async function poll(item) {
      if (pending !== item || item.gen !== generation) return;
      try {
        const data = await api(`/${item.id}`, 'GET');
        if (pending !== item || item.gen !== generation) return;
        if (data.status === 'error') { find('[data-oauth-status]').textContent = data.detail; return; }
        if (data.status === 'authorize') {
          find('[data-oauth-status]').textContent = 'Autorize o acesso no navegador. Depois, selecione o projeto aqui.';
          const link = find('[data-authorize]');
          const url = new URL(data.authorization_url);
          if (url.protocol !== 'https:') throw new Error('URL de autorização inválida.');
          link.href = url.href; link.hidden = false;
          if (!item.opened) { item.opened = true; window.open(url.href, '_blank', 'noopener,noreferrer'); }
        }
        if (data.status === 'ready') {
          find('[data-authorize]').hidden = true;
          find('[data-oauth-status]').textContent = data.projects.length ? 'Conta autorizada. Escolha o projeto que ficará disponível para a IA.' : 'Nenhum projeto acessível nesta autorização. Confira as permissões no provedor.';
          find('[data-cloud-project]').innerHTML = data.projects.map(p => `<option value="${escape(p.id)}">${escape(p.name)} · ${escape(p.id)}</option>`).join('');
          find('[data-cloud-selection]').hidden = !data.projects.length;
          find('[data-bind]').hidden = !data.projects.length;
          return;
        }
        setTimeout(() => poll(item), 1200);
      } catch (error) { if (pending === item) find('[data-oauth-status]').textContent = error.message; }
    }
    function results(data) {
      let rows = data.rows || data.result?.rows || [], columns = data.columns || [];
      if (rows.length && !Array.isArray(rows[0])) { columns = Object.keys(rows[0]); rows = rows.map(r => columns.map(c => r[c])); }
      find('[data-results]').innerHTML = rows.length ? `<table><thead><tr>${columns.map(c => `<th>${escape(c)}</th>`).join('')}</tr></thead><tbody>${rows.slice(0,200).map(row => `<tr>${row.map(v => `<td>${escape(typeof v === 'object' && v !== null ? JSON.stringify(v) : v)}</td>`).join('')}</tr>`).join('')}</tbody></table>` : `<pre>${escape(JSON.stringify(data,null,2))}</pre>`;
      message(data.truncated ? 'Resultado limitado. Refine a consulta para obter mais detalhes.' : 'Consulta concluída.');
    }
    root.addEventListener('click', event => {
      const button = event.target.closest('button'); if (!button) return;
      if (button.hasAttribute('data-close')) { dialog.close(); form.reset(); return; }
      if (button.hasAttribute('data-cancel-oauth')) { cancel(); return; }
      if (button.hasAttribute('data-refresh')) { action(refresh); return; }
      if (button.dataset.provider) action(async () => {
        if (!projectId) throw new Error('Selecione um projeto.');
        provider = button.dataset.provider; message('');
        if (['supabase','neon'].includes(provider)) {
          await cancel();
          find('[data-oauth]').hidden = false; find('[data-authorize]').hidden = true;
          find('[data-cloud-selection]').hidden = true; find('[data-bind]').hidden = true;
          find('[data-oauth-title]').textContent = `Conectar ${labels[provider]}`;
          find('[data-oauth-status]').textContent = 'Preparando autorização segura…';
          const pid = projectId, token = csrf, gen = generation;
          const started = await api('/actions/authorize', 'POST', {provider});
          if (gen !== generation) { await api(`/${started.id}/cancel`, 'POST', {}, pid, token).catch(() => {}); return; }
          pending = {...started, pid, csrf:token, gen}; poll(pending);
        } else {
          form.reset(); find('[data-form-error]').textContent = ''; find('#dbc-form-title').textContent = `Conectar ${labels[provider]}`;
          form.elements.port.value = provider === 'mysql' ? 3306 : 5432;
          form.elements.url.placeholder = `${provider}://usuario:senha@host:${form.elements.port.value}/banco`;
          form.elements.input_mode.dispatchEvent(new Event('change')); dialog.showModal();
        }
      });
      if (button.hasAttribute('data-bind')) action(async () => {
        const gen = generation;
        await api('/actions/cloud', 'POST', {authorization_id:pending.id, remote_project:find('[data-cloud-project]').value, ai_enabled:true});
        if (gen !== generation) return;
        pending = null; find('[data-oauth]').hidden = true; await refresh(); message('Banco conectado. A IA já pode consultar esta conexão na próxima mensagem.');
      });
      if (button.dataset.test) action(async () => { await api(`/${button.dataset.test}/test`, 'POST', {}); message('Conexão validada com uma consulta de leitura.'); });
      if (button.dataset.toggle) action(async () => { const item = items.find(i => i.id === button.dataset.toggle); await api(`/${item.id}/ai`, 'POST', {enabled:!item.ai_enabled}); await refresh(); });
      if (button.dataset.remove) action(async () => { await api(`/${button.dataset.remove}`, 'DELETE'); await refresh(); find('[data-results]').textContent = ''; message('Conexão removida do Okestre. Para revogar o consentimento da conta, use o painel do provedor.'); });
      if (button.hasAttribute('data-run') || button.hasAttribute('data-schema')) action(async () => {
        const gen = generation, path = button.hasAttribute('data-schema') ? 'schema' : 'query';
        message('Consultando…'); const data = await api(`/${find('[data-query-connection]').value}/${path}`, 'POST', {query:find('[data-sql]').value});
        if (gen === generation) results(data);
      });
    });
    form.elements.input_mode.addEventListener('change', () => {
      const url = form.elements.input_mode.value === 'url';
      find('[data-url-field]').hidden = !url; find('[data-direct-fields]').hidden = url;
      form.elements.url.required = url; form.elements.url.disabled = !url;
      ['host','port','database','username','password'].forEach(k => { form.elements[k].required = !url; form.elements[k].disabled = url; });
    });
    form.addEventListener('submit', event => {
      event.preventDefault(); action(async () => {
        const gen = generation, data = Object.fromEntries(new FormData(form)); delete data.input_mode;
        data.provider = provider; data.ai_enabled = form.elements.ai_enabled.checked; data.local_no_tls = form.elements.local_no_tls.checked;
        find('[data-form-error]').textContent = 'Testando conexão…';
        await api('', 'POST', data);
        if (gen !== generation) return;
        dialog.close(); form.reset(); await refresh(); message('Conexão testada e salva. Disponível para a IA conforme a permissão escolhida.');
      });
    });
    dialog.addEventListener('close', () => form.reset());
    window.addEventListener('gitide:active-project-changed', event => {
      const next = event.detail.projectId;
      if (next === projectId) return;
      cancel(); generation++; projectId = next; csrf = ''; items = []; render(); dialog.close();
      find('[data-results]').textContent = ''; find('[data-sql]').value = 'SELECT 1 AS connected'; message('');
      find('[data-project]').textContent = next ? `Projeto: ${event.detail.project?.name || next}` : 'Selecione um projeto para começar.';
      refresh().catch(error => message(error.message));
    });
    render();
  });
})();
