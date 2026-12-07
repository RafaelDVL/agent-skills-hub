import { escapeHtml, renderMarkdown } from './markdown.js';

const state = {
  projects: [],
  discovered: [],
  activeProject: null,
  data: null,
  filter: 'all',
  ecoFilter: 'all',
  viewMode: localStorage.getItem('ash-view-mode') || 'cards',
  sortBy: localStorage.getItem('ash-sort-by') || 'name',
  includeGlobal: localStorage.getItem('ash-include-global') === 'true',
  search: '',
  activeDoc: null, // { item, copyIndex, currentFilePath, extraFileRel, docData, mode: 'view'|'edit', dirty: false }
};

const els = {
  projectMeta: document.getElementById('projectMeta'),
  projectSelect: document.getElementById('projectSelect'),
  btnManageProjects: document.getElementById('btnManageProjects'),
  btnSync: document.getElementById('btnSync'),
  btnCreate: document.getElementById('btnCreate'),
  btnRefresh: document.getElementById('btnRefresh'),
  btnTheme: document.getElementById('btnTheme'),
  kpiAll: document.getElementById('kpiAll'),
  kpiSkills: document.getElementById('kpiSkills'),
  kpiRules: document.getElementById('kpiRules'),
  kpiAgents: document.getElementById('kpiAgents'),
  kpiRoot: document.getElementById('kpiRoot'),
  kpiAlerts: document.getElementById('kpiAlerts'),
  searchInput: document.getElementById('searchInput'),
  toggleGlobal: document.getElementById('toggleGlobal'),
  ecoFilter: document.getElementById('ecoFilter'),
  sortSelect: document.getElementById('sortSelect'),
  contentArea: document.getElementById('contentArea'),
  docDialog: document.getElementById('docDialog'),
  docTitle: document.getElementById('docTitle'),
  docSubtitle: document.getElementById('docSubtitle'),
  btnModeView: document.getElementById('btnModeView'),
  btnModeEdit: document.getElementById('btnModeEdit'),
  btnSaveDoc: document.getElementById('btnSaveDoc'),
  btnDocVSCode: document.getElementById('btnDocVSCode'),
  btnDocExplorer: document.getElementById('btnDocExplorer'),
  btnDocDelete: document.getElementById('btnDocDelete'),
  btnCloseDoc: document.getElementById('btnCloseDoc'),
  docCopyTabs: document.getElementById('docCopyTabs'),
  docAlerts: document.getElementById('docAlerts'),
  docMetaStrip: document.getElementById('docMetaStrip'),
  docExtrasBar: document.getElementById('docExtrasBar'),
  docViewPane: document.getElementById('docViewPane'),
  docMarkdown: document.getElementById('docMarkdown'),
  docEditPane: document.getElementById('docEditPane'),
  docTextarea: document.getElementById('docTextarea'),
  docLivePreview: document.getElementById('docLivePreview'),
  createDialog: document.getElementById('createDialog'),
  createForm: document.getElementById('createForm'),
  btnCloseCreate: document.getElementById('btnCloseCreate'),
  btnCancelCreate: document.getElementById('btnCancelCreate'),
  createKind: document.getElementById('createKind'),
  createEco: document.getElementById('createEco'),
  createSlug: document.getElementById('createSlug'),
  createDescField: document.getElementById('createDescField'),
  createDesc: document.getElementById('createDesc'),
  createTriggerField: document.getElementById('createTriggerField'),
  createTrigger: document.getElementById('createTrigger'),
  createBody: document.getElementById('createBody'),
  deleteDialog: document.getElementById('deleteDialog'),
  deleteTitle: document.getElementById('deleteTitle'),
  deleteBody: document.getElementById('deleteBody'),
  btnConfirmDelete: document.getElementById('btnConfirmDelete'),
  projectDialog: document.getElementById('projectDialog'),
  btnCloseProjectDialog: document.getElementById('btnCloseProjectDialog'),
  addProjectForm: document.getElementById('addProjectForm'),
  newProjectPath: document.getElementById('newProjectPath'),
  savedProjectsList: document.getElementById('savedProjectsList'),
  discoveredProjectsList: document.getElementById('discoveredProjectsList'),
  toastRegion: document.getElementById('toastRegion'),
  srAnnouncements: document.getElementById('srAnnouncements'),
};

const ECO_OPTIONS_BY_KIND = {
  skill: [
    { value: 'claude', label: '.claude/skills (principal)' },
    { value: 'agents', label: '.agents/skills' },
    { value: 'cursor', label: '.cursor/skills' },
    { value: 'agent', label: '.agent/skills' },
    { value: 'codex', label: '.codex/skills' },
  ],
  rule: [
    { value: 'agent', label: '.agent/rules' },
    { value: 'claude', label: '.claude/rules' },
    { value: 'cursor', label: '.cursor/rules' },
  ],
  agent: [
    { value: 'claude', label: '.claude/agents' },
    { value: 'agent', label: '.agent/agents' },
  ],
};

async function api(url, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (options.method && options.method !== 'GET') {
    headers['Content-Type'] = 'application/json';
    headers['X-Requested-With'] = 'agent-skills-hub';
  }
  const res = await fetch(url, { ...options, headers });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(payload.error || `Erro HTTP ${res.status}`);
  return payload;
}

function formatTokens(n) {
  if (!n) return '0 tok';
  if (n >= 1000) return `~${(n / 1000).toFixed(1)}k tok`;
  return `~${n} tok`;
}

function formatRelative(iso) {
  if (!iso) return '—';
  const diffMs = Date.now() - new Date(iso).getTime();
  if (Number.isNaN(diffMs)) return '—';
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'agora';
  if (mins < 60) return `há ${mins} min`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `há ${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `há ${days}d`;
  const months = Math.floor(days / 30);
  return `há ${months}m`;
}

function formatDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

function showToast(message, type = 'info') {
  const toast = document.createElement('div');
  toast.className = `toast is-${type}`;
  toast.setAttribute('popover', 'manual');

  const span = document.createElement('span');
  span.textContent = message;

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'btn btn-ghost btn-sm';
  closeBtn.textContent = '✕';
  closeBtn.setAttribute('aria-label', 'Fechar notificação');
  closeBtn.addEventListener('click', removeToast);

  toast.append(span, closeBtn);
  els.toastRegion.appendChild(toast);
  toast.style.bottom = `${16 + (els.toastRegion.children.length - 1) * 56}px`;

  if (typeof toast.showPopover === 'function') toast.showPopover();
  if (typeof document.ariaNotify === 'function') document.ariaNotify(message);
  else els.srAnnouncements.textContent = message;

  const timer = setTimeout(() => {
    if (!toast.contains(document.activeElement)) removeToast();
  }, 4500);

  function removeToast() {
    clearTimeout(timer);
    if (typeof toast.hidePopover === 'function' && toast.matches(':popover-open')) toast.hidePopover();
    toast.remove();
  }
}

function setupThemeToggle() {
  const meta = document.querySelector('meta[name="color-scheme"]');
  const getSystem = () => (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');

  els.btnTheme.addEventListener('click', () => {
    const stored = localStorage.getItem('ash-color-scheme');
    const rendered = stored || getSystem();
    const target = rendered === 'dark' ? 'light' : 'dark';
    if (target === getSystem()) {
      localStorage.removeItem('ash-color-scheme');
      meta.content = 'light dark';
    } else {
      localStorage.setItem('ash-color-scheme', target);
      meta.content = target;
    }
  });

  window.addEventListener('storage', (e) => {
    if (e.key === 'ash-color-scheme') meta.content = e.newValue || 'light dark';
  });
}

async function loadProjects() {
  const res = await api('/api/projects');
  state.projects = res.projects || [];
  state.discovered = res.discovered || [];
  state.activeProject = res.activeProject;

  els.projectSelect.innerHTML = '';
  if (state.projects.length === 0) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = 'Nenhum projeto';
    els.projectSelect.appendChild(opt);
    return;
  }
  for (const p of state.projects) {
    const opt = document.createElement('option');
    opt.value = p.path;
    opt.textContent = p.name;
    opt.title = p.path;
    opt.selected = state.activeProject && p.path.toLowerCase() === state.activeProject.toLowerCase();
    els.projectSelect.appendChild(opt);
  }
}

async function inspectWorkspace() {
  els.btnRefresh.disabled = true;
  els.contentArea.innerHTML = '<div class="loading-state">Escaneando skills, rules e agents…</div>';

  try {
    const params = new URLSearchParams({ global: String(state.includeGlobal) });
    if (state.activeProject) params.set('project', state.activeProject);
    state.data = await api(`/api/inspect?${params.toString()}`);
    renderAll();
  } catch (err) {
    els.contentArea.innerHTML = `<div class="empty-state">${escapeHtml(err.message)}</div>`;
    showToast(err.message, 'error');
  } finally {
    els.btnRefresh.disabled = false;
  }
}

function getVisibleItems() {
  if (!state.data) return [];
  const q = state.search.trim().toLowerCase();

  const filtered = state.data.items.filter((item) => {
    if (state.filter === 'alerts' && item.issues.length === 0) return false;
    if (['skill', 'rule', 'agent', 'root'].includes(state.filter) && item.kind !== state.filter) return false;

    if (state.ecoFilter === 'global' && item.scope !== 'global') return false;
    if (state.ecoFilter !== 'all' && state.ecoFilter !== 'global' && !item.ecosystems.includes(state.ecoFilter)) {
      return false;
    }

    if (q) {
      const hay = [
        item.title,
        item.slug,
        item.description,
        item.ecosystems.join(' '),
        item.primaryCopy?.relPath || '',
        JSON.stringify(item.frontmatter || {}),
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return filtered.sort((a, b) => {
    if (state.sortBy === 'recent') {
      const ta = a.stats?.updatedAt ? new Date(a.stats.updatedAt).getTime() : 0;
      const tb = b.stats?.updatedAt ? new Date(b.stats.updatedAt).getTime() : 0;
      return tb - ta;
    }
    if (state.sortBy === 'alerts') {
      if (b.issues.length !== a.issues.length) return b.issues.length - a.issues.length;
      return a.title.localeCompare(b.title, 'pt-BR');
    }
    if (state.sortBy === 'size') {
      return (b.stats?.approxTokens || 0) - (a.stats?.approxTokens || 0);
    }
    return a.title.localeCompare(b.title, 'pt-BR');
  });
}

function kindBadge(kind) {
  const labels = { skill: 'Skill', rule: 'Rule', agent: 'Agent', root: 'Raiz' };
  return `<span class="badge badge-${kind}">${labels[kind] || kind}</span>`;
}

function syncOrHealthBadge(item) {
  const hasError = item.issues.some((i) => i.severity === 'error');
  if (hasError) return '<span class="badge badge-danger">⚠ Erro YAML</span>';
  if (item.syncStatus === 'out-of-sync') return '<span class="badge badge-warn">⚠ Dessincronizada</span>';
  if (item.syncStatus === 'missing-mirror' || item.syncStatus === 'mirror-only') {
    return '<span class="badge badge-warn">⚠ Falta espelho</span>';
  }
  if (item.syncStatus === 'legacy-only') return '<span class="badge badge-warn">Legado</span>';
  if (item.syncStatus === 'unified') return '<span class="badge badge-safe">✓ Unificada</span>';
  if (item.syncStatus === 'synced') return '<span class="badge badge-safe">✓ Sincronizada</span>';
  return '';
}

function renderAll() {
  if (!state.data) return;
  const { summary, projectPath, durationMs, canSync, unifiedViaManifest } = state.data;
  const modeTag = unifiedViaManifest ? ' · pasta única (.agents/skills.json)' : '';
  els.projectMeta.textContent = `${projectPath || 'Somente escopo global'}${modeTag} · ${summary.total} itens · ${durationMs}ms`;

  els.kpiAll.textContent = summary.total;
  els.kpiSkills.textContent = summary.skills;
  els.kpiRules.textContent = summary.rules;
  els.kpiAgents.textContent = summary.agents;
  els.kpiRoot.textContent = summary.root;
  els.kpiAlerts.textContent = summary.alerts;

  document.querySelector('.kpi-card[data-filter="alerts"]').classList.toggle('has-alert', summary.alerts > 0);

  els.btnSync.hidden = !canSync;
  els.btnSync.classList.toggle('btn-warn', summary.outOfSync > 0);
  els.btnSync.classList.toggle('btn-secondary', summary.outOfSync === 0);
  els.btnSync.textContent = summary.outOfSync > 0 ? `↻ Sincronizar (${summary.outOfSync})` : '↻ Sincronizar';

  renderItems();
}

function renderItems() {
  const items = getVisibleItems();
  if (items.length === 0) {
    els.contentArea.innerHTML = '<div class="empty-state">Nenhum item encontrado com os filtros atuais.</div>';
    return;
  }

  if (state.viewMode === 'list') {
    els.contentArea.innerHTML = `<div class="list-shell">${items
      .map((item) => {
        const ecoBadges = item.ecosystems.map((e) => `<span class="badge badge-eco">${escapeHtml(e)}</span>`).join('');
        const scopeBadge = item.scope === 'global' ? '<span class="badge badge-global">Global</span>' : '';
        return `
          <div class="list-row" data-open-id="${escapeHtml(item.id)}" tabindex="0" role="button">
            <div>
              <div class="card-pills" style="margin-bottom:4px;">
                ${kindBadge(item.kind)} ${scopeBadge} ${syncOrHealthBadge(item)}
              </div>
              <strong>${escapeHtml(item.title)}</strong>
              <div class="card-slug">${escapeHtml(item.primaryCopy.relPath)}</div>
            </div>
            <div class="muted" style="font-size:12.5px;">${escapeHtml(item.description || 'Sem descrição')}</div>
            <div class="card-pills">${ecoBadges}</div>
            <div class="muted" style="font-size:12px;white-space:nowrap;">${formatTokens(item.stats?.approxTokens)} · ${formatRelative(item.stats?.updatedAt)}</div>
          </div>
        `;
      })
      .join('')}</div>`;
    return;
  }

  els.contentArea.innerHTML = `<div class="cards-grid">${items
    .map((item) => {
      const hasError = item.issues.some((i) => i.severity === 'error');
      const hasWarn = !hasError && item.issues.some((i) => i.severity === 'warn');
      const stateCls = hasError ? 'has-error' : hasWarn ? 'has-warn' : '';
      const ecoBadges = item.ecosystems.map((e) => `<span class="badge badge-eco">${escapeHtml(e)}</span>`).join('');
      const scopeBadge = item.scope === 'global' ? '<span class="badge badge-global">Global</span>' : '';
      const extrasBadge = item.extraFilesCount > 0 ? `<span class="badge badge-eco">📎 ${item.extraFilesCount}</span>` : '';

      return `
        <button type="button" class="skill-card ${stateCls}" data-open-id="${escapeHtml(item.id)}">
          <div class="card-top">
            <div class="card-pills">${kindBadge(item.kind)} ${scopeBadge}</div>
            <div class="card-pills">${syncOrHealthBadge(item)}</div>
          </div>
          <div>
            <h2 class="card-title">${escapeHtml(item.title)}</h2>
            <div class="card-slug">${escapeHtml(item.primaryCopy.relPath)}</div>
          </div>
          <p class="card-desc">${escapeHtml(item.description || 'Clique para visualizar o conteúdo completo.')}</p>
          <div class="card-pills">${ecoBadges} ${extrasBadge}</div>
          <div class="card-footer">
            <span>${formatTokens(item.stats?.approxTokens)} · ${item.stats?.lines || 0} linhas</span>
            <span>${formatRelative(item.stats?.updatedAt)}</span>
          </div>
        </button>
      `;
    })
    .join('')}</div>`;
}

/* Reader & Editor Modal */
async function openDocumentModal(item, copyIndex = 0, extraFile = null) {
  const copy = item.copies[copyIndex] || item.primaryCopy;
  const targetFile = extraFile ? extraFile.path : copy.filePath;

  try {
    const params = new URLSearchParams({ file: targetFile });
    if (state.activeProject) params.set('project', state.activeProject);
    const docData = await api(`/api/read?${params.toString()}`);

    state.activeDoc = {
      item,
      copyIndex,
      currentFilePath: targetFile,
      extraFileRel: extraFile ? extraFile.rel : null,
      docData,
      mode: 'view',
      dirty: false,
    };

    renderDocModal();
    if (!els.docDialog.open) els.docDialog.showModal();
  } catch (err) {
    showToast(`Erro ao abrir arquivo: ${err.message}`, 'error');
  }
}

function renderDocModal() {
  const ctx = state.activeDoc;
  if (!ctx) return;
  const { item, copyIndex, extraFileRel, docData, mode } = ctx;
  const copy = item.copies[copyIndex] || item.primaryCopy;

  els.docTitle.textContent = extraFileRel ? `${item.title} / ${extraFileRel}` : item.title;
  els.docSubtitle.textContent = extraFileRel ? `${copy.relPath.replace(/SKILL\.md$/i, extraFileRel)}` : copy.relPath;

  // Copy tabs (if multiple ecosystems have this skill)
  if (item.copies.length > 1) {
    els.docCopyTabs.hidden = false;
    els.docCopyTabs.innerHTML =
      '<span class="muted">Cópias encontradas:</span>' +
      item.copies
        .map(
          (c, idx) => `<button type="button" class="copy-tab ${idx === copyIndex && !extraFileRel ? 'is-active' : ''}" data-copy-idx="${idx}">.${escapeHtml(c.ecosystem)} (${escapeHtml(c.role)})</button>`
        )
        .join('');
  } else {
    els.docCopyTabs.hidden = true;
  }

  // Alerts
  const issues = extraFileRel ? [] : [...item.issues];
  if (issues.length > 0) {
    els.docAlerts.hidden = false;
    els.docAlerts.innerHTML = issues
      .map((iss) => `<div class="doc-alert-${escapeHtml(iss.severity)}">• ${escapeHtml(iss.message)}</div>`)
      .join('');
  } else {
    els.docAlerts.hidden = true;
  }

  // Meta strip
  const metaParts = [
    `<strong>${formatTokens(docData.stats?.approxTokens)}</strong>`,
    `${docData.stats?.lines || 0} linhas`,
    `${docData.stats?.words || 0} palavras`,
    `Editado em ${formatDateTime(docData.stats?.updatedAt)}`,
  ];
  if (docData.frontmatter?.trigger) metaParts.push(`trigger: <code>${escapeHtml(docData.frontmatter.trigger)}</code>`);
  if (docData.frontmatter?.name) metaParts.push(`name: <code>${escapeHtml(docData.frontmatter.name)}</code>`);
  els.docMetaStrip.innerHTML = metaParts.join(' <span>·</span> ');

  // Extra files bar (references/, scripts/, etc.)
  const extras = copy.extraFiles || [];
  if (extras.length > 0) {
    els.docExtrasBar.hidden = false;
    const backBtn = extraFileRel
      ? '<button type="button" class="copy-tab is-active" data-extra-back="1">← Voltar para SKILL.md</button>'
      : '<span class="muted">Arquivos extras na pasta:</span>';
    els.docExtrasBar.innerHTML =
      backBtn +
      extras
        .map(
          (ex) => `<button type="button" class="copy-tab ${extraFileRel === ex.rel ? 'is-active' : ''}" data-extra-rel="${escapeHtml(ex.rel)}">${escapeHtml(ex.rel)}</button>`
        )
        .join('');
  } else {
    els.docExtrasBar.hidden = true;
  }

  // View vs Edit mode
  const isEdit = mode === 'edit';
  els.btnModeView.classList.toggle('is-active', !isEdit);
  els.btnModeEdit.classList.toggle('is-active', isEdit);
  els.btnSaveDoc.hidden = !isEdit;
  els.docViewPane.hidden = isEdit;
  els.docEditPane.hidden = !isEdit;

  if (isEdit) {
    els.docTextarea.value = docData.raw;
    updateLivePreview();
  } else {
    const descCallout =
      !extraFileRel && docData.frontmatter?.description
        ? `<blockquote><strong>Descrição (frontmatter):</strong> ${escapeHtml(docData.frontmatter.description)}</blockquote>`
        : '';
    els.docMarkdown.innerHTML = descCallout + renderMarkdown(docData.body || docData.raw);
  }
}

function updateLivePreview() {
  const raw = els.docTextarea.value;
  // Strip YAML frontmatter for clean live preview
  const stripped = raw.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n*/, '');
  els.docLivePreview.innerHTML = renderMarkdown(stripped);
}

async function saveActiveDocument() {
  const ctx = state.activeDoc;
  if (!ctx) return;
  els.btnSaveDoc.disabled = true;
  try {
    const updated = await api('/api/update', {
      method: 'POST',
      body: JSON.stringify({
        project: state.activeProject,
        filePath: ctx.currentFilePath,
        content: els.docTextarea.value,
      }),
    });
    ctx.docData = updated;
    ctx.dirty = false;
    showToast('Alterações salvas com sucesso.', 'success');
    await inspectWorkspace();
    const refreshedItem = state.data?.items.find((i) => i.id === ctx.item.id);
    if (refreshedItem) ctx.item = refreshedItem;
    renderDocModal();
  } catch (err) {
    showToast(`Erro ao salvar: ${err.message}`, 'error');
  } finally {
    els.btnSaveDoc.disabled = false;
  }
}

/* Delete Modal */
function openDeleteModal(item) {
  els.deleteTitle.textContent = `Apagar ${item.title}`;
  const isSkill = item.kind === 'skill';

  els.deleteBody.innerHTML = `
    <div class="callout callout-danger">
      Esta ação remove os arquivos selecionados diretamente do disco.
    </div>
    <p style="margin:0;font-size:13px;">Selecione quais cópias deseja apagar:</p>
    <div style="display:flex;flex-direction:column;gap:8px;">
      ${item.copies
        .map(
          (c, idx) => `<label class="check-option">
            <input type="checkbox" class="chk-del-copy" value="${idx}" checked>
            <span><code>${escapeHtml(c.relPath)}</code> ${isSkill && c.extraFiles.length > 0 ? `<span class="muted">(+ ${c.extraFiles.length} arquivo(s) extras na pasta)</span>` : ''}</span>
          </label>`
        )
        .join('')}
    </div>
    ${
      isSkill
        ? `<label class="check-option" style="margin-top:4px;">
             <input type="checkbox" id="chkDeleteFolder" checked>
             <span>Remover também a pasta completa da skill (recomendado)</span>
           </label>`
        : ''
    }
  `;

  return new Promise((resolve) => {
    const onClose = () => {
      const choice = els.deleteDialog.returnValue;
      els.deleteDialog.returnValue = '';
      if (choice !== 'confirm') return resolve(null);
      const indexes = [...els.deleteBody.querySelectorAll('.chk-del-copy:checked')].map((el) => Number(el.value));
      const deleteParentFolder = Boolean(document.getElementById('chkDeleteFolder')?.checked);
      resolve({ indexes, deleteParentFolder });
    };
    els.deleteDialog.addEventListener('close', onClose, { once: true });
    els.deleteDialog.showModal();
  });
}

/* Create Modal */
function syncCreateModalFields() {
  const kind = els.createKind.value;
  const opts = ECO_OPTIONS_BY_KIND[kind] || [];
  els.createEco.innerHTML = opts
    .map((o) => `<option value="${escapeHtml(o.value)}">${escapeHtml(o.label)}</option>`)
    .join('');
  els.createDescField.hidden = kind === 'rule';
  els.createTriggerField.hidden = kind !== 'rule';
}

/* Project Manager Modal */
function renderProjectDialogLists() {
  const savedSet = new Set(state.projects.map((p) => p.path.toLowerCase()));

  els.savedProjectsList.innerHTML =
    state.projects.length === 0
      ? '<p class="muted" style="margin:0;">Nenhum projeto salvo.</p>'
      : state.projects
          .map(
            (p) => `<div class="repo-entry">
              <div>
                <strong>${escapeHtml(p.name)}</strong>
                <div class="repo-entry-path">${escapeHtml(p.path)}</div>
              </div>
              <div style="display:flex;gap:6px;">
                <button type="button" class="btn btn-secondary btn-sm" data-proj-action="select" data-path="${escapeHtml(p.path)}">Abrir</button>
                <button type="button" class="btn btn-danger-ghost btn-sm" data-proj-action="remove" data-path="${escapeHtml(p.path)}">Remover</button>
              </div>
            </div>`
          )
          .join('');

  const available = state.discovered.filter((d) => !savedSet.has(d.path.toLowerCase()));
  els.discoveredProjectsList.innerHTML =
    available.length === 0
      ? '<p class="muted" style="margin:0;">Todos os projetos descobertos já estão salvos.</p>'
      : available
          .map(
            (d) => `<div class="repo-entry">
              <div>
                <strong>${escapeHtml(d.name)}</strong>
                ${d.hasAgents ? '<span class="badge badge-skill" style="margin-left:6px;">Tem skills/rules</span>' : ''}
                <div class="repo-entry-path">${escapeHtml(d.path)}</div>
              </div>
              <button type="button" class="btn btn-primary btn-sm" data-proj-action="add" data-path="${escapeHtml(d.path)}">Adicionar</button>
            </div>`
          )
          .join('');
}

/* Event Bindings */
function bindEvents() {
  els.projectSelect.addEventListener('change', async () => {
    const next = els.projectSelect.value;
    if (!next) return;
    await api('/api/projects/active', { method: 'POST', body: JSON.stringify({ path: next }) });
    state.activeProject = next;
    await inspectWorkspace();
  });

  els.btnRefresh.addEventListener('click', () => inspectWorkspace());

  els.btnSync.addEventListener('click', async () => {
    els.btnSync.disabled = true;
    try {
      const res = await api('/api/sync', { method: 'POST', body: JSON.stringify({ project: state.activeProject }) });
      showToast(res.output || 'Skills sincronizadas.', 'success');
      await inspectWorkspace();
    } catch (err) {
      showToast(`Erro ao sincronizar: ${err.message}`, 'error');
    } finally {
      els.btnSync.disabled = false;
    }
  });

  document.querySelectorAll('.kpi-card').forEach((card) => {
    card.addEventListener('click', () => {
      document.querySelectorAll('.kpi-card').forEach((c) => c.classList.remove('is-active'));
      card.classList.add('is-active');
      state.filter = card.dataset.filter;
      renderItems();
    });
  });

  document.querySelectorAll('.toolbar .seg-btn').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.view === state.viewMode);
    btn.addEventListener('click', () => {
      document.querySelectorAll('.toolbar .seg-btn').forEach((b) => b.classList.remove('is-active'));
      btn.classList.add('is-active');
      state.viewMode = btn.dataset.view;
      localStorage.setItem('ash-view-mode', state.viewMode);
      renderItems();
    });
  });

  els.toggleGlobal.checked = state.includeGlobal;
  els.toggleGlobal.addEventListener('change', async () => {
    state.includeGlobal = els.toggleGlobal.checked;
    localStorage.setItem('ash-include-global', String(state.includeGlobal));
    await inspectWorkspace();
  });

  els.ecoFilter.addEventListener('change', () => {
    state.ecoFilter = els.ecoFilter.value;
    renderItems();
  });

  els.sortSelect.value = state.sortBy;
  els.sortSelect.addEventListener('change', () => {
    state.sortBy = els.sortSelect.value;
    localStorage.setItem('ash-sort-by', state.sortBy);
    renderItems();
  });

  els.searchInput.addEventListener('input', () => {
    state.search = els.searchInput.value;
    renderItems();
  });

  // Open document on card/row click
  els.contentArea.addEventListener('click', (e) => {
    const el = e.target.closest('[data-open-id]');
    if (!el) return;
    const item = state.data?.items.find((i) => i.id === el.dataset.openId);
    if (item) openDocumentModal(item);
  });

  els.contentArea.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const el = e.target.closest('.list-row[data-open-id]');
    if (!el) return;
    e.preventDefault();
    const item = state.data?.items.find((i) => i.id === el.dataset.openId);
    if (item) openDocumentModal(item);
  });

  // Document modal controls
  els.btnCloseDoc.addEventListener('click', () => els.docDialog.close());

  els.btnModeView.addEventListener('click', () => {
    if (!state.activeDoc) return;
    state.activeDoc.mode = 'view';
    renderDocModal();
  });

  els.btnModeEdit.addEventListener('click', () => {
    if (!state.activeDoc) return;
    state.activeDoc.mode = 'edit';
    renderDocModal();
    els.docTextarea.focus();
  });

  els.docTextarea.addEventListener('input', () => {
    if (state.activeDoc) state.activeDoc.dirty = true;
    updateLivePreview();
  });

  els.docTextarea.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      saveActiveDocument();
    }
  });

  els.btnSaveDoc.addEventListener('click', () => saveActiveDocument());

  els.docCopyTabs.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-copy-idx]');
    if (!btn || !state.activeDoc) return;
    openDocumentModal(state.activeDoc.item, Number(btn.dataset.copyIdx), null);
  });

  els.docExtrasBar.addEventListener('click', (e) => {
    if (!state.activeDoc) return;
    if (e.target.closest('[data-extra-back]')) {
      openDocumentModal(state.activeDoc.item, state.activeDoc.copyIndex, null);
      return;
    }
    const btn = e.target.closest('[data-extra-rel]');
    if (!btn) return;
    const copy = state.activeDoc.item.copies[state.activeDoc.copyIndex] || state.activeDoc.item.primaryCopy;
    const extra = copy.extraFiles.find((f) => f.rel === btn.dataset.extraRel);
    if (extra) openDocumentModal(state.activeDoc.item, state.activeDoc.copyIndex, extra);
  });

  els.btnDocVSCode.addEventListener('click', async () => {
    if (!state.activeDoc) return;
    try {
      await api('/api/open', {
        method: 'POST',
        body: JSON.stringify({ project: state.activeProject, path: state.activeDoc.currentFilePath, tool: 'vscode' }),
      });
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  els.btnDocExplorer.addEventListener('click', async () => {
    if (!state.activeDoc) return;
    try {
      await api('/api/open', {
        method: 'POST',
        body: JSON.stringify({ project: state.activeProject, path: state.activeDoc.currentFilePath, tool: 'explorer' }),
      });
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  els.btnDocDelete.addEventListener('click', async () => {
    if (!state.activeDoc) return;
    const item = state.activeDoc.item;
    const result = await openDeleteModal(item);
    if (!result || result.indexes.length === 0) return;

    let deleted = 0;
    for (const idx of result.indexes) {
      const copy = item.copies[idx];
      if (!copy) continue;
      try {
        await api('/api/delete', {
          method: 'POST',
          body: JSON.stringify({
            project: state.activeProject,
            filePath: copy.filePath,
            deleteParentFolder: result.deleteParentFolder,
          }),
        });
        deleted++;
      } catch (err) {
        showToast(err.message, 'error');
      }
    }

    if (deleted > 0) {
      els.docDialog.close();
      state.activeDoc = null;
      showToast(`${deleted} cópia(s) removida(s) com sucesso.`, 'success');
      await inspectWorkspace();
    }
  });

  // Create modal
  syncCreateModalFields();
  els.createKind.addEventListener('change', syncCreateModalFields);
  els.btnCreate.addEventListener('click', () => {
    els.createForm.reset();
    syncCreateModalFields();
    els.createDialog.showModal();
  });
  els.btnCloseCreate.addEventListener('click', () => els.createDialog.close());
  els.btnCancelCreate.addEventListener('click', () => els.createDialog.close());

  els.createForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const created = await api('/api/create', {
        method: 'POST',
        body: JSON.stringify({
          project: state.activeProject,
          kind: els.createKind.value,
          ecosystem: els.createEco.value,
          slug: els.createSlug.value,
          description: els.createDesc.value,
          trigger: els.createTrigger.value,
          body: els.createBody.value,
        }),
      });
      els.createDialog.close();
      showToast('Arquivo criado com sucesso.', 'success');
      await inspectWorkspace();
      const found = state.data?.items.find((i) => i.copies.some((c) => c.filePath.toLowerCase() === created.filePath.toLowerCase()));
      if (found) openDocumentModal(found);
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  // Project Manager modal
  els.btnManageProjects.addEventListener('click', async () => {
    await loadProjects();
    renderProjectDialogLists();
    els.projectDialog.showModal();
  });
  els.btnCloseProjectDialog.addEventListener('click', () => els.projectDialog.close());

  els.addProjectForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const p = els.newProjectPath.value.trim();
    if (!p) return;
    try {
      await api('/api/projects', { method: 'POST', body: JSON.stringify({ path: p }) });
      els.newProjectPath.value = '';
      await loadProjects();
      renderProjectDialogLists();
      await inspectWorkspace();
      showToast('Projeto adicionado.', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  els.projectDialog.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-proj-action]');
    if (!btn) return;
    const action = btn.dataset.projAction;
    const projPath = btn.dataset.path;
    try {
      if (action === 'add') {
        await api('/api/projects', { method: 'POST', body: JSON.stringify({ path: projPath }) });
        showToast('Projeto adicionado.', 'success');
      } else if (action === 'select') {
        await api('/api/projects/active', { method: 'POST', body: JSON.stringify({ path: projPath }) });
        els.projectDialog.close();
      } else if (action === 'remove') {
        await api('/api/projects', { method: 'DELETE', body: JSON.stringify({ path: projPath }) });
        showToast('Projeto removido da lista.', 'info');
      }
      await loadProjects();
      renderProjectDialogLists();
      await inspectWorkspace();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  // Fallback light-dismiss for dialog[closedby="any"]
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    const outside = (e, dialog) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    for (const dialog of document.querySelectorAll('dialog[closedby="any"]')) {
      let pressedOutside = false;
      dialog.addEventListener('pointerdown', (e) => { pressedOutside = outside(e, dialog); });
      dialog.addEventListener('pointerup', (e) => { if (pressedOutside && outside(e, dialog)) dialog.close(); });
    }
  }
}

async function init() {
  setupThemeToggle();
  bindEvents();
  try {
    await loadProjects();
    await inspectWorkspace();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

init();
