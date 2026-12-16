/* Presentation-only navigation; existing tab buttons retain their handlers. */
(() => {
  function mount() {
    const sidebar = document.querySelector('.sidebar');
    const layout = document.querySelector('.main-layout');
    const nav = sidebar?.querySelector('.sidebar-nav');
    if (!nav || !layout || document.querySelector('.ok-activity-rail')) return;
    const groups = [...nav.querySelectorAll('.sidebar-category')];
    const rail = document.createElement('nav');
    rail.className = 'ok-activity-rail';
    rail.setAttribute('aria-label', 'Áreas do Okestre');
    const heading = document.createElement('div');
    heading.className = 'ok-context-heading';
    sidebar.insertBefore(heading, nav);
    const title = document.createElement('span');
    title.className = 'ok-page-title';
    document.querySelector('.topbar .brand')?.append(title);
    let selected = -1;
    const buttons = [];
    const builder = nav.querySelector('.nav-item[data-tab="tab-builder-visual"]');
    const builderLabel = builder?.querySelector('.nav-label')?.textContent.trim() || 'Builder Visual';
    let lastContextTab = nav.querySelector('.nav-item.active:not([data-tab="tab-builder-visual"])') || groups[0]?.querySelector('.nav-item:not([data-tab="tab-builder-visual"])');
    if (builder) {
      builder.classList.add('ok-activity-button');
      builder.type = 'button';
      builder.setAttribute('aria-label', builderLabel);
      builder.setAttribute('aria-pressed', 'false');
      // Local SVG: no CDN or Lucide initialization required for this activity.
      builder.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 9v12"/></svg>';
    }
    const flow = nav.querySelector('.nav-item[data-tab="tab-flowcharts"]');
    if (flow) {
      flow.classList.add('ok-activity-button');
      flow.type = 'button';
      flow.title = 'Fluxogramas';
      flow.setAttribute('aria-label', 'Fluxogramas');
      flow.setAttribute('aria-pressed', 'false');
      flow.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="8" y="2.5" width="8" height="5" rx="1"/><rect x="2.5" y="16.5" width="7" height="5" rx="1"/><rect x="14.5" y="16.5" width="7" height="5" rx="1"/><path d="M12 7.5v5M6 16.5v-4h12v4"/></svg>';
    }
    const settings = nav.querySelector('.nav-item[data-tab="tab-settings"]');
    if (settings) {
      settings.classList.add('ok-activity-button');
      settings.setAttribute('aria-pressed', 'false');
      settings.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.08a2 2 0 0 1 1 1.73v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.38a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.51a2 2 0 0 1 1-1.73l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></svg>';
    }
    function choose(index) {
      const harnessVisible = index >= 0 && !!groups[index]?.querySelector('[data-tab="tab-sdd"].active');
      document.body.classList.toggle('harness-context-active', harnessVisible);
      const harnessContext = document.getElementById('harness-context');
      if (harnessContext) harnessContext.hidden = !harnessVisible;
      selected = index;
      groups.forEach((group, i) => { group.hidden = index !== -1 && i !== index; });
      buttons.forEach((button, i) => button.setAttribute('aria-pressed', String(i - 1 === index)));
      builder?.setAttribute('aria-pressed', String(index === -2));
      flow?.setAttribute('aria-pressed', String(index === -3));
      settings?.setAttribute('aria-pressed', String(index === -4));
      heading.textContent = index < 0 ? (index === -1 ? 'Todas as áreas' : '') : labels[index];
    }
    const labels = groups.map(group => group.querySelector('.sidebar-category-title')?.textContent.replace(/^\d+\.\s*/, '').trim() || 'Área');
    const icons = ['layout-grid', 'folder-open', 'terminal', 'database', 'check-check', 'bot', 'file-check', 'search'];
    ['Todas as áreas', ...labels].forEach((label, i) => {
      const button = document.createElement('button');
      button.type = 'button'; button.className = 'ok-activity-button';
      button.dataset.okTip = ''; button.setAttribute('aria-label', label);
      const icon = document.createElement('i'); icon.dataset.lucide = icons[i] || 'folder';
      button.append(icon); rail.append(button); buttons.push(button);
      button.addEventListener('click', () => {
        const wasBuilder = builder?.classList.contains('active') || flow?.classList.contains('active') || settings?.classList.contains('active');
        choose(i - 1);
        if (i === 0 && wasBuilder) lastContextTab?.click();
        if (i > 0) {
          const group = groups[i - 1];
          (group.querySelector('.nav-item.active') || group.querySelector('.nav-item'))?.click();
        }
      });
    });
    // Move the existing tab button rather than duplicate it: all existing
    // tab handlers, project checks and persisted tab IDs remain intact.
    if (builder) rail.insertBefore(builder, buttons[2] || null);
    if (flow) rail.insertBefore(flow, buttons[2] || null);
    if (settings) rail.append(settings);
    layout.insertBefore(rail, document.querySelector('.ok-workspace-surface'));
    function sync() {
      if (!nav.querySelector('[data-tab="tab-sdd"].active')) {
        document.body.classList.remove('harness-context-active');
        const harnessContext = document.getElementById('harness-context');
        if (harnessContext) harnessContext.hidden = true;
      }
      if (settings?.classList.contains('active')) { title.textContent = 'Configurações'; choose(-4); return; }
      if (builder?.classList.contains('active')) {
        title.textContent = builderLabel;
        choose(-2);
        return;
      }
      if (flow?.classList.contains('active')) { title.textContent = 'Fluxogramas'; choose(-3); return; }
      const active = nav.querySelector('.nav-item.active');
      if (active) lastContextTab = active;
      title.textContent = active?.querySelector('.nav-label')?.textContent || active?.textContent.trim() || 'Workspace';
      const group = active?.closest('.sidebar-category');
      if (active?.dataset.tab === 'tab-sdd' && group) choose(groups.indexOf(group));
      else if (selected !== -1 && group && groups.indexOf(group) !== selected) choose(groups.indexOf(group));
      else if (selected === -2 || selected === -3 || selected === -4) choose(-1);
    }
    const observer = new MutationObserver(sync);
    observer.observe(nav, { subtree: true, attributes: true, attributeFilter: ['class'] });
    if (builder) observer.observe(builder, { attributes: true, attributeFilter: ['class'] });
    if (flow) observer.observe(flow, { attributes: true, attributeFilter: ['class'] });
    if (settings) observer.observe(settings, { attributes: true, attributeFilter: ['class'] });
    choose(-1); sync();
    if (typeof window.refreshLucideIcons === 'function') window.refreshLucideIcons();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();
})();
