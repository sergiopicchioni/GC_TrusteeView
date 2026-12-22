(function () {
  'use strict';

  // =========================================================================
  // CONFIGURAZIONE & AUTENTICAZIONE CONDIVISA (GCAuth PKCE)
  // =========================================================================
  const DEFAULT_CLIENT_ID = '';
  const DEFAULT_REGION = 'mypurecloud.ie';

  const gcAuth = window.GCAuth.createClient({
    appKey: 'trusteebillingview',
    defaultClientId: DEFAULT_CLIENT_ID,
    defaultRegion: DEFAULT_REGION
  });

  const billingAdapter = window.GCBillingAdapter.createAdapter(gcAuth, {
    provider: 'legacy-partner-billing'
  });

  const i18n = window.GCI18N;
  const t = (key, vars) => i18n.t(key, vars);

  const RECENT_TRUSTORS_KEY = 'gc_trusteebilling_recent_trustors_v1';
  const ITEM_PRESETS_KEY = 'gc_trusteebilling_item_presets_v1';
  const CLIENT_GROUPS_KEY = 'gc_trusteebilling_client_groups_v1';
  const THEME_STORAGE_KEY = 'gc_trusteebilling_theme_v1';

  const TREND_COLORS = [
    '#2563eb', '#dc2626', '#059669', '#d97706', '#7c3aed',
    '#0891b2', '#db2777', '#4f46e5', '#65a30d', '#ea580c'
  ];

  // =========================================================================
  // STATO APPLICAZIONE
  // =========================================================================
  const state = {
    authenticated: false,
    me: null,
    org: null,
    trustors: [],           // [{ id, name, enabled, raw }]
    clientsLoadState: 'idle', // 'idle' | 'loading' | 'loaded' | 'empty' | 'error'
    selectedTrustorId: '',
    billingPeriodIndex: '0',
    overview: null,         // Risposta raw TrusteeBillingOverview
    endpointUsed: '',
    usages: [],
    filteredUsages: [],
    sortKey: 'usageQuantity',
    sortDir: 'desc',
    productsExpanded: false,
    groupingExpanded: false,
    selectedItemKeys: new Set(),
    selectedItemsMeta: new Map(), // key -> { key, name, partNumber, unitOfMeasureType }
    hiddenTrendSeriesKeys: new Set(),
    periodCache: new Map(),       // `${trustorOrgId}::${index}` -> { index, overview, startRaw, endRaw, label }
    trendPeriodsLoaded: [],       // [{ index, overview, startRaw, endRaw, label }]
    trendLoading: false,
    lastTrendStatus: null,
    chartEntries: new Map(),      // unit -> { unit, instance, theme, option, periods, series, boxEl, countEl, titleEl, svgBtn, pngBtn }
    activeTab: 'single',          // 'single' | 'multi'
    multiSelectedClientIds: new Set(),
    multiPeriodsLoaded: [],       // [{ index, label, startRaw, endRaw }]
    multiClientResults: [],       // [{ clientId, clientName, licenseTag, series, latestUsage, latestPrepay, latestOverage, hasOverage, deltaDiff, deltaPct, maxRatio }]
    multiChartEntries: new Map(), // clientId -> { instance, theme }
    multiModalChartInstance: null,
    multiModalClientId: '',
    multiLoading: false,
    multiCancelRequested: false,
    modalJsonPayload: null
  };

  // =========================================================================
  // DOM HELPERS & FORMATTING
  // =========================================================================
  const $ = (id) => document.getElementById(id);

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function clearAlerts() {
    $('alertContainer').innerHTML = '';
  }

  function showAlert(message, type = 'info') {
    const container = $('alertContainer');
    const div = document.createElement('div');
    div.className = `alert alert-${type}`;
    div.innerHTML = `
      <div>${escapeHtml(message)}</div>
      <button type="button" class="alert-close" aria-label="${escapeHtml(t('closeBtn'))}">&times;</button>
    `;
    div.querySelector('.alert-close').addEventListener('click', () => div.remove());
    container.appendChild(div);
  }

  function formatDateTime(val) {
    if (!val) return '—';
    const d = new Date(val);
    if (Number.isNaN(d.getTime())) return String(val);
    return d.toLocaleString(i18n.getLocale(), {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  function formatDateOnly(val) {
    if (!val) return '—';
    const d = new Date(val);
    if (Number.isNaN(d.getTime())) return String(val);
    return d.toLocaleDateString(i18n.getLocale(), {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    });
  }

  function formatNumber(val) {
    if (val === null || val === undefined || val === '') return '—';
    const n = Number(val);
    if (!Number.isFinite(n)) return String(val);
    return n.toLocaleString(i18n.getLocale(), { maximumFractionDigits: 4 });
  }

  function formatCurrency(val, currency) {
    if (val === null || val === undefined || val === '') return '—';
    const n = Number(val);
    if (!Number.isFinite(n)) return String(val);
    if (currency) {
      try {
        return n.toLocaleString(i18n.getLocale(), { style: 'currency', currency });
      } catch {
        return `${formatNumber(n)} ${currency}`;
      }
    }
    return formatNumber(n);
  }

  function legacyCopyText(text) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      ta.setSelectionRange(0, text.length);
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return Boolean(ok);
    } catch {
      return false;
    }
  }

  function openCopyFallbackModal(label, text) {
    state.modalJsonPayload = null;
    $('copyModalJsonBtn').classList.add('hidden');
    $('detailModalTitle').textContent = t('clipboardManualTitle', { label });
    const body = $('detailModalBody');
    body.innerHTML = `
      <p class="helper-text" style="margin-bottom: 10px;">${escapeHtml(t('clipboardManualHint'))}</p>
      <textarea class="form-input mono" rows="4" readonly style="width:100%;resize:vertical;"></textarea>
    `;
    const ta = body.querySelector('textarea');
    ta.value = text;
    $('detailModal').classList.remove('hidden');
    setTimeout(() => {
      ta.focus();
      ta.select();
    }, 0);
  }

  async function copyToClipboard(text, label) {
    if (!text) return;
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        showAlert(t('clipboardOk', { label }), 'success');
        return;
      } catch {
        // Fallback sotto (es. Permissions Policy in iframe)
      }
    }
    if (legacyCopyText(text)) {
      showAlert(t('clipboardOk', { label }), 'success');
      return;
    }
    openCopyFallbackModal(label, text);
  }

  function loadLocalJson(key, fallback) {
    try {
      const raw = window.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function saveLocalJson(key, value) {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch {}
  }

  function getTenantScopeKey() {
    const cfg = gcAuth.getConfig();
    const region = String(cfg.region || DEFAULT_REGION).trim().toLowerCase();
    const orgId = String(state.org?.id || state.me?.organization?.id || '').trim();
    const clientId = String(cfg.clientId || 'default').trim();
    return `${region}::${orgId || clientId}`;
  }

  function getTenantScopedKey(baseKey) {
    return `${baseKey}__${getTenantScopeKey()}`;
  }

  function loadTenantJson(baseKey, fallback) {
    return loadLocalJson(getTenantScopedKey(baseKey), fallback);
  }

  function saveTenantJson(baseKey, value) {
    saveLocalJson(getTenantScopedKey(baseKey), value);
  }

  function getPeriodCacheKey(trustorId, index) {
    return `${getTenantScopeKey()}::${trustorId}::${index}`;
  }

  function syncUrlParams(trustorOrgId, periodIndex) {
    try {
      const url = new URL(window.location.href);
      if (trustorOrgId) url.searchParams.set('trustorOrgId', trustorOrgId);
      else url.searchParams.delete('trustorOrgId');

      if (periodIndex !== '' && periodIndex !== null && periodIndex !== undefined) {
        url.searchParams.set('billingPeriodIndex', String(periodIndex));
      } else {
        url.searchParams.delete('billingPeriodIndex');
      }
      window.history.replaceState(null, '', url.toString());
    } catch {}
  }

  // =========================================================================
  // IMPOSTAZIONI & AUTH UI
  // =========================================================================
  function syncSettingsUI() {
    const cfg = gcAuth.getConfig();
    $('regionPill').textContent = t('pillRegion', { region: cfg.region });
    $('authPreviewRegion').textContent = cfg.region || '—';
    $('authPreviewClientId').textContent = cfg.clientId || t('authNotConfigured');
    $('authPreviewRedirect').textContent = cfg.redirectUri || '—';

    $('cfgRegion').value = cfg.region || DEFAULT_REGION;
    $('cfgClientId').value = cfg.clientId || '';
    $('cfgScope').value = cfg.scope || '';
    $('cfgRedirectUri').value = cfg.redirectUri || '';
  }

  function updateStepper(activeStep) {
    const steps = [$('stepper1'), $('stepper2'), $('stepper3'), $('stepper4')];
    steps.forEach((el, idx) => {
      if (!el) return;
      const stepNum = idx + 1;
      el.classList.remove('active', 'done');
      if (stepNum < activeStep) el.classList.add('done');
      else if (stepNum === activeStep) el.classList.add('active');
    });
  }

  function updateAuthUI() {
    const badge = $('authBadge');
    if (state.authenticated) {
      badge.className = 'gc-pill gc-pill-online';
      badge.textContent = t('authOnline');
      $('authCard').classList.add('hidden');
      $('workspace').classList.remove('hidden');
      $('loginHeaderBtn').classList.add('hidden');
      $('logoutBtn').classList.remove('hidden');
      if (state.me) {
        $('userPill').textContent = t('pillUser', { user: state.me.name || state.me.email || state.me.id });
      }
      if (state.org) {
        $('orgPill').textContent = t('pillOrg', { org: state.org?.name || '—' });
      }
    } else {
      badge.className = 'gc-pill gc-pill-warning';
      badge.textContent = t('authOffline');
      $('authCard').classList.remove('hidden');
      $('workspace').classList.add('hidden');
      $('loginHeaderBtn').classList.remove('hidden');
      $('logoutBtn').classList.add('hidden');
      $('userPill').textContent = t('pillUser', { user: '—' });
      $('orgPill').textContent = t('pillOrg', { org: '—' });
      $('trustorsPill').classList.add('hidden');
    }
    syncSettingsUI();
  }

  async function startLogin() {
    clearAlerts();
    const cfg = gcAuth.getConfig();
    if (!cfg.clientId) {
      $('settingsDrawer').classList.remove('hidden');
      showAlert(t('authMissingClientId'), 'warning');
      return;
    }
    try {
      if (gcAuth.isInsideIframe()) {
        await gcAuth.loginWithPopup();
        await onAuthenticatedBootstrap();
      } else {
        await gcAuth.loginWithRedirect();
      }
    } catch (err) {
      showAlert(t('authErrorLogin', { msg: err.message }), 'error');
    }
  }

  function doLogout() {
    gcAuth.clearToken();
    state.authenticated = false;
    state.me = null;
    state.org = null;
    state.trustors = [];
    state.clientsLoadState = 'idle';
    state.selectedTrustorId = '';
    state.overview = null;
    state.usages = [];
    state.filteredUsages = [];
    state.selectedItemKeys.clear();
    state.selectedItemsMeta.clear();
    state.hiddenTrendSeriesKeys.clear();
    state.periodCache.clear();
    state.trendPeriodsLoaded = [];
    state.lastTrendStatus = null;
    disposeAllTrendCharts();
    state.multiCancelRequested = true;
    state.multiLoading = false;
    state.multiSelectedClientIds.clear();
    state.multiPeriodsLoaded = [];
    state.multiClientResults = [];
    disposeAllMultiCharts();
    closeMultiChartModal();
    switchWorkspaceTab('single');
    $('multiResultsCard').classList.add('hidden');
    $('multiProgressWrap').classList.add('hidden');
    $('step2Card').classList.add('hidden');
    $('step3Card').classList.add('hidden');
    $('trendCard').classList.add('hidden');
    updateStepper(1);
    updateAuthUI();
    showAlert(t('authLoggedOut'), 'info');
  }

  async function onAuthenticatedBootstrap() {
    state.authenticated = true;
    updateAuthUI();
    updateStepper(1);

    try {
      const { me, org } = await billingAdapter.getCurrentContext();
      state.me = me;
      state.org = org;
      $('userPill').textContent = t('pillUser', { user: me.name || me.email || me.id });
      $('orgPill').textContent = t('pillOrg', { org: org?.name || '—' });
    } catch (err) {
      showAlert(t('authProfileError', { msg: err.message }), 'warning');
    }

    await loadTrustors();
    renderRecentTrustors();
    renderSavedItemPresets();
    renderSavedClientGroups();

    const sp = new URLSearchParams(window.location.search);
    const urlTrustor = (sp.get('trustorOrgId') || '').trim();
    const urlPeriod = (sp.get('billingPeriodIndex') || '').trim();
    if (urlPeriod) {
      applyPeriodValueToInputs(urlPeriod);
    }
    if (urlTrustor) {
      ensureTrustorOptionExists(urlTrustor, urlTrustor);
      $('trustorSelect').value = urlTrustor;
      await fetchTrusteeBillingOverview(urlTrustor);
    }
  }

  function isDarkTheme() {
    return document.documentElement.getAttribute('data-theme') === 'dark';
  }

  function applyTheme(theme, persist = true, reRenderChart = true) {
    const resolved = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', resolved);
    if (persist) {
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, resolved);
      } catch {}
    }
    const btn = $('themeToggleBtn');
    if (btn) {
      btn.textContent = resolved === 'dark' ? t('themeLight') : t('themeDark');
      btn.setAttribute('aria-pressed', String(resolved === 'dark'));
    }
    if (reRenderChart && state.trendPeriodsLoaded.length > 0 && state.selectedItemKeys.size > 0) {
      renderTrendVisuals();
    }
    if (reRenderChart && state.multiClientResults.length > 0) {
      renderMultiResultsGrid();
      if (state.multiModalClientId && !$('multiChartModal').classList.contains('hidden')) {
        openMultiChartModal(state.multiModalClientId);
      }
    }
  }

  function initTheme() {
    let initial = document.documentElement.getAttribute('data-theme');
    if (initial !== 'dark' && initial !== 'light') {
      try {
        const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
        initial = (saved === 'dark' || saved === 'light')
          ? saved
          : (window.matchMedia?.('(prefers-color-scheme: dark)')?.matches ? 'dark' : 'light');
      } catch {
        initial = 'light';
      }
    }
    applyTheme(initial, false);
  }

  function formatTrendStatusText(status) {
    if (!status) return '';
    const notes = [t('trendLoadedCount', { count: status.loadedCount })];
    if (status.unavailable.length > 0) {
      notes.push(t('trendUnavailable404', { list: status.unavailable.join(', ') }));
    }
    if (status.failed.length > 0) {
      notes.push(t('trendErrors', { list: status.failed.join('; ') }));
    }
    return notes.join(' · ');
  }

  function onLanguageChange(nextLang) {
    i18n.setLang(nextLang, true);
    applyTheme(isDarkTheme() ? 'dark' : 'light', false, false);
    updateAuthUI();

    if (state.authenticated) {
      if (state.clientsLoadState === 'loading') {
        $('trustorsPill').textContent = t('pillClientsLoading');
        $('trustorSelect').innerHTML = `<option value="">${escapeHtml(t('clientsLoadingFullOption'))}</option>`;
      } else if (state.clientsLoadState === 'error') {
        $('trustorsPill').textContent = t('pillClientsUnavailable');
        $('trustorSelect').innerHTML = `<option value="">${escapeHtml(t('clientsUnavailableOption'))}</option>`;
      } else if (state.clientsLoadState === 'empty') {
        $('trustorsPill').textContent = t('pillClientsCount', { count: 0 });
        $('trustorHelperText').textContent = t('noClientsAvailable');
        populateTrustorsSelect();
      } else if (state.trustors.length > 0) {
        $('trustorsPill').textContent = t('pillClientsCount', { count: state.trustors.length });
        $('trustorHelperText').textContent = t('step1Helper');
        populateTrustorsSelect();
      } else {
        $('trustorHelperText').textContent = t('step1Helper');
      }
    }

    renderRecentTrustors();
    renderSavedItemPresets();
    renderSavedClientGroups();
    renderTrendPeriodCheckboxes(true);

    if (state.overview) {
      renderOverviewCard({ preserveExpanded: true });
      populateUsageFilterOptions(true);
      applyUsageFiltersAndRender();
      updateSelectedItemsUI();
    } else {
      $('usagesCountLabel').textContent = t('countItemsShort', { count: 0 });
      updateSelectedItemsUI();
    }

    state.periodCache.forEach((entry) => {
      entry.label = buildShortPeriodLabel(entry.index, entry.startRaw, entry.endRaw);
    });
    state.trendPeriodsLoaded.forEach((entry) => {
      entry.label = buildShortPeriodLabel(entry.index, entry.startRaw, entry.endRaw);
    });
    if (state.lastTrendStatus) {
      $('trendStatusText').textContent = formatTrendStatusText(state.lastTrendStatus);
    }
    if (state.trendPeriodsLoaded.length > 0) {
      renderTrendVisuals();
    }

    renderMultiPeriodCheckboxes(true);
    updateMultiSelectedClientsCount();
    renderMultiClientChecklist();
    renderSavedClientGroups();
    if (state.multiClientResults.length > 0) {
      state.multiPeriodsLoaded.forEach((p) => {
        p.label = buildShortPeriodLabel(p.index, p.startRaw, p.endRaw);
      });
      renderMultiResultsGrid();
      if (state.multiModalClientId && !$('multiChartModal').classList.contains('hidden')) {
        openMultiChartModal(state.multiModalClientId);
      }
    }
  }

  async function initApp() {
    i18n.applyStaticDom();
    initTheme();
    renderTrendPeriodCheckboxes(false);
    setTrendPeriodPreset(6);
    renderMultiPeriodCheckboxes(false);
    setMultiPeriodPreset(6);
    updateMultiSelectedClientsCount();
    $('usagesCountLabel').textContent = t('countItemsShort', { count: 0 });
    $('selectedItemsCount').textContent = t('selectedCountMany', { count: 0 });
    bindEvents();

    const sp = new URLSearchParams(window.location.search);
    const envParam = sp.get('pcEnvironment') || sp.get('environment') || sp.get('region');
    if (envParam) {
      const cleanEnv = envParam.replace(/^https?:\/\//i, '').replace(/^(apps|login|api)\./i, '').trim();
      if (cleanEnv) gcAuth.setConfig({ region: cleanEnv });
    }

    try {
      const cb = await gcAuth.handleCallback();
      if (cb.handled) {
        if (cb.isPopup) return;
        if (cb.error) {
          showAlert(t('authErrorAuth', { msg: cb.error }), 'error');
        }
      }
    } catch (err) {
      showAlert(t('authErrorCallback', { msg: err.message }), 'error');
    }

    if (gcAuth.isAuthenticated()) {
      await onAuthenticatedBootstrap();
      return;
    }

    if (gcAuth.isInsideIframe()) {
      const auto = await gcAuth.autoLoginIfIframe();
      if (auto.token) {
        await onAuthenticatedBootstrap();
        return;
      }
      if (auto.error) {
        showAlert(auto.error, 'warning');
      }
    }

    state.authenticated = false;
    updateAuthUI();
  }

  // =========================================================================
  // STEP 1: CARICAMENTO CLIENTI & SELEZIONE PERIODO
  // =========================================================================
  async function loadTrustors() {
    const pill = $('trustorsPill');
    const select = $('trustorSelect');
    const reloadBtn = $('reloadTrustorsBtn');

    state.clientsLoadState = 'loading';
    pill.classList.remove('hidden');
    pill.textContent = t('pillClientsLoading');
    select.innerHTML = `<option value="">${escapeHtml(t('clientsLoadingFullOption'))}</option>`;
    reloadBtn.disabled = true;

    try {
      state.trustors = await billingAdapter.listClients({ pageSize: 100, maxPages: 10 });

      populateTrustorsSelect();
      pill.textContent = t('pillClientsCount', { count: state.trustors.length });

      if (state.trustors.length === 0) {
        state.clientsLoadState = 'empty';
        $('trustorHelperText').textContent = t('noClientsAvailable');
      } else {
        state.clientsLoadState = 'loaded';
        $('trustorHelperText').textContent = t('step1Helper');
      }
      renderMultiClientChecklist();
    } catch (err) {
      state.trustors = [];
      state.clientsLoadState = 'error';
      renderMultiClientChecklist();
      select.innerHTML = `<option value="">${escapeHtml(t('clientsUnavailableOption'))}</option>`;
      pill.textContent = t('pillClientsUnavailable');
      const hint = err.status === 403
        ? t('clientsForbidden')
        : t('clientsLoadError', { msg: err.message });
      showAlert(hint, 'warning');
    } finally {
      reloadBtn.disabled = false;
    }
  }

  function ensureTrustorOptionExists(id, label) {
    if (!id) return;
    const select = $('trustorSelect');
    const exists = Array.from(select.options).some((opt) => opt.value === id);
    if (!exists) {
      const opt = document.createElement('option');
      opt.value = id;
      opt.textContent = label || id;
      select.appendChild(opt);
    }
  }

  function populateTrustorsSelect() {
    const select = $('trustorSelect');
    const currentSelected = select.value || state.selectedTrustorId || '';
    const filterTerm = ($('trustorFilterInput')?.value || '').trim().toLowerCase();

    if (state.trustors.length === 0) {
      select.innerHTML = `<option value="">${escapeHtml(t('clientsNoneOption'))}</option>`;
      return;
    }

    const visibleList = filterTerm
      ? state.trustors.filter((c) =>
          c.name.toLowerCase().includes(filterTerm) ||
          c.id.toLowerCase().includes(filterTerm)
        )
      : state.trustors;

    if (visibleList.length === 0) {
      select.innerHTML = `<option value="">${escapeHtml(t('clientsNoMatchOption', { term: filterTerm }))}</option>`;
      return;
    }

    select.innerHTML = `<option value="">${escapeHtml(t('clientsSelectPrompt', { visible: visibleList.length, total: state.trustors.length }))}</option>`;
    visibleList.forEach((c) => {
      const opt = document.createElement('option');
      opt.value = c.id;
      const disabledSuffix = c.enabled === false ? t('clientDisabledSuffix') : '';
      opt.textContent = `${c.name}${disabledSuffix}`;
      select.appendChild(opt);
    });

    if (currentSelected) {
      syncTrustorDropdownSelection(currentSelected);
    } else if (!filterTerm && state.trustors.length === 1) {
      select.value = state.trustors[0].id;
    }
  }

  function recordRecentTrustor(id, name) {
    if (!id) return;
    const list = loadTenantJson(RECENT_TRUSTORS_KEY, []);
    const filtered = (Array.isArray(list) ? list : []).filter((x) => x && x.id !== id);
    filtered.unshift({
      id,
      name: name || id,
      lastUsedAt: new Date().toISOString()
    });
    saveTenantJson(RECENT_TRUSTORS_KEY, filtered.slice(0, 8));
    renderRecentTrustors();
  }

  function renderRecentTrustors() {
    const wrap = $('recentTrustorsWrap');
    const listEl = $('recentTrustorsList');
    if (!wrap || !listEl) return;

    const rawList = loadTenantJson(RECENT_TRUSTORS_KEY, []);
    const availableIds = new Set(state.trustors.map((c) => c.id));
    const list = (Array.isArray(rawList) ? rawList : []).filter(
      (entry) => entry && entry.id && (availableIds.size === 0 || availableIds.has(entry.id))
    );
    if (list.length === 0) {
      wrap.classList.add('hidden');
      listEl.innerHTML = '';
      return;
    }

    wrap.classList.remove('hidden');
    listEl.innerHTML = '';
    list.forEach((entry) => {
      const chip = document.createElement('span');
      chip.className = 'recent-chip';
      chip.title = entry.name || entry.id;
      chip.innerHTML = `
        <span>${escapeHtml(entry.name || entry.id)}</span>
        <button type="button" class="recent-chip-del" title="${escapeHtml(t('removeRecentTitle'))}" aria-label="${escapeHtml(t('removeBtnAria'))}">&times;</button>
      `;
      chip.addEventListener('click', (e) => {
        if (e.target.classList.contains('recent-chip-del')) return;
        if ($('trustorFilterInput')) $('trustorFilterInput').value = '';
        populateTrustorsSelect();
        ensureTrustorOptionExists(entry.id, entry.name);
        $('trustorSelect').value = entry.id;
        fetchTrusteeBillingOverview(entry.id);
      });
      chip.querySelector('.recent-chip-del').addEventListener('click', (e) => {
        e.stopPropagation();
        const next = loadTenantJson(RECENT_TRUSTORS_KEY, []).filter((x) => x.id !== entry.id);
        saveTenantJson(RECENT_TRUSTORS_KEY, next);
        renderRecentTrustors();
      });
      listEl.appendChild(chip);
    });
  }

  function syncTrustorDropdownSelection(trustorId) {
    const select = $('trustorSelect');
    const match = Array.from(select.options).some((opt) => opt.value === trustorId);
    select.value = match ? trustorId : '';
  }

  function getSelectedPeriodIndex() {
    const sel = $('billingPeriodSelect').value;
    if (sel === 'CUSTOM') {
      const custom = $('customPeriodInput').value.trim();
      return custom === '' ? '' : custom;
    }
    return sel;
  }

  function applyPeriodValueToInputs(periodStr) {
    const val = String(periodStr ?? '').trim();
    const sel = $('billingPeriodSelect');
    const customInput = $('customPeriodInput');
    if (['', '0', '1', '2', '3'].includes(val)) {
      sel.value = val;
      customInput.classList.add('hidden');
      customInput.value = '';
    } else {
      sel.value = 'CUSTOM';
      customInput.classList.remove('hidden');
      customInput.value = val;
    }
  }

  // =========================================================================
  // STEP 2: RECUPERO BILLING OVERVIEW
  // =========================================================================
  async function handleBillingSubmit(e) {
    e.preventDefault();
    await fetchTrusteeBillingOverview();
  }

  async function fetchTrusteeBillingOverview(overrideClientId) {
    clearAlerts();
    const trustorOrgId = String(overrideClientId || $('trustorSelect').value || '').trim();
    if (!trustorOrgId) {
      showAlert(t('alertSelectClient'), 'warning');
      $('trustorSelect').focus();
      return;
    }

    const periodIndex = getSelectedPeriodIndex();
    if (periodIndex !== '' && (!/^\d+$/.test(periodIndex) || Number(periodIndex) < 0)) {
      showAlert(t('alertInvalidPeriod'), 'warning');
      return;
    }

    const previousTrustorId = state.selectedTrustorId;
    state.selectedTrustorId = trustorOrgId;
    state.billingPeriodIndex = periodIndex;

    if (previousTrustorId && previousTrustorId !== trustorOrgId) {
      state.selectedItemKeys.clear();
      state.selectedItemsMeta.clear();
      state.hiddenTrendSeriesKeys.clear();
      state.trendPeriodsLoaded = [];
      state.lastTrendStatus = null;
      $('trendStatusText').textContent = '';
      $('trendStatusText').classList.add('hidden');
      renderTrendVisuals();
    }

    const btn = $('fetchBillingBtn');
    const btnSpan = btn.querySelector('span[data-i18n="fetchBtn"]');
    btn.disabled = true;
    if (btnSpan) btnSpan.textContent = t('loadingBtn');

    try {
      const result = await billingAdapter.getBillingOverview(trustorOrgId, periodIndex);
      state.overview = result.overview || {};
      state.endpointUsed = result.endpoint || '';
      state.usages = Array.isArray(state.overview.usages) ? state.overview.usages : [];

      if (periodIndex !== '') {
        cachePeriodOverview(trustorOrgId, Number(periodIndex), state.overview);
      }

      const trustorMatch = state.trustors.find((c) => c.id === trustorOrgId);
      const displayName = state.overview.organization?.name || state.overview.name || trustorMatch?.name || trustorOrgId;
      recordRecentTrustor(trustorOrgId, displayName);
      syncUrlParams(trustorOrgId, periodIndex);

      renderOverviewCard();
      populateUsageFilterOptions();
      applyUsageFiltersAndRender();
      updateSelectedItemsUI();

      $('step2Card').classList.remove('hidden');
      $('step3Card').classList.remove('hidden');
      $('trendCard').classList.remove('hidden');
      updateStepper(state.selectedItemKeys.size > 0 ? 4 : 3);
    } catch (err) {
      let msg = t('errFetchGeneric', { msg: err.message });
      if (err.status === 403) {
        msg = t('errFetch403');
      } else if (err.status === 404) {
        msg = t('errFetch404');
      }
      showAlert(msg, 'error');
    } finally {
      btn.disabled = false;
      if (btnSpan) btnSpan.textContent = t('fetchBtn');
    }
  }

  async function shiftBillingPeriod(delta) {
    const current = state.billingPeriodIndex === '' ? 0 : Number(state.billingPeriodIndex);
    const next = Math.max(0, (Number.isFinite(current) ? current : 0) + delta);
    applyPeriodValueToInputs(String(next));
    await fetchTrusteeBillingOverview();
  }

  // =========================================================================
  // RENDERING STEP 2: RIEPILOGO CONTRATTO, PERIODO & KPI
  // =========================================================================
  function renderOverviewCard(options = {}) {
    const preserveExpanded = Boolean(options.preserveExpanded);
    const ov = state.overview || {};
    const trustorFromList = state.trustors.find((c) => c.id === state.selectedTrustorId);

    const orgTitle =
      ov.organization?.name ||
      ov.name ||
      trustorFromList?.name ||
      state.selectedTrustorId;
    $('overviewOrgTitle').textContent = orgTitle;

    // Badge status
    const statusBadge = $('overviewStatusBadge');
    if (ov.status) {
      statusBadge.classList.remove('hidden', 'status-complete', 'status-inprogress', 'status-warning');
      statusBadge.textContent = ov.status;
      const s = String(ov.status).toLowerCase();
      if (s.includes('complete') || s.includes('active') || s.includes('closed')) {
        statusBadge.classList.add('status-complete');
      } else if (s.includes('progress') || s.includes('open')) {
        statusBadge.classList.add('status-inprogress');
      } else {
        statusBadge.classList.add('status-warning');
      }
    } else {
      statusBadge.classList.add('hidden');
    }

    // Periodo
    const startRaw = ov.billingPeriodStartDate || ov.startDate;
    const endRaw = ov.billingPeriodEndDate || ov.endDate;
    const periodText = (startRaw || endRaw)
      ? t('overviewPeriodRange', { start: formatDateOnly(startRaw), end: formatDateOnly(endRaw) })
      : t('overviewPeriodFallback');
    $('overviewPeriodRange').textContent = periodText;

    // Aggiorna stato pulsante periodo successivo (index 0 è il più recente)
    const curPeriodNum = state.billingPeriodIndex === '' ? 0 : Number(state.billingPeriodIndex);
    $('nextPeriodBtn').disabled = !Number.isFinite(curPeriodNum) || curPeriodNum <= 0;

    // Metadati dinamici (mostra i campi valorizzati nella risposta)
    const knownMetaDefs = [
      { label: t('metaSummaryId'), value: ov.id, mono: true },
      { label: t('metaClientId'), value: ov.organization?.id || state.selectedTrustorId, mono: true },
      { label: t('metaAccountName'), value: ov.name },
      { label: t('metaSubType'), value: ov.subscriptionType },
      { label: t('metaCurrency'), value: ov.currency },
      { label: t('metaMinMonthlyPartner'), value: ov.minimumMonthlyAmount !== undefined ? formatCurrency(ov.minimumMonthlyAmount, ov.currency) : undefined },
      { label: t('metaPeriodStart'), value: startRaw ? formatDateTime(startRaw) : undefined },
      { label: t('metaPeriodEnd'), value: endRaw ? formatDateTime(endRaw) : undefined },
      { label: t('metaContractStart'), value: ov.contractEffectiveDate ? formatDateOnly(ov.contractEffectiveDate) : undefined },
      { label: t('metaContractAmend'), value: ov.contractAmendmentDate ? formatDateOnly(ov.contractAmendmentDate) : undefined },
      { label: t('metaContractEnd'), value: ov.contractEndDate ? formatDateOnly(ov.contractEndDate) : undefined },
      {
        label: t('metaRampPeriod'),
        value: ov.inRampPeriod !== undefined
          ? `${ov.inRampPeriod ? t('yes') : t('no')}${ov.rampPeriodStartDate || ov.rampPeriodEndDate ? ` (${formatDateOnly(ov.rampPeriodStartDate)} → ${formatDateOnly(ov.rampPeriodEndDate)})` : ''}`
          : undefined
      }
    ];

    const handledKeys = new Set([
      'id', 'name', 'organization', 'subscriptionType', 'currency', 'minimumMonthlyAmount',
      'billingPeriodStartDate', 'billingPeriodEndDate', 'startDate', 'endDate',
      'contractEffectiveDate', 'contractAmendmentDate', 'contractEndDate',
      'inRampPeriod', 'rampPeriodStartDate', 'rampPeriodEndDate',
      'status', 'enabledProducts', 'usages', 'selfUri'
    ]);

    // Aggiungi eventuali altre proprietà scalari restituite dal contratto/API
    Object.keys(ov).forEach((key) => {
      if (handledKeys.has(key)) return;
      const val = ov[key];
      if (val === null || val === undefined || typeof val === 'object') return;
      knownMetaDefs.push({ label: key, value: String(val) });
    });

    const metaGrid = $('overviewMetaGrid');
    metaGrid.innerHTML = '';
    knownMetaDefs
      .filter((item) => item.value !== undefined && item.value !== null && item.value !== '')
      .forEach((item) => {
        const div = document.createElement('div');
        div.className = 'meta-kv';
        div.innerHTML = `
          <span class="meta-kv-label">${escapeHtml(item.label)}</span>
          <div class="meta-kv-value ${item.mono ? 'mono' : ''}">${escapeHtml(item.value)}</div>
        `;
        metaGrid.appendChild(div);
      });

    // Enabled products (nascosto di default, espandibile dall'utente)
    const products = Array.isArray(ov.enabledProducts) ? ov.enabledProducts : [];
    const productsWrap = $('enabledProductsWrap');
    const productsList = $('enabledProductsList');
    const toggleBtn = $('toggleProductsBtn');
    if (!preserveExpanded) state.productsExpanded = false;
    if (products.length > 0) {
      productsWrap.classList.remove('hidden');
      $('enabledProductsCount').textContent = String(products.length);
      productsList.classList.toggle('hidden', !state.productsExpanded);
      toggleBtn.textContent = state.productsExpanded ? t('hideListBtn') : t('showListBtn');
      toggleBtn.setAttribute('aria-expanded', String(state.productsExpanded));
      productsList.innerHTML = '';
      products.forEach((p) => {
        const chip = document.createElement('span');
        chip.className = 'product-chip';
        chip.textContent = typeof p === 'string' ? p : (p?.name || JSON.stringify(p));
        productsList.appendChild(chip);
      });
    } else {
      productsWrap.classList.add('hidden');
      productsList.classList.add('hidden');
      productsList.innerHTML = '';
    }

    // KPI calcolo sui consumi (solo metriche significative)
    const usages = state.usages;
    let activeCount = 0;
    let overageCount = 0;
    let sumOverageCost = 0;
    let hasOveragePrice = false;

    usages.forEach((u) => {
      const usageQty = Number(u.usageQuantity) || 0;
      const overageQty = getEffectiveOverageQty(u);
      const overageCost = getEffectiveOverageCost(u);

      if (usageQty > 0) activeCount += 1;
      if (overageQty > 0) overageCount += 1;
      if (overageCost !== null) {
        hasOveragePrice = true;
        sumOverageCost += overageCost;
      }
    });

    $('kpiTotalItems').textContent = formatNumber(usages.length);
    $('kpiActiveItems').textContent = formatNumber(activeCount);
    $('kpiOverageItems').textContent = formatNumber(overageCount);
    $('kpiTotalOverageCost').textContent = hasOveragePrice
      ? formatCurrency(sumOverageCost, ov.currency)
      : '—';

    $('kpiOverageCard').classList.toggle('kpi-alert', overageCount > 0);
    $('kpiOverageCostCard').classList.toggle('kpi-alert', hasOveragePrice && sumOverageCost > 0);

    renderGroupingSummary(preserveExpanded);
  }

  function renderGroupingSummary(preserveExpanded = false) {
    const wrap = $('groupingSummaryWrap');
    const panel = $('groupingSummaryPanel');
    const tbody = $('groupingSummaryBody');
    const toggleBtn = $('toggleGroupingSummaryBtn');
    const countBadge = $('groupingSummaryCount');
    const usages = state.usages || [];
    const currency = state.overview?.currency;

    if (usages.length === 0) {
      wrap.classList.add('hidden');
      tbody.innerHTML = '';
      return;
    }

    const map = new Map();
    usages.forEach((u) => {
      const grp = (u.grouping || '').trim() || t('noCategory');
      if (!map.has(grp)) {
        map.set(grp, { grouping: grp, total: 0, active: 0, overage: 0, cost: 0, hasPrice: false });
      }
      const entry = map.get(grp);
      entry.total += 1;
      if ((Number(u.usageQuantity) || 0) > 0) entry.active += 1;
      if (getEffectiveOverageQty(u) > 0) entry.overage += 1;
      const c = getEffectiveOverageCost(u);
      if (c !== null) {
        entry.hasPrice = true;
        entry.cost += c;
      }
    });

    const rows = Array.from(map.values()).sort((a, b) => {
      if (b.cost !== a.cost) return b.cost - a.cost;
      if (b.overage !== a.overage) return b.overage - a.overage;
      return a.grouping.localeCompare(b.grouping, i18n.getLang());
    });

    wrap.classList.remove('hidden');
    countBadge.textContent = String(rows.length);

    if (!preserveExpanded) state.groupingExpanded = false;
    panel.classList.toggle('hidden', !state.groupingExpanded);
    toggleBtn.textContent = state.groupingExpanded ? t('hideSummaryBtn') : t('showSummaryBtn');
    toggleBtn.setAttribute('aria-expanded', String(state.groupingExpanded));

    tbody.innerHTML = '';
    rows.forEach((r) => {
      const tr = document.createElement('tr');
      if (r.cost > 0) tr.classList.add('row-overage');
      const costHtml = r.hasPrice
        ? (r.cost > 0
          ? `<span class="overage-cost-val">${escapeHtml(formatCurrency(r.cost, currency))}</span>`
          : `<span class="qty-muted">${escapeHtml(formatCurrency(0, currency))}</span>`)
        : '<span class="qty-muted">—</span>';

      tr.innerHTML = `
        <td><span class="group-chip">${escapeHtml(r.grouping)}</span></td>
        <td class="num-col">${escapeHtml(formatNumber(r.total))}</td>
        <td class="num-col">${escapeHtml(formatNumber(r.active))}</td>
        <td class="num-col">${r.overage > 0 ? `<span class="overage-badge">${escapeHtml(formatNumber(r.overage))}</span>` : '<span class="qty-muted">0</span>'}</td>
        <td class="num-col">${costHtml}</td>
      `;
      tbody.appendChild(tr);
    });
  }

  function getEffectiveOverageQty(item) {
    if (item.overageQuantity !== undefined && item.overageQuantity !== null) {
      return Number(item.overageQuantity) || 0;
    }
    const usageQty = Number(item.usageQuantity) || 0;
    const prepayQty = Number(item.prepayQuantity) || 0;
    if (prepayQty > 0 && usageQty > prepayQty) {
      return usageQty - prepayQty;
    }
    return 0;
  }

  function getEffectiveOverageCost(item) {
    if (item.overagePrice === undefined || item.overagePrice === null || item.overagePrice === '') {
      return null;
    }
    const price = Number(item.overagePrice);
    if (!Number.isFinite(price)) return null;
    return getEffectiveOverageQty(item) * price;
  }

  function getUsageItemKey(item) {
    const base = String(item.partNumber || item.name || '').trim();
    const unit = String(item.unitOfMeasureType || '').trim();
    return unit ? `${base}::${unit}` : base;
  }

  // =========================================================================
  // STEP 3: FILTRI, ORDINAMENTO & TABELLA USAGES
  // =========================================================================
  function populateUsageFilterOptions(preserveSelection = false) {
    const groupSel = $('filterGroupSelect');
    const unitSel = $('filterUnitSelect');
    const prevGroup = preserveSelection ? groupSel.value : 'ALL';
    const prevUnit = preserveSelection ? unitSel.value : 'ALL';

    const groups = new Set();
    const units = new Set();

    state.usages.forEach((u) => {
      if (u.grouping) groups.add(u.grouping);
      if (u.unitOfMeasureType) units.add(u.unitOfMeasureType);
    });

    groupSel.innerHTML = `<option value="ALL">${escapeHtml(t('filterAllGroups'))}</option>`;
    Array.from(groups).sort().forEach((g) => {
      const opt = document.createElement('option');
      opt.value = g;
      opt.textContent = g;
      groupSel.appendChild(opt);
    });
    groupSel.value = groups.has(prevGroup) ? prevGroup : 'ALL';

    unitSel.innerHTML = `<option value="ALL">${escapeHtml(t('filterAllUnits'))}</option>`;
    Array.from(units).sort().forEach((unit) => {
      const opt = document.createElement('option');
      opt.value = unit;
      opt.textContent = unit;
      unitSel.appendChild(opt);
    });
    unitSel.value = units.has(prevUnit) ? prevUnit : 'ALL';
  }

  function applyUsageFiltersAndRender() {
    const query = $('filterTextInput').value.trim().toLowerCase();
    const groupFilter = $('filterGroupSelect').value;
    const unitFilter = $('filterUnitSelect').value;
    const onlyActive = $('filterOnlyActiveCheck').checked;
    const onlyOverage = $('filterOnlyOverageCheck').checked;

    const filtered = state.usages.filter((u) => {
      if (groupFilter !== 'ALL' && (u.grouping || '') !== groupFilter) return false;
      if (unitFilter !== 'ALL' && (u.unitOfMeasureType || '') !== unitFilter) return false;

      const usageQty = Number(u.usageQuantity) || 0;
      const overageQty = getEffectiveOverageQty(u);
      if (onlyActive && usageQty <= 0) return false;
      if (onlyOverage && overageQty <= 0) return false;

      if (query) {
        const hay = [
          u.name,
          u.partNumber,
          u.grouping,
          u.unitOfMeasureType,
          u.usageNotes
        ].filter(Boolean).join(' ').toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });

    // Ordinamento
    const key = state.sortKey;
    const dir = state.sortDir === 'asc' ? 1 : -1;
    filtered.sort((a, b) => {
      const getVal = (item) => {
        if (key === 'overageQuantity') return getEffectiveOverageQty(item);
        if (key === 'overageCost') return getEffectiveOverageCost(item) ?? -1;
        return item[key];
      };
      let va = getVal(a);
      let vb = getVal(b);

      const numKeys = ['prepayQuantity', 'usageQuantity', 'overageQuantity', 'overageCost'];
      if (numKeys.includes(key)) {
        va = Number(va) || 0;
        vb = Number(vb) || 0;
        return (va - vb) * dir;
      }
      return String(va || '').localeCompare(String(vb || ''), i18n.getLang()) * dir;
    });

    state.filteredUsages = filtered;
    $('usagesCountLabel').textContent = t('countItems', { shown: filtered.length, total: state.usages.length });
    $('exportXlsxBtn').disabled = filtered.length === 0 || !state.overview;
    $('exportCsvBtn').disabled = filtered.length === 0;
    $('exportJsonBtn').disabled = !state.overview;

    updateSortHeaderIndicators();
    renderUsageTable(filtered);
    syncSelectAllVisibleCheckbox();
  }

  function updateSortHeaderIndicators() {
    document.querySelectorAll('.usage-table th.sortable').forEach((th) => {
      th.classList.remove('sort-asc', 'sort-desc');
      if (th.dataset.sort === state.sortKey) {
        th.classList.add(state.sortDir === 'asc' ? 'sort-asc' : 'sort-desc');
      }
    });
  }

  function getItemUnitLabel(item) {
    return String(item?.unitOfMeasureType || '').trim() || t('unitFallback');
  }

  function getSelectedUnits() {
    const units = [];
    const seen = new Set();
    state.selectedItemKeys.forEach((key) => {
      const meta = state.selectedItemsMeta.get(key);
      if (!meta) return;
      const u = getItemUnitLabel(meta);
      if (!seen.has(u)) {
        seen.add(u);
        units.push(u);
      }
    });
    return units;
  }

  function computeRunRateContext() {
    const ov = state.overview || {};
    const startRaw = ov.billingPeriodStartDate || ov.startDate;
    const endRaw = ov.billingPeriodEndDate || ov.endDate;
    const startMs = startRaw ? Date.parse(startRaw) : NaN;
    const endMs = endRaw ? Date.parse(endRaw) : NaN;
    const nowMs = Date.now();

    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
      return { valid: false, reason: t('runRateNoDates') };
    }
    const totalMs = endMs - startMs;
    const totalDays = totalMs / 86400000;
    if (nowMs >= endMs) {
      return { valid: false, reason: t('runRateEnded'), totalDays };
    }
    if (nowMs <= startMs) {
      return { valid: false, reason: t('runRateNotStarted'), totalDays };
    }
    const elapsedMs = nowMs - startMs;
    const elapsedDays = elapsedMs / 86400000;
    const elapsedRatio = elapsedMs / totalMs;
    return {
      valid: true,
      elapsedRatio,
      elapsedDays,
      totalDays
    };
  }

  function renderUsageTable(rows) {
    const tbody = $('usageTableBody');
    const wrap = $('usageTableWrap');
    const empty = $('usageEmptyState');
    const showRunRate = $('showRunRateCheck').checked;
    const runRateColHeader = $('runRateColHeader');
    const runRateInfoBadge = $('runRateInfoBadge');

    runRateColHeader.classList.toggle('hidden', !showRunRate);
    let runRateCtx = { valid: false };
    if (showRunRate) {
      runRateCtx = computeRunRateContext();
      runRateInfoBadge.classList.remove('hidden');
      runRateInfoBadge.textContent = runRateCtx.valid
        ? t('runRateDayProgress', {
            elapsed: runRateCtx.elapsedDays.toFixed(1),
            total: Math.round(runRateCtx.totalDays),
            pct: (runRateCtx.elapsedRatio * 100).toFixed(0)
          })
        : runRateCtx.reason;
    } else {
      runRateInfoBadge.classList.add('hidden');
    }

    if (rows.length === 0) {
      wrap.classList.add('hidden');
      empty.classList.remove('hidden');
      empty.textContent = state.usages.length === 0
        ? t('emptyUsagesPeriod')
        : t('emptyUsagesFiltered');
      return;
    }

    wrap.classList.remove('hidden');
    empty.classList.add('hidden');
    tbody.innerHTML = '';

    const currency = state.overview?.currency;

    rows.forEach((item) => {
      const tr = document.createElement('tr');
      const itemKey = getUsageItemKey(item);
      const isSelected = state.selectedItemKeys.has(itemKey);
      const prepayQty = Number(item.prepayQuantity) || 0;
      const usageQty = Number(item.usageQuantity) || 0;
      const overageQty = getEffectiveOverageQty(item);
      const overageCost = getEffectiveOverageCost(item);
      const isComputedOverage = item.overageQuantity === undefined && overageQty > 0;

      if (overageQty > 0) tr.classList.add('row-overage');
      if (isSelected) tr.classList.add('row-selected');

      const overageHtml = overageQty > 0
        ? `<span class="overage-badge" title="${escapeHtml(isComputedOverage ? t('overageComputedTitle') : t('overageContractTitle'))}">${escapeHtml(formatNumber(overageQty))}${isComputedOverage ? '*' : ''}</span>`
        : `<span class="qty-muted">${escapeHtml(formatNumber(item.overageQuantity ?? 0))}</span>`;

      let overageCostHtml = '<span class="qty-muted">—</span>';
      if (overageCost !== null) {
        const formattedCost = formatCurrency(overageCost, currency);
        overageCostHtml = overageCost > 0
          ? `<span class="overage-cost-val" title="${escapeHtml(t('overageCostTooltip', { qty: formatNumber(overageQty), price: formatCurrency(item.overagePrice, currency) }))}">${escapeHtml(formattedCost)}</span>`
          : `<span class="qty-muted">${escapeHtml(formattedCost)}</span>`;
      }

      let runRateCellHtml = '';
      if (showRunRate) {
        if (!runRateCtx.valid) {
          runRateCellHtml = '<td class="num-col"><span class="qty-muted">—</span></td>';
        } else {
          const projUsage = usageQty / runRateCtx.elapsedRatio;
          const projOverage = prepayQty > 0 ? Math.max(0, projUsage - prepayQty) : 0;
          const hasPrice = item.overagePrice !== undefined && item.overagePrice !== null && Number.isFinite(Number(item.overagePrice));
          const projCostHtml = (projOverage > 0 && hasPrice)
            ? `<div class="item-note">${escapeHtml(t('runRateEstSuffix', { val: formatCurrency(projOverage * Number(item.overagePrice), currency) }))}</div>`
            : '';
          const riskBadge = (prepayQty > 0 && projUsage > prepayQty && usageQty <= prepayQty)
            ? `<div><span class="runrate-warn">${escapeHtml(t('runRateRiskBadge'))}</span></div>`
            : '';
          runRateCellHtml = `
            <td class="num-col">
              <strong>${escapeHtml(formatNumber(Math.round(projUsage * 100) / 100))}</strong>
              ${projCostHtml}
              ${riskBadge}
            </td>
          `;
        }
      }

      const checkTitle = t('selectItemAria', { name: item.name || item.partNumber || 'item' });

      tr.innerHTML = `
        <td class="check-col">
          <input type="checkbox" class="usage-row-check" ${isSelected ? 'checked' : ''} title="${escapeHtml(checkTitle)}" aria-label="${escapeHtml(checkTitle)}" />
        </td>
        <td>
          <div class="item-name">${escapeHtml(item.name || '—')}</div>
          ${item.usageNotes ? `<div class="item-note">${escapeHtml(item.usageNotes)}</div>` : ''}
        </td>
        <td class="mono">${escapeHtml(item.partNumber || '—')}</td>
        <td>${item.unitOfMeasureType ? `<span class="unit-chip">${escapeHtml(item.unitOfMeasureType)}</span>` : '—'}</td>
        <td class="num-col">${escapeHtml(formatNumber(prepayQty))}</td>
        <td class="num-col"><strong>${escapeHtml(formatNumber(usageQty))}</strong></td>
        <td class="num-col">${overageHtml}</td>
        <td class="num-col">${overageCostHtml}</td>
        ${runRateCellHtml}
        <td style="text-align: right;">
          <button type="button" class="gc-btn gc-btn-secondary btn-xs">JSON</button>
        </td>
      `;

      tr.querySelector('.usage-row-check').addEventListener('change', (e) => {
        toggleItemSelection(item, e.target.checked);
      });
      tr.querySelector('button').addEventListener('click', () => {
        openJsonModal(t('modalItemTitle', { name: item.name || item.partNumber || '' }), item);
      });
      tbody.appendChild(tr);
    });
  }

  // =========================================================================
  // SELEZIONE MULTI-ITEM & PRESET PREFERITI
  // =========================================================================
  function toggleItemSelection(item, checked) {
    const key = getUsageItemKey(item);
    if (!key) return;
    if (checked) {
      state.selectedItemKeys.add(key);
      state.selectedItemsMeta.set(key, {
        key,
        name: item.name || item.partNumber || key,
        partNumber: item.partNumber || '',
        unitOfMeasureType: item.unitOfMeasureType || ''
      });
    } else {
      state.selectedItemKeys.delete(key);
      state.selectedItemsMeta.delete(key);
      state.hiddenTrendSeriesKeys.delete(key);
    }
    updateSelectedItemsUI();
    renderUsageTable(state.filteredUsages);
  }

  function syncSelectAllVisibleCheckbox() {
    const selectAllEl = $('selectAllVisibleCheck');
    if (!selectAllEl) return;
    if (state.filteredUsages.length === 0) {
      selectAllEl.checked = false;
      selectAllEl.indeterminate = false;
      return;
    }
    const checkedCount = state.filteredUsages.filter((item) => state.selectedItemKeys.has(getUsageItemKey(item))).length;
    selectAllEl.checked = checkedCount === state.filteredUsages.length;
    selectAllEl.indeterminate = checkedCount > 0 && checkedCount < state.filteredUsages.length;
  }

  function updateSelectedItemsUI() {
    const count = state.selectedItemKeys.size;
    const units = getSelectedUnits();

    $('selectedItemsCount').textContent = count === 1
      ? t('selectedCountOne')
      : t('selectedCountMany', { count });
    $('saveItemPresetBtn').disabled = count === 0;
    $('clearSelectedItemsBtn').disabled = count === 0;
    $('goToTrendBtn').disabled = count === 0;
    $('trendSelectedCount').textContent = String(count);

    const unitBadge = $('selectedUnitBadge');
    if (units.length === 1) {
      unitBadge.classList.remove('hidden');
      unitBadge.textContent = t('selectedUnitBadge', { unit: units[0] });
    } else if (units.length > 1) {
      unitBadge.classList.remove('hidden');
      unitBadge.textContent = t('selectedUnitsMany', { count: units.length, units: units.join(', ') });
    } else {
      unitBadge.classList.add('hidden');
      unitBadge.textContent = '';
    }

    const chipsWrap = $('trendSelectedItemsList');
    chipsWrap.innerHTML = '';

    if (count === 0) {
      chipsWrap.innerHTML = `<span class="helper-text">${escapeHtml(t('trendSelectedEmpty'))}</span>`;
    } else {
      let colorIdx = 0;
      state.selectedItemKeys.forEach((key) => {
        const meta = state.selectedItemsMeta.get(key) || { key, name: key, partNumber: '', unitOfMeasureType: '' };
        const color = TREND_COLORS[colorIdx % TREND_COLORS.length];
        colorIdx += 1;

        const chip = document.createElement('span');
        chip.className = 'trend-chip';
        chip.innerHTML = `
          <span class="trend-chip-dot" style="background: ${color};"></span>
          <span>${escapeHtml(meta.name)}${meta.unitOfMeasureType ? ` (${escapeHtml(meta.unitOfMeasureType)})` : ''}</span>
          <button type="button" class="trend-chip-remove" title="${escapeHtml(t('removeItemTitle'))}" aria-label="${escapeHtml(t('removeBtnAria'))}">&times;</button>
        `;
        chip.querySelector('.trend-chip-remove').addEventListener('click', () => {
          state.selectedItemKeys.delete(key);
          state.selectedItemsMeta.delete(key);
          state.hiddenTrendSeriesKeys.delete(key);
          updateSelectedItemsUI();
          renderUsageTable(state.filteredUsages);
          syncSelectAllVisibleCheckbox();
        });
        chipsWrap.appendChild(chip);
      });
    }

    syncSelectAllVisibleCheckbox();
    if (state.trendPeriodsLoaded.length > 0) {
      renderTrendVisuals();
    }
  }

  function saveCurrentItemPreset() {
    if (state.selectedItemKeys.size === 0) return;
    const unit = getSelectedUnits().join(', ');
    const defaultName = Array.from(state.selectedItemsMeta.values())
      .slice(0, 2)
      .map((m) => m.name)
      .join(' + ');
    const name = window.prompt(t('promptPresetName'), defaultName);
    if (!name || !name.trim()) return;

    const presets = loadTenantJson(ITEM_PRESETS_KEY, []);
    const next = Array.isArray(presets) ? presets : [];
    next.unshift({
      id: `${Date.now()}`,
      name: name.trim(),
      unit,
      items: Array.from(state.selectedItemsMeta.values())
    });
    saveTenantJson(ITEM_PRESETS_KEY, next.slice(0, 12));
    renderSavedItemPresets();
    showAlert(t('alertPresetSaved', { name: name.trim() }), 'success');
  }

  function applySavedItemPreset(preset) {
    if (!preset || !Array.isArray(preset.items) || preset.items.length === 0) return;
    state.selectedItemKeys.clear();
    state.selectedItemsMeta.clear();
    state.hiddenTrendSeriesKeys.clear();

    preset.items.forEach((m) => {
      if (m && m.key) {
        state.selectedItemKeys.add(m.key);
        state.selectedItemsMeta.set(m.key, m);
      }
    });
    updateSelectedItemsUI();
    renderUsageTable(state.filteredUsages);
  }

  function renderSavedItemPresets() {
    const wrap = $('savedPresetsWrap');
    const listEl = $('savedPresetsList');
    if (!wrap || !listEl) return;

    const presets = loadTenantJson(ITEM_PRESETS_KEY, []);
    if (!Array.isArray(presets) || presets.length === 0) {
      wrap.classList.add('hidden');
      listEl.innerHTML = '';
      return;
    }

    wrap.classList.remove('hidden');
    listEl.innerHTML = '';
    presets.forEach((preset) => {
      const chip = document.createElement('span');
      chip.className = 'recent-chip';
      chip.title = `${preset.items?.length || 0} item ${preset.unit ? `(${preset.unit})` : t('unitFallback')}`;
      chip.innerHTML = `
        <span>${escapeHtml(preset.name)} (${preset.items?.length || 0}${preset.unit ? ` · ${escapeHtml(preset.unit)}` : ''})</span>
        <button type="button" class="recent-chip-del" title="${escapeHtml(t('deletePresetTitle'))}" aria-label="${escapeHtml(t('deletePresetTitle'))}">&times;</button>
      `;
      chip.addEventListener('click', (e) => {
        if (e.target.classList.contains('recent-chip-del')) return;
        applySavedItemPreset(preset);
      });
      chip.querySelector('.recent-chip-del').addEventListener('click', (e) => {
        e.stopPropagation();
        const next = loadTenantJson(ITEM_PRESETS_KEY, []).filter((p) => p.id !== preset.id);
        saveTenantJson(ITEM_PRESETS_KEY, next);
        renderSavedItemPresets();
      });
      listEl.appendChild(chip);
    });
  }

  function renderTrendPeriodCheckboxes(preserveChecked = false) {
    const wrap = $('trendPeriodsCheckboxes');
    const checkedValues = new Set();
    if (preserveChecked) {
      wrap.querySelectorAll('.trend-period-cb:checked').forEach((cb) => {
        checkedValues.add(Number(cb.value));
      });
    }
    wrap.innerHTML = '';
    for (let i = 0; i <= 12; i += 1) {
      const label = document.createElement('label');
      label.className = 'period-check-pill';
      label.innerHTML = `
        <input type="checkbox" class="trend-period-cb" value="${i}" ${checkedValues.has(i) ? 'checked' : ''} />
        <span>${escapeHtml(i === 0 ? t('periodCurrentShort') : `-${i}`)}</span>
      `;
      wrap.appendChild(label);
    }
  }

  function setTrendPeriodPreset(count) {
    document.querySelectorAll('.trend-period-cb').forEach((cb) => {
      cb.checked = Number(cb.value) < count;
    });
  }

  function getSelectedTrendPeriodIndices() {
    const indices = new Set();
    document.querySelectorAll('.trend-period-cb:checked').forEach((cb) => {
      indices.add(Number(cb.value));
    });
    const customRaw = $('customTrendPeriodsInput').value.trim();
    if (customRaw) {
      customRaw.split(/[\s,;]+/).forEach((part) => {
        if (/^\d+$/.test(part)) {
          indices.add(Number(part));
        }
      });
    }
    return Array.from(indices).filter((n) => Number.isInteger(n) && n >= 0).sort((a, b) => a - b);
  }

  function cachePeriodOverview(trustorId, index, overview) {
    const startRaw = overview?.billingPeriodStartDate || overview?.startDate || '';
    const endRaw = overview?.billingPeriodEndDate || overview?.endDate || '';
    const label = buildShortPeriodLabel(index, startRaw, endRaw);
    const entry = { index, overview, startRaw, endRaw, label };
    state.periodCache.set(getPeriodCacheKey(trustorId, index), entry);
    return entry;
  }

  function buildShortPeriodLabel(index, startRaw, endRaw) {
    if (startRaw) {
      const d = new Date(startRaw);
      if (!Number.isNaN(d.getTime())) {
        const m = d.toLocaleDateString(i18n.getLocale(), { month: 'short', year: '2-digit' });
        return `${m} (idx ${index})`;
      }
    }
    if (endRaw) {
      const d = new Date(endRaw);
      if (!Number.isNaN(d.getTime())) {
        const m = d.toLocaleDateString(i18n.getLocale(), { month: 'short', year: '2-digit' });
        return `${m} (idx ${index})`;
      }
    }
    return t('periodFallbackLabel', { index });
  }

  async function loadAndRenderTrend() {
    clearAlerts();
    if (!state.selectedTrustorId) {
      showAlert(t('trendNeedClient'), 'warning');
      return;
    }
    if (state.selectedItemKeys.size === 0) {
      showAlert(t('trendNeedItem'), 'warning');
      return;
    }
    const indices = getSelectedTrendPeriodIndices();
    if (indices.length === 0) {
      showAlert(t('trendNeedPeriod'), 'warning');
      return;
    }

    const btn = $('loadTrendBtn');
    const statusEl = $('trendStatusText');
    btn.disabled = true;
    state.trendLoading = true;
    statusEl.classList.remove('hidden');

    const loaded = [];
    const unavailable = [];
    const failed = [];

    for (let i = 0; i < indices.length; i += 1) {
      const idx = indices[i];
      const cacheKey = getPeriodCacheKey(state.selectedTrustorId, idx);
      if (state.periodCache.has(cacheKey)) {
        loaded.push(state.periodCache.get(cacheKey));
        continue;
      }

      statusEl.textContent = t('trendLoadingProgress', { current: i + 1, total: indices.length });
      try {
        const result = await billingAdapter.getBillingOverview(state.selectedTrustorId, idx);
        loaded.push(cachePeriodOverview(state.selectedTrustorId, idx, result.overview || {}));
      } catch (err) {
        if (err.status === 404) {
          unavailable.push(idx);
        } else {
          failed.push(`idx ${idx} (${err.message})`);
        }
      }
    }

    // Ordina cronologicamente dal più vecchio al più recente
    loaded.sort((a, b) => {
      const ta = a.startRaw ? Date.parse(a.startRaw) : NaN;
      const tb = b.startRaw ? Date.parse(b.startRaw) : NaN;
      if (Number.isFinite(ta) && Number.isFinite(tb) && ta !== tb) {
        return ta - tb;
      }
      return b.index - a.index;
    });

    state.trendPeriodsLoaded = loaded;
    state.trendLoading = false;
    btn.disabled = false;

    state.lastTrendStatus = { loadedCount: loaded.length, unavailable, failed };
    statusEl.textContent = formatTrendStatusText(state.lastTrendStatus);

    updateStepper(4);
    renderTrendVisuals();
  }

  function findItemInPeriodOverview(overview, meta) {
    const list = Array.isArray(overview?.usages) ? overview.usages : [];
    const byKey = list.find((u) => getUsageItemKey(u) === meta.key);
    if (byKey) return byKey;
    if (meta.partNumber) {
      const byPart = list.find((u) => u.partNumber === meta.partNumber);
      if (byPart) return byPart;
    }
    return list.find((u) => u.name === meta.name) || null;
  }

  function buildTrendSeries() {
    const periods = state.trendPeriodsLoaded;
    const series = [];
    let colorIdx = 0;

    state.selectedItemKeys.forEach((key) => {
      const meta = state.selectedItemsMeta.get(key) || { key, name: key, partNumber: '', unitOfMeasureType: '' };
      const color = TREND_COLORS[colorIdx % TREND_COLORS.length];
      colorIdx += 1;

      const points = periods.map((p) => {
        const match = findItemInPeriodOverview(p.overview, meta);
        if (!match) {
          return {
            period: p,
            found: false,
            usageQty: null,
            prepayQty: null,
            overageQty: null,
            overageCost: null,
            currency: p.overview?.currency
          };
        }
        return {
          period: p,
          found: true,
          usageQty: Number(match.usageQuantity) || 0,
          prepayQty: Number(match.prepayQuantity) || 0,
          overageQty: getEffectiveOverageQty(match),
          overageCost: getEffectiveOverageCost(match),
          currency: p.overview?.currency
        };
      });

      series.push({ meta, color, points });
    });

    return { periods, series };
  }

  function renderTrendVisuals() {
    const periods = state.trendPeriodsLoaded;
    const hasData = periods.length > 0 && state.selectedItemKeys.size > 0;

    $('trendChartSection').classList.toggle('hidden', !hasData);
    $('trendTableSection').classList.toggle('hidden', !hasData);
    $('trendEmptyState').classList.toggle('hidden', hasData);
    $('exportTrendCsvBtn').disabled = !hasData;

    if (!hasData) {
      disposeAllTrendCharts();
      $('trendTableHead').innerHTML = '';
      $('trendTableBody').innerHTML = '';
      return;
    }

    const { series } = buildTrendSeries();
    renderTrendChartECharts(periods, series);
    renderTrendMatrixTable(periods, series);
  }

  function getChartBaseValue(seriesItem, metricKey) {
    const readVal = (pt) => {
      if (!pt.found) return null;
      if (metricKey === 'overage_qty') return pt.overageQty;
      if (metricKey === 'overage_cost') return pt.overageCost ?? 0;
      return pt.usageQty;
    };
    for (let i = 0; i < seriesItem.points.length; i += 1) {
      const v = readVal(seriesItem.points[i]);
      if (v !== null && v > 0) return v;
    }
    return null;
  }

  function computeOverageDataSegments(points) {
    const segments = [];
    for (let i = 0; i < points.length - 1; i += 1) {
      const a = points[i];
      const b = points[i + 1];
      if (!a.found || !b.found) continue;

      const u0 = a.usageQty;
      const p0 = a.prepayQty;
      const u1 = b.usageQty;
      const p1 = b.prepayQty;

      const over0 = u0 > p0;
      const over1 = u1 > p1;
      if (!over0 && !over1) continue;

      if (over0 && over1) {
        segments.push([[i, u0], [i + 1, u1], [i + 1, p1], [i, p0]]);
      } else {
        const denom = (u1 - u0) - (p1 - p0);
        if (Math.abs(denom) < 1e-9) continue;
        const t = Math.max(0, Math.min(1, (p0 - u0) / denom));
        const xc = i + t;
        const vc = u0 + t * (u1 - u0);
        if (over0) {
          segments.push([[i, u0], [xc, vc], [i, p0]]);
        } else {
          segments.push([[xc, vc], [i + 1, u1], [i + 1, p1]]);
        }
      }
    }
    return segments;
  }

  function buildSeriesDisplayLabels(series) {
    const counts = new Map();
    series.forEach((s) => {
      const base = s.meta.name;
      counts.set(base, (counts.get(base) || 0) + 1);
    });
    return series.map((s) => {
      const dup = (counts.get(s.meta.name) || 0) > 1;
      return dup && s.meta.partNumber ? `${s.meta.name} (${s.meta.partNumber})` : s.meta.name;
    });
  }

  function buildTrendEChartsOption(periods, series, overrides = {}) {
    const chartType = overrides.chartType || $('trendChartTypeSelect').value;
    const metric = overrides.metric || $('trendMetricSelect').value;
    const scale = overrides.scale || $('trendScaleSelect').value;
    const isUsageMetric = metric === 'usage_prepay';
    const isAbsolute = scale === 'absolute';

    if (!overrides.forPrint) {
      $('prepayToggleWrap').classList.toggle('hidden', !isUsageMetric || !isAbsolute);
      $('overageAreaToggleWrap').classList.toggle('hidden', !isUsageMetric || !isAbsolute || chartType !== 'line');
    }

    const showPrepay = isUsageMetric && isAbsolute && (overrides.showPrepay !== undefined ? overrides.showPrepay : $('showPrepayInChartCheck').checked);
    const showOverageArea = showPrepay && chartType === 'line' && (overrides.showOverageArea !== undefined ? overrides.showOverageArea : $('showOverageAreaCheck').checked);

    const dark = overrides.forceLight ? false : isDarkTheme();
    const textMuted = dark ? '#94a3b8' : '#6b7280';
    const axisLabelColor = dark ? '#cbd5e1' : '#475569';
    const gridColor = dark ? '#1e293b' : '#e5e7eb';
    const axisLineColor = dark ? '#334155' : '#cbd5e1';
    const currencySample = periods.find((p) => p.overview?.currency)?.overview?.currency;

    const labels = buildSeriesDisplayLabels(series);
    const legendSelected = {};
    series.forEach((s, idx) => {
      legendSelected[labels[idx]] = !state.hiddenTrendSeriesKeys.has(s.meta.key);
    });

    const rawMetricVal = (pt) => {
      if (!pt.found) return null;
      if (metric === 'overage_qty') return pt.overageQty;
      if (metric === 'overage_cost') return pt.overageCost ?? 0;
      return pt.usageQty;
    };

    const echartsSeries = [];
    const overagePolygons = [];

    series.forEach((s, idx) => {
      const label = labels[idx];
      const base = !isAbsolute ? getChartBaseValue(s, metric) : null;
      const isVisible = !state.hiddenTrendSeriesKeys.has(s.meta.key);

      const mainData = s.points.map((pt) => {
        const raw = rawMetricVal(pt);
        if (raw === null) return null;
        if (isAbsolute) return raw;
        if (!base) return 0;
        return Math.round((raw / base) * 1000) / 10;
      });

      const primarySeries = {
        name: label,
        type: chartType,
        data: mainData,
        color: s.color,
        smooth: false,
        symbol: 'circle',
        symbolSize: 8,
        barMaxWidth: 34,
        itemStyle: {
          color: (params) => {
            const pt = s.points[params.dataIndex];
            if (chartType === 'line' && pt?.overageQty > 0) return '#dc2626';
            return s.color;
          },
          borderColor: (params) => {
            const pt = s.points[params.dataIndex];
            if (pt?.overageQty > 0) return '#dc2626';
            return dark ? '#0f172a' : '#ffffff';
          },
          borderWidth: chartType === 'line' ? 2 : 0
        },
        lineStyle: { width: 2.5, color: s.color },
        emphasis: { focus: 'series' },
        z: 3
      };

      if (!isAbsolute && idx === 0) {
        primarySeries.markLine = {
          silent: true,
          symbol: 'none',
          lineStyle: { color: textMuted, type: 'dashed', width: 1 },
          label: { formatter: 'Base 100', color: textMuted, fontSize: 11 },
          data: [{ yAxis: 100 }]
        };
      }

      echartsSeries.push(primarySeries);

      if (showPrepay) {
        echartsSeries.push({
          name: `${label} · Prepay`,
          type: chartType,
          data: isVisible ? s.points.map((pt) => (pt.found ? pt.prepayQty : null)) : [],
          color: s.color,
          symbol: 'rect',
          symbolSize: 8,
          barMaxWidth: 28,
          itemStyle: {
            color: chartType === 'bar' ? 'transparent' : (dark ? '#0f172a' : '#ffffff'),
            borderColor: s.color,
            borderWidth: 1.8,
            borderType: chartType === 'bar' ? 'dashed' : 'solid',
            opacity: 0.85
          },
          lineStyle: { width: 2, type: 'dashed', color: s.color, opacity: 0.85 },
          z: 2
        });
      }

      if (showOverageArea && isVisible) {
        computeOverageDataSegments(s.points).forEach((poly) => {
          overagePolygons.push(poly);
        });
      }
    });

    if (showOverageArea && overagePolygons.length > 0) {
      echartsSeries.push({
        name: '__overage_area__',
        type: 'custom',
        silent: true,
        clip: true,
        z: 1,
        data: [0],
        renderItem: (params, api) => ({
          type: 'group',
          children: overagePolygons.map((poly) => ({
            type: 'polygon',
            shape: {
              points: poly.map((coord) => api.coord(coord))
            },
            style: {
              fill: 'rgba(239, 68, 68, 0.18)'
            }
          }))
        })
      });
    }

    if (!overrides.forPrint) {
      const hintParts = [t('chartHintLegend'), t('chartHintZoom')];
      if (showPrepay) {
        hintParts.push(showOverageArea ? t('chartHintPrepayArea') : t('chartHintPrepay'));
      }
      $('trendChartHint').textContent = hintParts.join(' · ');
    }

    const hasSlider = !overrides.forPrint && periods.length > 6;

    return {
      backgroundColor: overrides.backgroundColor || 'transparent',
      animationDuration: overrides.forPrint ? 0 : 300,
      color: TREND_COLORS,
      legend: {
        type: 'scroll',
        top: 4,
        left: 8,
        right: 8,
        data: labels,
        selected: legendSelected,
        textStyle: { color: axisLabelColor, fontSize: 12, fontWeight: 600 },
        pageTextStyle: { color: textMuted }
      },
      grid: {
        top: 46,
        left: 16,
        right: 20,
        bottom: hasSlider ? 48 : 18,
        containLabel: true
      },
      tooltip: {
        trigger: 'axis',
        confine: true,
        backgroundColor: dark ? 'rgba(15, 23, 42, 0.96)' : 'rgba(15, 23, 42, 0.94)',
        borderColor: dark ? '#334155' : '#1e293b',
        textStyle: { color: '#f8fafc', fontSize: 12 },
        axisPointer: {
          type: chartType === 'bar' ? 'shadow' : 'line',
          lineStyle: { color: '#64748b', type: 'dashed' }
        },
        formatter: (params) => {
          const list = Array.isArray(params) ? params : [params];
          if (!list.length) return '';
          const pIdx = list[0].dataIndex;
          const period = periods[pIdx];
          if (!period) return '';
          const dateRange = (period.startRaw || period.endRaw)
            ? `${formatDateOnly(period.startRaw)} → ${formatDateOnly(period.endRaw)}`
            : period.label;

          const rowsHtml = series.map((s, idx) => {
            if (state.hiddenTrendSeriesKeys.has(s.meta.key)) return '';
            const pt = s.points[pIdx];
            const label = labels[idx];
            if (!pt || !pt.found) {
              return `
                <div style="margin-top:4px; opacity:0.65;">
                  <span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${s.color};margin-right:6px;"></span>
                  ${escapeHtml(label)}: —
                </div>
              `;
            }
            let detailLine = '';
            if (!isAbsolute) {
              const base = getChartBaseValue(s, metric);
              const raw = rawMetricVal(pt);
              const idxVal = base && raw !== null ? Math.round((raw / base) * 1000) / 10 : 0;
              detailLine = `${escapeHtml(t('tooltipIndex'))}: <strong>${escapeHtml(formatNumber(idxVal))}</strong>`;
            } else if (metric === 'overage_qty') {
              detailLine = `${escapeHtml(t('tooltipOverageQty'))}: <strong>${escapeHtml(formatNumber(pt.overageQty))}</strong>`;
            } else if (metric === 'overage_cost') {
              detailLine = `${escapeHtml(t('tooltipOveragePartner'))}: <strong>${escapeHtml(pt.overageCost !== null ? formatCurrency(pt.overageCost, pt.currency) : '—')}</strong>`;
            } else {
              const ovBadge = pt.overageQty > 0 ? ` · <span style="color:#fca5a5;">${escapeHtml(t('overageBadgeShort'))} ${escapeHtml(formatNumber(pt.overageQty))}</span>` : '';
              const costBit = (pt.overageCost !== null && pt.overageCost > 0) ? escapeHtml(t('tooltipPartnerCostBit', { val: formatCurrency(pt.overageCost, pt.currency) })) : '';
              detailLine = `${escapeHtml(t('tooltipUsage'))}: <strong>${escapeHtml(formatNumber(pt.usageQty))}</strong> · ${escapeHtml(t('tooltipPrepay'))}: ${escapeHtml(formatNumber(pt.prepayQty))}${ovBadge}${costBit}`;
            }
            return `
              <div style="margin-top:6px;">
                <div style="font-weight:700; color:#e2e8f0;">
                  <span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${s.color};margin-right:6px;"></span>
                  ${escapeHtml(label)}
                </div>
                <div style="padding-left:14px; color:#cbd5e1;">${detailLine}</div>
              </div>
            `;
          }).filter(Boolean).join('');

          return `
            <div style="font-weight:700; color:#93c5fd;">${escapeHtml(period.label)}</div>
            <div style="font-size:11px; color:#94a3b8; margin-bottom:4px;">${escapeHtml(dateRange)}</div>
            ${rowsHtml}
          `;
        }
      },
      xAxis: {
        type: 'category',
        data: periods.map((p) => p.label),
        boundaryGap: chartType === 'bar',
        axisLine: { lineStyle: { color: axisLineColor } },
        axisTick: { lineStyle: { color: axisLineColor } },
        axisLabel: { color: axisLabelColor, fontSize: 11 }
      },
      yAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: gridColor } },
        axisLabel: {
          color: textMuted,
          fontSize: 11,
          formatter: (val) => {
            const rounded = Math.round(val * 100) / 100;
            if (!isAbsolute) return formatNumber(rounded);
            if (metric === 'overage_cost') return formatCurrency(rounded, currencySample);
            return formatNumber(rounded);
          }
        }
      },
      dataZoom: [
        { type: 'inside', xAxisIndex: 0 },
        ...(hasSlider ? [{
          type: 'slider',
          xAxisIndex: 0,
          height: 18,
          bottom: 8,
          borderColor: axisLineColor,
          textStyle: { color: textMuted }
        }] : [])
      ],
      series: echartsSeries
    };
  }

  function disposeAllTrendCharts() {
    state.chartEntries.forEach((entry) => {
      try { entry.instance?.dispose(); } catch {}
    });
    state.chartEntries.clear();
    const grid = $('trendChartsGrid');
    if (grid) grid.innerHTML = '';
  }

  function groupTrendSeriesByUnit(series) {
    const map = new Map();
    series.forEach((s) => {
      const unit = getItemUnitLabel(s.meta);
      if (!map.has(unit)) {
        map.set(unit, []);
      }
      map.get(unit).push(s);
    });
    return Array.from(map.entries()).map(([unit, groupSeries]) => ({ unit, series: groupSeries }));
  }

  function renderTrendChartECharts(periods, series) {
    const grid = $('trendChartsGrid');
    if (!window.echarts) {
      disposeAllTrendCharts();
      grid.innerHTML = `<div class="empty-state">${escapeHtml(t('echartsMissing'))}</div>`;
      return;
    }

    const unitGroups = groupTrendSeriesByUnit(series);
    grid.classList.toggle('is-multi', unitGroups.length > 1);
    const targetTheme = isDarkTheme() ? 'dark' : null;

    const existingKeys = Array.from(state.chartEntries.keys());
    const nextKeys = unitGroups.map((g) => g.unit);
    const canReuse = existingKeys.length === nextKeys.length
      && existingKeys.every((k, i) => k === nextKeys[i])
      && Array.from(state.chartEntries.values()).every((e) => e.theme === targetTheme);

    if (!canReuse) {
      disposeAllTrendCharts();

      unitGroups.forEach(({ unit, series: groupSeries }) => {
        const card = document.createElement('div');
        card.className = 'trend-unit-chart-card';

        const header = document.createElement('div');
        header.className = 'trend-unit-chart-header';

        const titleWrap = document.createElement('div');
        titleWrap.className = 'trend-unit-chart-title';
        const titleEl = document.createElement('span');
        const countEl = document.createElement('span');
        countEl.className = 'products-count-badge';
        titleWrap.appendChild(titleEl);
        titleWrap.appendChild(countEl);

        const actionsWrap = document.createElement('div');
        actionsWrap.className = 'trend-chart-export-btns';
        const svgBtn = document.createElement('button');
        svgBtn.type = 'button';
        svgBtn.className = 'gc-btn gc-btn-secondary btn-xs';
        const pngBtn = document.createElement('button');
        pngBtn.type = 'button';
        pngBtn.className = 'gc-btn gc-btn-secondary btn-xs';
        actionsWrap.appendChild(svgBtn);
        actionsWrap.appendChild(pngBtn);

        header.appendChild(titleWrap);
        header.appendChild(actionsWrap);

        const boxEl = document.createElement('div');
        boxEl.className = 'trend-echarts-box';
        boxEl.setAttribute('role', 'img');
        boxEl.setAttribute('aria-label', t('chartUnitHeader', { unit }));

        card.appendChild(header);
        card.appendChild(boxEl);
        grid.appendChild(card);

        const instance = window.echarts.init(boxEl, targetTheme, { renderer: 'canvas' });
        const entry = {
          unit,
          instance,
          theme: targetTheme,
          option: null,
          periods,
          series: groupSeries,
          boxEl,
          titleEl,
          countEl,
          svgBtn,
          pngBtn
        };

        svgBtn.addEventListener('click', () => exportTrendChartSvg(unit));
        pngBtn.addEventListener('click', () => exportTrendChartPng(unit));

        instance.on('legendselectchanged', (ev) => {
          const labels = buildSeriesDisplayLabels(entry.series || []);
          (entry.series || []).forEach((s, idx) => {
            const label = labels[idx];
            if (Object.prototype.hasOwnProperty.call(ev.selected, label)) {
              if (ev.selected[label]) state.hiddenTrendSeriesKeys.delete(s.meta.key);
              else state.hiddenTrendSeriesKeys.add(s.meta.key);
            }
          });
          if (entry.periods && entry.series) {
            const nextOpt = buildTrendEChartsOption(entry.periods, entry.series);
            entry.option = nextOpt;
            entry.instance.setOption(nextOpt, true);
          }
        });

        state.chartEntries.set(unit, entry);
      });
    }

    unitGroups.forEach(({ unit, series: groupSeries }) => {
      const entry = state.chartEntries.get(unit);
      if (!entry) return;
      entry.periods = periods;
      entry.series = groupSeries;
      entry.titleEl.textContent = t('chartUnitHeader', { unit });
      entry.countEl.textContent = groupSeries.length === 1
        ? t('chartUnitItemsOne')
        : t('chartUnitItemsMany', { count: groupSeries.length });
      entry.svgBtn.textContent = t('exportSvgBtn');
      entry.pngBtn.textContent = t('exportPngBtn');
      entry.boxEl.setAttribute('aria-label', t('chartUnitHeader', { unit }));

      const option = buildTrendEChartsOption(periods, groupSeries);
      entry.option = option;
      entry.instance.setOption(option, true);
      entry.instance.resize();
    });
  }

  function exportTrendChartPng(unit) {
    const entry = state.chartEntries.get(unit);
    if (!entry?.instance || !state.trendPeriodsLoaded.length || !state.selectedItemKeys.size) return;
    const bgHex = isDarkTheme() ? '#0f172a' : '#ffffff';
    const dataUrl = entry.instance.getDataURL({
      type: 'png',
      pixelRatio: 2,
      backgroundColor: bgHex
    });
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `clients_billing_chart_${safeFileSlug(state.selectedTrustorId)}_${safeFileSlug(unit)}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  function exportTrendChartSvg(unit) {
    const entry = state.chartEntries.get(unit);
    if (!window.echarts || !entry?.option || !state.trendPeriodsLoaded.length || !state.selectedItemKeys.size) return;
    const container = entry.boxEl;
    const width = Math.max(container.clientWidth || 920, 640);
    const height = Math.max(container.clientHeight || 390, 340);
    const bgHex = isDarkTheme() ? '#0f172a' : '#ffffff';

    const tempDiv = document.createElement('div');
    tempDiv.style.cssText = `position:fixed;left:-99999px;top:0;width:${width}px;height:${height}px;`;
    document.body.appendChild(tempDiv);

    try {
      const targetTheme = isDarkTheme() ? 'dark' : null;
      const svgChart = window.echarts.init(tempDiv, targetTheme, { renderer: 'svg', width, height });
      const exportOpt = Object.assign({}, entry.option, {
        animation: false,
        backgroundColor: bgHex
      });
      svgChart.setOption(exportOpt, true);
      const svgDataUrl = svgChart.getDataURL({ type: 'svg', backgroundColor: bgHex });
      svgChart.dispose();

      const a = document.createElement('a');
      a.href = svgDataUrl;
      a.download = `clients_billing_chart_${safeFileSlug(state.selectedTrustorId)}_${safeFileSlug(unit)}.svg`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } finally {
      document.body.removeChild(tempDiv);
    }
  }

  function renderTrendMatrixTable(periods, series) {
    const thead = $('trendTableHead');
    const tbody = $('trendTableBody');

    const periodHeaders = periods.map((p) => {
      const sub = (p.startRaw || p.endRaw) ? `${formatDateOnly(p.startRaw)} → ${formatDateOnly(p.endRaw)}` : '';
      return `<th class="num-col" title="${escapeHtml(sub)}">${escapeHtml(p.label)}</th>`;
    }).join('');

    thead.innerHTML = `
      <tr>
        <th>${escapeHtml(t('trendTableColItem'))}</th>
        <th>${escapeHtml(t('trendTableColUnit'))}</th>
        ${periodHeaders}
        <th class="num-col">${escapeHtml(t('trendTableColDelta'))}</th>
      </tr>
    `;

    tbody.innerHTML = '';
    series.forEach((s) => {
      const tr = document.createElement('tr');
      const cells = s.points.map((pt) => {
        if (!pt.found) {
          return '<td class="num-col"><span class="qty-muted">—</span></td>';
        }
        const ovMark = pt.overageQty > 0
          ? ` <span class="overage-badge" title="${escapeHtml(t('overageBadgeTitle', { qty: formatNumber(pt.overageQty) }))}">${escapeHtml(t('overageBadgeShort'))}</span>`
          : '';
        return `
          <td class="num-col">
            <div><strong>${escapeHtml(formatNumber(pt.usageQty))}</strong>${ovMark}</div>
            <div class="trend-cell-prepay">${escapeHtml(t('tooltipPrepay'))}: ${escapeHtml(formatNumber(pt.prepayQty))}</div>
          </td>
        `;
      }).join('');

      const foundPts = s.points.filter((pt) => pt.found);
      let deltaHtml = '<span class="trend-delta-flat">—</span>';
      if (foundPts.length >= 2) {
        const firstVal = foundPts[0].usageQty;
        const lastVal = foundPts[foundPts.length - 1].usageQty;
        const diff = lastVal - firstVal;
        const pct = firstVal !== 0 ? (diff / firstVal) * 100 : null;
        const sign = diff > 0 ? '+' : '';
        const cls = diff > 0 ? 'trend-delta-up' : (diff < 0 ? 'trend-delta-down' : 'trend-delta-flat');
        const pctStr = pct !== null ? ` (${sign}${pct.toFixed(1)}%)` : '';
        deltaHtml = `<span class="${cls}">${escapeHtml(`${sign}${formatNumber(diff)}${pctStr}`)}</span>`;
      }

      tr.innerHTML = `
        <td>
          <div style="display:flex; align-items:center; gap:7px;">
            <span class="trend-chip-dot" style="background:${s.color};"></span>
            <div>
              <div class="item-name">${escapeHtml(s.meta.name)}</div>
              ${s.meta.partNumber ? `<div class="item-note mono">${escapeHtml(s.meta.partNumber)}</div>` : ''}
            </div>
          </div>
        </td>
        <td>${s.meta.unitOfMeasureType ? `<span class="unit-chip">${escapeHtml(s.meta.unitOfMeasureType)}</span>` : '—'}</td>
        ${cells}
        <td class="num-col">${deltaHtml}</td>
      `;
      tbody.appendChild(tr);
    });
  }

  function exportTrendCsv() {
    if (!state.trendPeriodsLoaded.length || !state.selectedItemKeys.size) return;
    const { periods, series } = buildTrendSeries();
    const csvEscape = (v) => {
      const s = v === null || v === undefined ? '' : String(v);
      return `"${s.replace(/"/g, '""')}"`;
    };
    const periodHeaders = [];
    periods.forEach((p) => {
      const tag = `${p.label} [${p.startRaw || ''}]`;
      periodHeaders.push(`${tag} - UsageQty`);
      periodHeaders.push(`${tag} - PrepayQty`);
    });
    const headers = [
      'TrustorOrgId',
      'ItemName',
      'PartNumber',
      'UnitOfMeasureType',
      ...periodHeaders
    ];
    const rows = series.map((s) => {
      const vals = [];
      s.points.forEach((pt) => {
        vals.push(pt.found ? pt.usageQty : '');
        vals.push(pt.found ? pt.prepayQty : '');
      });
      return [
        state.selectedTrustorId,
        s.meta.name,
        s.meta.partNumber,
        s.meta.unitOfMeasureType,
        ...vals
      ].map(csvEscape).join(',');
    });

    const csvContent = '\uFEFF' + [headers.join(','), ...rows].join('\r\n');
    downloadBlob(csvContent, 'text/csv;charset=utf-8;', `clients_billing_trend_${safeFileSlug(state.selectedTrustorId)}.csv`);
  }

  function safeFileSlug(str) {
    return String(str || 'cliente').replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'cliente';
  }

  // =========================================================================
  // STAMPA / PDF PER IL CLIENTE (ESCLUDE TUTTI I COSTI AL PARTNER)
  // =========================================================================
  function renderClientPrintChartDataUrl(periods, series) {
    if (!window.echarts || !periods.length || !series.length) return '';
    const currentMetric = $('trendMetricSelect').value;
    // Per il PDF cliente non esportiamo mai grafici economici (costi al partner)
    const safeMetric = currentMetric === 'overage_cost' ? 'usage_prepay' : currentMetric;
    const width = 920;
    const height = 340;
    const tempDiv = document.createElement('div');
    tempDiv.style.cssText = `position:fixed;left:-99999px;top:0;width:${width}px;height:${height}px;`;
    document.body.appendChild(tempDiv);

    try {
      const printChart = window.echarts.init(tempDiv, null, { renderer: 'canvas', width, height });
      const opt = buildTrendEChartsOption(periods, series, {
        metric: safeMetric,
        forceLight: true,
        forPrint: true,
        backgroundColor: '#ffffff'
      });
      printChart.setOption(opt, true);
      const dataUrl = printChart.getDataURL({
        type: 'png',
        pixelRatio: 2,
        backgroundColor: '#ffffff'
      });
      printChart.dispose();
      return { dataUrl, safeMetric };
    } catch {
      return '';
    } finally {
      document.body.removeChild(tempDiv);
    }
  }

  async function prepareAndPrintClientReport() {
    if (!state.overview) {
      showAlert(t('printNeedData'), 'warning');
      return;
    }

    const ov = state.overview || {};
    const trustorFromList = state.trustors.find((c) => c.id === state.selectedTrustorId);
    const orgTitle = ov.organization?.name || ov.name || trustorFromList?.name || state.selectedTrustorId;
    const startRaw = ov.billingPeriodStartDate || ov.startDate;
    const endRaw = ov.billingPeriodEndDate || ov.endDate;
    const periodRange = (startRaw || endRaw)
      ? `${formatDateOnly(startRaw)} → ${formatDateOnly(endRaw)}`
      : t('overviewPeriodFallback');
    const generatedAt = new Date().toLocaleString(i18n.getLocale(), {
      year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'
    });

    // KPI esclusivamente quantitativi (NO costi partner)
    let activeCount = 0;
    let overageCount = 0;
    state.usages.forEach((u) => {
      if ((Number(u.usageQuantity) || 0) > 0) activeCount += 1;
      if (getEffectiveOverageQty(u) > 0) overageCount += 1;
    });

    // Metadati solo non economici (esclusi minimumMonthlyAmount, valuta e prezzi)
    const nonEconomicMeta = [
      { label: t('printMetaStatus'), value: ov.status },
      { label: t('printMetaSubType'), value: ov.subscriptionType },
      { label: t('printMetaPeriodStart'), value: startRaw ? formatDateTime(startRaw) : '' },
      { label: t('printMetaPeriodEnd'), value: endRaw ? formatDateTime(endRaw) : '' },
      { label: t('printMetaContractStart'), value: ov.contractEffectiveDate ? formatDateOnly(ov.contractEffectiveDate) : '' },
      { label: t('printMetaContractEnd'), value: ov.contractEndDate ? formatDateOnly(ov.contractEndDate) : '' },
      {
        label: t('printMetaRamp'),
        value: ov.inRampPeriod !== undefined
          ? `${ov.inRampPeriod ? t('yes') : t('no')}${ov.rampPeriodStartDate || ov.rampPeriodEndDate ? ` (${formatDateOnly(ov.rampPeriodStartDate)} → ${formatDateOnly(ov.rampPeriodEndDate)})` : ''}`
          : ''
      }
    ].filter((m) => m.value);

    const showRunRate = $('showRunRateCheck').checked;
    const runRateCtx = showRunRate ? computeRunRateContext() : { valid: false };
    const includeRunRateCol = showRunRate && runRateCtx.valid;

    const usageRowsHtml = state.filteredUsages.map((item) => {
      const prepayQty = Number(item.prepayQuantity) || 0;
      const usageQty = Number(item.usageQuantity) || 0;
      const overageQty = getEffectiveOverageQty(item);
      const isComputedOverage = item.overageQuantity === undefined && overageQty > 0;

      let rrCell = '';
      if (includeRunRateCol) {
        const projUsage = usageQty / runRateCtx.elapsedRatio;
        const risk = (prepayQty > 0 && projUsage > prepayQty && usageQty <= prepayQty)
          ? `<div><span class="pr-risk-badge">${escapeHtml(t('runRateRiskBadge'))}</span></div>`
          : '';
        rrCell = `<td class="num"><strong>${escapeHtml(formatNumber(Math.round(projUsage * 100) / 100))}</strong>${risk}</td>`;
      }

      return `
        <tr class="${overageQty > 0 ? 'is-overage' : ''}">
          <td>
            <strong>${escapeHtml(item.name || '—')}</strong>
            ${item.usageNotes ? `<div class="pr-sub">${escapeHtml(item.usageNotes)}</div>` : ''}
          </td>
          <td>${escapeHtml(item.partNumber || '—')}</td>
          <td>${escapeHtml(item.unitOfMeasureType || '—')}</td>
          <td class="num">${escapeHtml(formatNumber(prepayQty))}</td>
          <td class="num"><strong>${escapeHtml(formatNumber(usageQty))}</strong></td>
          <td class="num">${overageQty > 0 ? `<span class="pr-ov-badge">${escapeHtml(formatNumber(overageQty))}${isComputedOverage ? '*' : ''}</span>` : '0'}</td>
          ${rrCell}
        </tr>
      `;
    }).join('');

    // Sezione Trend storico (solo quantità, zero costi partner)
    let trendSectionHtml = '';
    if (state.trendPeriodsLoaded.length > 0 && state.selectedItemKeys.size > 0) {
      const { periods, series } = buildTrendSeries();
      const unitGroups = groupTrendSeriesByUnit(series);
      const currentMetric = $('trendMetricSelect').value;
      const safeMetric = currentMetric === 'overage_cost' ? 'usage_prepay' : currentMetric;
      const metricLabel = safeMetric === 'overage_qty'
        ? t('metricOverageQty')
        : ($('trendScaleSelect').value === 'base100' ? t('printMetricBase100') : t('printMetricUsagePrepay'));

      const chartsHtml = unitGroups.map(({ unit, series: groupSeries }) => {
        const chartResult = renderClientPrintChartDataUrl(periods, groupSeries);
        if (!chartResult?.dataUrl) return '';
        return `
          <div class="pr-chart-box">
            ${unitGroups.length > 1 ? `<div class="pr-chart-title">${escapeHtml(t('printChartUnitTitle', { unit }))}</div>` : ''}
            <img class="pr-chart-img" src="${chartResult.dataUrl}" alt="${escapeHtml(t('printChartUnitTitle', { unit }))}" />
            <div class="pr-note">${escapeHtml(t('printChartMetricNote', { metric: metricLabel }))}</div>
          </div>
        `;
      }).join('');

      const pHeaders = periods.map((p) => `<th class="num">${escapeHtml(p.label)}</th>`).join('');
      const matrixRows = series.map((s) => {
        const pCells = s.points.map((pt) => {
          if (!pt.found) return '<td class="num">—</td>';
          const ovBadge = pt.overageQty > 0 ? ` <span class="pr-ov-badge">${escapeHtml(t('overageBadgeShort'))}</span>` : '';
          return `<td class="num"><strong>${escapeHtml(formatNumber(pt.usageQty))}</strong>${ovBadge}<div class="pr-sub">${escapeHtml(t('tooltipPrepay'))}: ${escapeHtml(formatNumber(pt.prepayQty))}</div></td>`;
        }).join('');
        const foundPts = s.points.filter((pt) => pt.found);
        let delta = '—';
        if (foundPts.length >= 2) {
          const first = foundPts[0].usageQty;
          const last = foundPts[foundPts.length - 1].usageQty;
          const diff = last - first;
          const pct = first !== 0 ? ` (${diff > 0 ? '+' : ''}${((diff / first) * 100).toFixed(1)}%)` : '';
          delta = `${diff > 0 ? '+' : ''}${formatNumber(diff)}${pct}`;
        }
        return `
          <tr>
            <td><strong>${escapeHtml(s.meta.name)}</strong>${s.meta.partNumber ? `<div class="pr-sub">${escapeHtml(s.meta.partNumber)}</div>` : ''}</td>
            <td>${escapeHtml(s.meta.unitOfMeasureType || '—')}</td>
            ${pCells}
            <td class="num"><strong>${escapeHtml(delta)}</strong></td>
          </tr>
        `;
      }).join('');

      trendSectionHtml = `
        <div class="pr-section">
          <div class="pr-section-title">${escapeHtml(t('printTrendTitle'))}</div>
          ${chartsHtml}
          <table class="pr-table">
            <thead>
              <tr>
                <th>${escapeHtml(t('printTrendColItem'))}</th>
                <th>${escapeHtml(t('trendTableColUnit'))}</th>
                ${pHeaders}
                <th class="num">${escapeHtml(t('trendTableColDelta'))}</th>
              </tr>
            </thead>
            <tbody>${matrixRows}</tbody>
          </table>
        </div>
      `;
    }

    const activeFiltersNote = [];
    if ($('filterOnlyActiveCheck').checked) activeFiltersNote.push(t('printFilterActive'));
    if ($('filterOnlyOverageCheck').checked) activeFiltersNote.push(t('printFilterOverage'));
    if ($('filterGroupSelect').value !== 'ALL') activeFiltersNote.push(t('printFilterGroup', { val: $('filterGroupSelect').value }));
    if ($('filterUnitSelect').value !== 'ALL') activeFiltersNote.push(t('printFilterUnit', { val: $('filterUnitSelect').value }));
    if ($('filterTextInput').value.trim()) activeFiltersNote.push(t('printFilterSearch', { val: $('filterTextInput').value.trim() }));

    const reportEl = $('printReport');
    reportEl.innerHTML = `
      <div class="pr-header">
        <div>
          <div class="pr-title">${escapeHtml(t('printTitle'))}</div>
          <div class="pr-subtitle">${escapeHtml(t('printClientPrefix', { name: orgTitle }))}</div>
        </div>
        <div class="pr-header-meta">
          <div><strong>${escapeHtml(t('printPeriodLabel'))}</strong> ${escapeHtml(periodRange)}</div>
          ${ov.status ? `<div><strong>${escapeHtml(t('printStatusLabel'))}</strong> ${escapeHtml(ov.status)}</div>` : ''}
          <div><strong>${escapeHtml(t('printGeneratedLabel'))}</strong> ${escapeHtml(generatedAt)}</div>
        </div>
      </div>

      <div class="pr-section">
        <div class="pr-kpi-grid">
          <div class="pr-kpi-card">
            <span class="pr-kpi-label">${escapeHtml(t('printKpiTotal'))}</span>
            <strong class="pr-kpi-value">${escapeHtml(formatNumber(state.usages.length))}</strong>
          </div>
          <div class="pr-kpi-card">
            <span class="pr-kpi-label">${escapeHtml(t('printKpiActive'))}</span>
            <strong class="pr-kpi-value">${escapeHtml(formatNumber(activeCount))}</strong>
          </div>
          <div class="pr-kpi-card ${overageCount > 0 ? 'is-alert' : ''}">
            <span class="pr-kpi-label">${escapeHtml(t('printKpiOverage'))}</span>
            <strong class="pr-kpi-value">${escapeHtml(formatNumber(overageCount))}</strong>
          </div>
        </div>
        ${nonEconomicMeta.length > 0 ? `
          <div class="pr-meta-grid">
            ${nonEconomicMeta.map((m) => `<div class="pr-meta-item"><span>${escapeHtml(m.label)}</span><strong>${escapeHtml(m.value)}</strong></div>`).join('')}
          </div>
        ` : ''}
      </div>

      <div class="pr-section">
        <div class="pr-section-title">
          ${escapeHtml(t('printDetailTitle', { shown: state.filteredUsages.length, total: state.usages.length }))}
        </div>
        ${state.filteredUsages.length > 0 ? `
          <table class="pr-table">
            <thead>
              <tr>
                <th>${escapeHtml(t('colProduct'))}</th>
                <th>${escapeHtml(t('colPartNumber'))}</th>
                <th>${escapeHtml(t('colUnit'))}</th>
                <th class="num">${escapeHtml(t('colPrepayQty'))}</th>
                <th class="num">${escapeHtml(t('colUsageQty'))}</th>
                <th class="num">${escapeHtml(t('colOverageQty'))}</th>
                ${includeRunRateCol ? `<th class="num">${escapeHtml(t('printRunRateHeader', { pct: (runRateCtx.elapsedRatio * 100).toFixed(0) }))}</th>` : ''}
              </tr>
            </thead>
            <tbody>${usageRowsHtml}</tbody>
          </table>
        ` : `<div class="pr-note">${escapeHtml(t('printNoRows'))}</div>`}
        ${activeFiltersNote.length > 0 ? `<div class="pr-note">${escapeHtml(t('printFiltersApplied', { list: activeFiltersNote.join(' · ') }))}</div>` : ''}
      </div>

      ${trendSectionHtml}

      <div class="pr-footer">
        <span>${escapeHtml(t('printFooterLeft'))}</span>
        <span>${escapeHtml(t('printFooterRight'))}</span>
      </div>
    `;

    // Attendi il caricamento dei grafici PNG prima di avviare la finestra di stampa
    const chartImgs = Array.from(reportEl.querySelectorAll('.pr-chart-img')).filter((img) => !img.complete);
    if (chartImgs.length > 0) {
      await Promise.all(chartImgs.map((img) => new Promise((resolve) => {
        img.onload = resolve;
        img.onerror = resolve;
      })));
    }
    window.print();
  }

  // =========================================================================
  // EXPORT EXCEL MULTI-FOGLIO (.xlsx) CON SHEETJS LOCALE
  // =========================================================================
  function exportXlsx() {
    if (!window.XLSX) {
      showAlert(t('xlsxMissing'), 'error');
      return;
    }
    if (!state.overview || !state.filteredUsages.length) return;

    const XLSX = window.XLSX;
    const ov = state.overview || {};
    const trustorFromList = state.trustors.find((c) => c.id === state.selectedTrustorId);
    const orgName = ov.organization?.name || ov.name || trustorFromList?.name || state.selectedTrustorId;
    const startRaw = ov.billingPeriodStartDate || ov.startDate || '';
    const endRaw = ov.billingPeriodEndDate || ov.endDate || '';
    const currency = ov.currency || '';

    const wb = XLSX.utils.book_new();

    // Calcolo riepilogo KPI & categorie
    let activeCount = 0;
    let overageCount = 0;
    let sumOverageCost = 0;
    let hasOveragePrice = false;
    const grpMap = new Map();

    state.usages.forEach((u) => {
      const usageQty = Number(u.usageQuantity) || 0;
      const ovQty = getEffectiveOverageQty(u);
      const ovCost = getEffectiveOverageCost(u);
      if (usageQty > 0) activeCount += 1;
      if (ovQty > 0) overageCount += 1;
      if (ovCost !== null) {
        hasOveragePrice = true;
        sumOverageCost += ovCost;
      }
      const grp = (u.grouping || '').trim() || t('noCategory');
      if (!grpMap.has(grp)) grpMap.set(grp, { grp, total: 0, active: 0, overage: 0, cost: 0, hasPrice: false });
      const entry = grpMap.get(grp);
      entry.total += 1;
      if (usageQty > 0) entry.active += 1;
      if (ovQty > 0) entry.overage += 1;
      if (ovCost !== null) {
        entry.hasPrice = true;
        entry.cost += ovCost;
      }
    });

    // Foglio 1: Riepilogo
    const subtotalHeader = t('xlsxSubtotalPartner', { currency: currency || '' }).replace(/\s+/g, ' ').trim();
    const summaryRows = [
      [t('xlsxSummaryTitle')],
      [t('xlsxWarningLabel'), t('xlsxWarningText')],
      [],
      [t('xlsxColField'), t('xlsxColValue')],
      [t('xlsxClient'), orgName],
      [t('xlsxClientId'), ov.organization?.id || state.selectedTrustorId],
      [t('xlsxSummaryId'), ov.id || ''],
      [t('xlsxStatus'), ov.status || ''],
      [t('xlsxStart'), startRaw],
      [t('xlsxEnd'), endRaw],
      [t('xlsxSubType'), ov.subscriptionType || ''],
      [t('xlsxCurrency'), currency],
      [t('xlsxMinMonthlyPartner'), ov.minimumMonthlyAmount !== undefined ? Number(ov.minimumMonthlyAmount) : ''],
      [t('xlsxContractStart'), ov.contractEffectiveDate || ''],
      [t('xlsxContractEnd'), ov.contractEndDate || ''],
      [],
      [t('xlsxKpiHeader'), t('xlsxColValue')],
      [t('xlsxKpiTotal'), state.usages.length],
      [t('xlsxKpiActive'), activeCount],
      [t('xlsxKpiOverage'), overageCount],
      [t('xlsxKpiOverageCostPartner'), hasOveragePrice ? Math.round(sumOverageCost * 100) / 100 : ''],
      [],
      [t('xlsxGroupSection')],
      [t('grpColCategory'), t('grpColTotal'), t('grpColActive'), t('grpColOverage'), subtotalHeader]
    ];

    Array.from(grpMap.values())
      .sort((a, b) => (b.cost - a.cost) || (b.overage - a.overage) || a.grp.localeCompare(b.grp, i18n.getLang()))
      .forEach((r) => {
        summaryRows.push([r.grp, r.total, r.active, r.overage, r.hasPrice ? Math.round(r.cost * 100) / 100 : '']);
      });

    const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
    wsSummary['!cols'] = [{ wch: 32 }, { wch: 46 }, { wch: 16 }, { wch: 14 }, { wch: 24 }];
    XLSX.utils.book_append_sheet(wb, wsSummary, t('xlsxSheetSummary'));

    // Foglio 2: Dettaglio Consumi (valori numerici nativi)
    const showRunRate = $('showRunRateCheck').checked;
    const runRateCtx = showRunRate ? computeRunRateContext() : { valid: false };
    const includeRunRate = showRunRate && runRateCtx.valid;

    const detailRows = state.filteredUsages.map((u) => {
      const prepayQty = Number(u.prepayQuantity) || 0;
      const usageQty = Number(u.usageQuantity) || 0;
      const ovQty = getEffectiveOverageQty(u);
      const ovCost = getEffectiveOverageCost(u);
      const row = {
        [t('xlsxDetProduct')]: u.name || '',
        [t('xlsxDetPart')]: u.partNumber || '',
        [t('xlsxDetCategory')]: u.grouping || '',
        [t('xlsxDetUnit')]: u.unitOfMeasureType || '',
        [t('xlsxDetPrepayQty')]: prepayQty,
        [t('xlsxDetUsageQty')]: usageQty,
        [t('xlsxDetOverageQty')]: ovQty,
        [t('xlsxDetCurrency')]: currency,
        [t('xlsxDetPrepayPricePartner')]: u.prepayPrice !== undefined && u.prepayPrice !== null ? Number(u.prepayPrice) : '',
        [t('xlsxDetOveragePricePartner')]: u.overagePrice !== undefined && u.overagePrice !== null ? Number(u.overagePrice) : '',
        [t('xlsxDetOverageCostPartner')]: ovCost !== null ? Math.round(ovCost * 10000) / 10000 : '',
        [t('xlsxDetBundle')]: u.bundleQuantity !== undefined && u.bundleQuantity !== null ? Number(u.bundleQuantity) : '',
        [t('xlsxDetNotes')]: u.usageNotes || ''
      };
      if (includeRunRate) {
        const projUsage = usageQty / runRateCtx.elapsedRatio;
        const projOv = prepayQty > 0 ? Math.max(0, projUsage - prepayQty) : 0;
        const hasPrice = u.overagePrice !== undefined && u.overagePrice !== null && Number.isFinite(Number(u.overagePrice));
        row[t('xlsxDetRunRateQty')] = Math.round(projUsage * 100) / 100;
        row[t('xlsxDetRunRateOvQty')] = Math.round(projOv * 100) / 100;
        row[t('xlsxDetRunRateOvPartner')] = hasPrice ? Math.round(projOv * Number(u.overagePrice) * 100) / 100 : '';
      }
      return row;
    });

    const wsDetail = XLSX.utils.json_to_sheet(detailRows);
    wsDetail['!cols'] = [
      { wch: 36 }, { wch: 20 }, { wch: 20 }, { wch: 14 },
      { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 8 },
      { wch: 20 }, { wch: 20 }, { wch: 22 }, { wch: 12 }, { wch: 30 },
      ...(includeRunRate ? [{ wch: 18 }, { wch: 18 }, { wch: 20 }] : [])
    ];
    XLSX.utils.book_append_sheet(wb, wsDetail, t('xlsxSheetDetail'));

    // Foglio 3: Trend Storico (se presente)
    if (state.trendPeriodsLoaded.length > 0 && state.selectedItemKeys.size > 0) {
      const { periods, series } = buildTrendSeries();
      const trendHeaders = [t('xlsxDetProduct'), t('xlsxDetPart'), t('xlsxDetUnit')];
      periods.forEach((p) => {
        trendHeaders.push(`${p.label} - ${t('colUsageQty')}`);
        trendHeaders.push(`${p.label} - ${t('colPrepayQty')}`);
        trendHeaders.push(`${p.label} - ${t('colOverageQty')}`);
      });
      trendHeaders.push(t('xlsxTrendDelta'), t('xlsxTrendDeltaPct'));

      const trendAoa = [trendHeaders];
      series.forEach((s) => {
        const vals = [s.meta.name, s.meta.partNumber || '', s.meta.unitOfMeasureType || ''];
        s.points.forEach((pt) => {
          vals.push(pt.found ? pt.usageQty : '');
          vals.push(pt.found ? pt.prepayQty : '');
          vals.push(pt.found ? pt.overageQty : '');
        });
        const foundPts = s.points.filter((pt) => pt.found);
        if (foundPts.length >= 2) {
          const first = foundPts[0].usageQty;
          const last = foundPts[foundPts.length - 1].usageQty;
          const diff = last - first;
          vals.push(Math.round(diff * 10000) / 10000);
          vals.push(first !== 0 ? Math.round((diff / first) * 1000) / 10 : '');
        } else {
          vals.push('', '');
        }
        trendAoa.push(vals);
      });

      const wsTrend = XLSX.utils.aoa_to_sheet(trendAoa);
      wsTrend['!cols'] = trendHeaders.map((h, i) => ({ wch: i === 0 ? 34 : Math.max(14, Math.min(26, h.length + 2)) }));
      XLSX.utils.book_append_sheet(wb, wsTrend, t('xlsxSheetTrend'));
    }

    const periodTag = state.billingPeriodIndex === '' ? 'default' : `p${state.billingPeriodIndex}`;
    XLSX.writeFile(wb, `clients_billing_${safeFileSlug(orgName)}_${periodTag}.xlsx`);
  }

  // =========================================================================
  // MODAL DETTAGLIO JSON & EXPORT CSV/JSON
  // =========================================================================
  function openJsonModal(title, payload) {
    state.modalJsonPayload = payload;
    $('copyModalJsonBtn').classList.remove('hidden');
    $('detailModalTitle').textContent = title;
    $('detailModalBody').innerHTML = `<pre class="json-pre">${escapeHtml(JSON.stringify(payload, null, 2))}</pre>`;
    $('detailModal').classList.remove('hidden');
  }

  function exportCsv() {
    if (!state.filteredUsages.length) return;
    const ov = state.overview || {};
    const headers = [
      'TrustorOrgId',
      'OrganizationName',
      'BillingPeriodStartDate',
      'BillingPeriodEndDate',
      'Status',
      'Currency',
      'Name',
      'PartNumber',
      'Grouping',
      'UnitOfMeasureType',
      'PrepayQuantity',
      'UsageQuantity',
      'OverageQuantity',
      'PrepayPricePartner',
      'OveragePricePartner',
      'OverageCostPartner',
      'BundleQuantity',
      'UsageNotes'
    ];
    const csvEscape = (v) => {
      const s = v === null || v === undefined ? '' : String(v);
      return `"${s.replace(/"/g, '""')}"`;
    };
    const startRaw = ov.billingPeriodStartDate || ov.startDate || '';
    const endRaw = ov.billingPeriodEndDate || ov.endDate || '';
    const orgName = ov.organization?.name || ov.name || '';

    const rows = state.filteredUsages.map((u) => [
      state.selectedTrustorId,
      orgName,
      startRaw,
      endRaw,
      ov.status || '',
      ov.currency || '',
      u.name || '',
      u.partNumber || '',
      u.grouping || '',
      u.unitOfMeasureType || '',
      u.prepayQuantity ?? '',
      u.usageQuantity ?? '',
      u.overageQuantity ?? getEffectiveOverageQty(u),
      u.prepayPrice ?? '',
      u.overagePrice ?? '',
      getEffectiveOverageCost(u) ?? '',
      u.bundleQuantity ?? '',
      u.usageNotes || ''
    ].map(csvEscape).join(','));

    const csvContent = '\uFEFF' + [headers.join(','), ...rows].join('\r\n');
    const periodTag = state.billingPeriodIndex === '' ? 'default' : `p${state.billingPeriodIndex}`;
    downloadBlob(csvContent, 'text/csv;charset=utf-8;', `trustee_billing_${state.selectedTrustorId}_${periodTag}.csv`);
  }

  function exportJson() {
    if (!state.overview) return;
    const payload = {
      exportedAt: new Date().toISOString(),
      trustorOrgId: state.selectedTrustorId,
      billingPeriodIndex: state.billingPeriodIndex === '' ? null : Number(state.billingPeriodIndex),
      endpoint: state.endpointUsed,
      overview: state.overview
    };
    const periodTag = state.billingPeriodIndex === '' ? 'default' : `p${state.billingPeriodIndex}`;
    downloadBlob(JSON.stringify(payload, null, 2), 'application/json', `trustee_billing_${state.selectedTrustorId}_${periodTag}.json`);
  }

  function downloadBlob(content, mime, filename) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  // =========================================================================
  // TAB 2: CONFRONTO MULTI-CLIENTE (PORTFOLIO LICENZE CX)
  // =========================================================================
  const CX_INCLUDE_RE = /\b(?:genesys\s+cloud(?:\s+cx)?|purecloud)\s*[1234]\b/i;
  const CX_EXCLUDE_RE = /\b(?:add-?on|wem|outbound|workforce|quality|speech|bot|recording|storage|minutes?|tokens?|ai\s+experience|copilot)\b/i;
  const NON_SEAT_UNIT_RE = /\b(?:minute|second|hour|byte|kb|mb|gb|tb|kilobyte|megabyte|gigabyte|terabyte|token|message|interaction|call|session)\b/i;
  const VOICE_UNIT_RE = /\b(?:minute|second|hour)\b/i;
  const VOICE_NAME_RE = /\b(?:voice|minutes?|sip|trunk|did|toll[- ]?free|telco|byoc|pstn)\b/i;
  const AI_BOT_RE = /\b(?:ai|bot|copilot|virtual\s+agent|predictive|agent\s+assist|nlu|dialog|knowledge|summar(?:y|ization)|tokens?|llm|gen\s*ai)\b/i;
  const WEM_QUALITY_RE = /\b(?:wem|wfm|workforce|quality|qm|speech|text\s+analytics|gamification|coaching|scheduling|forecasting)\b/i;
  const STORAGE_UNIT_RE = /\b(?:byte|kb|mb|gb|tb|kilobyte|megabyte|gigabyte|terabyte)\b/i;
  const STORAGE_NAME_RE = /\b(?:storage|recording|archive|archiving|retention|media\s+tier)\b/i;

  const PORTFOLIO_FAMILIES = {
    cx_licenses: {
      match(item) {
        const name = String(item?.name || '').trim();
        const unit = String(item?.unitOfMeasureType || '').trim();
        if (!name || !CX_INCLUDE_RE.test(name)) return false;
        if (CX_EXCLUDE_RE.test(name)) return false;
        if (unit && NON_SEAT_UNIT_RE.test(unit)) return false;
        return true;
      }
    },
    voice_minutes: {
      match(item) {
        const name = String(item?.name || '').trim();
        const grp = String(item?.grouping || '').trim();
        const unit = String(item?.unitOfMeasureType || '').trim();
        if (CX_INCLUDE_RE.test(name) && !CX_EXCLUDE_RE.test(name) && !VOICE_UNIT_RE.test(unit)) return false;
        return VOICE_UNIT_RE.test(unit) || VOICE_NAME_RE.test(`${name} ${grp}`);
      }
    },
    ai_bot: {
      match(item) {
        const hay = `${item?.name || ''} ${item?.grouping || ''} ${item?.partNumber || ''}`;
        return AI_BOT_RE.test(hay);
      }
    },
    wem_quality: {
      match(item) {
        const hay = `${item?.name || ''} ${item?.grouping || ''}`;
        return WEM_QUALITY_RE.test(hay);
      }
    },
    storage_recording: {
      match(item) {
        const name = String(item?.name || '').trim();
        const grp = String(item?.grouping || '').trim();
        const unit = String(item?.unitOfMeasureType || '').trim();
        return STORAGE_UNIT_RE.test(unit) || STORAGE_NAME_RE.test(`${name} ${grp}`);
      }
    },
    custom: {
      match(item, customQuery) {
        const q = String(customQuery || '').trim().toLowerCase();
        if (!q) return false;
        const hay = `${item?.name || ''} ${item?.partNumber || ''}`.toLowerCase();
        return hay.includes(q);
      }
    }
  };

  function extractFamilyItemTag(familyKey, seriesList) {
    if (familyKey === 'cx_licenses') return extractCxLicenseTag(seriesList);
    if (!seriesList || seriesList.length === 0) return t('multiNoMatchBadge');
    const names = seriesList.map((s) => s.meta.name);
    const preview = names.slice(0, 2).join(' + ');
    return names.length > 2 ? `${preview} (+${names.length - 2})` : preview;
  }

  function extractCxLicenseTag(seriesList) {
    if (!seriesList || seriesList.length === 0) return t('multiNoMatchBadge');
    const tags = [];
    const seen = new Set();
    seriesList.forEach((s) => {
      const name = String(s.meta.name || '');
      const unit = String(s.meta.unitOfMeasureType || '').trim();
      const tierMatch = name.match(/\b(?:cx\s*|genesys\s+cloud\s+|purecloud\s*)([1234])\b/i);
      const tier = tierMatch ? `CX ${tierMatch[1]}` : name;
      let mode = '';
      if (/concurrent/i.test(name) || /concurrent/i.test(unit)) mode = 'Concurrent';
      else if (/named/i.test(name) || /named/i.test(unit)) mode = 'Named';
      else if (unit) mode = unit;
      const label = mode && tier !== mode ? `${tier} · ${mode}` : tier;
      if (!seen.has(label)) {
        seen.add(label);
        tags.push(label);
      }
    });
    return tags.join(' + ');
  }

  function switchWorkspaceTab(tabName) {
    const isMulti = tabName === 'multi';
    state.activeTab = isMulti ? 'multi' : 'single';
    $('tabSingleClientBtn')?.classList.toggle('active', !isMulti);
    $('tabSingleClientBtn')?.setAttribute('aria-selected', String(!isMulti));
    $('tabMultiClientBtn')?.classList.toggle('active', isMulti);
    $('tabMultiClientBtn')?.setAttribute('aria-selected', String(isMulti));
    $('singleClientPanel')?.classList.toggle('hidden', isMulti);
    $('multiClientPanel')?.classList.toggle('hidden', !isMulti);

    if (isMulti) {
      state.multiChartEntries.forEach((e) => e.instance?.resize());
    } else {
      state.chartEntries.forEach((e) => e.instance?.resize());
    }
  }

  function updateMultiSelectedClientsCount() {
    const el = $('multiSelectedClientsCount');
    const count = state.multiSelectedClientIds.size;
    if (el) {
      el.textContent = count === 1
        ? t('multiClientsSelectedOne')
        : t('multiClientsSelectedMany', { count });
    }
    if ($('multiSaveGroupBtn')) {
      $('multiSaveGroupBtn').disabled = count === 0;
    }
  }

  function saveCurrentClientGroup() {
    if (state.multiSelectedClientIds.size === 0) return;
    const ids = Array.from(state.multiSelectedClientIds);
    const clientLookup = new Map(state.trustors.map((c) => [c.id, c.name]));
    const defaultName = ids.slice(0, 2).map((id) => clientLookup.get(id) || id).join(' + ');
    const name = window.prompt(t('multiPromptGroupName'), defaultName);
    if (!name || !name.trim()) return;

    const groups = loadTenantJson(CLIENT_GROUPS_KEY, []);
    const next = Array.isArray(groups) ? groups : [];
    next.unshift({
      id: `${Date.now()}`,
      name: name.trim(),
      clientIds: ids
    });
    saveTenantJson(CLIENT_GROUPS_KEY, next.slice(0, 12));
    renderSavedClientGroups();
    showAlert(t('multiAlertGroupSaved', { name: name.trim(), count: ids.length }), 'success');
  }

  function applySavedClientGroup(group) {
    if (!group || !Array.isArray(group.clientIds) || group.clientIds.length === 0) return;
    const available = new Set(state.trustors.map((c) => c.id));
    state.multiSelectedClientIds.clear();
    group.clientIds.forEach((id) => {
      if (available.size === 0 || available.has(id)) {
        state.multiSelectedClientIds.add(id);
      }
    });
    renderMultiClientChecklist();
  }

  function renderSavedClientGroups() {
    const wrap = $('multiSavedGroupsWrap');
    const listEl = $('multiSavedGroupsList');
    if (!wrap || !listEl) return;

    const groups = loadTenantJson(CLIENT_GROUPS_KEY, []);
    if (!Array.isArray(groups) || groups.length === 0) {
      wrap.classList.add('hidden');
      listEl.innerHTML = '';
      return;
    }

    wrap.classList.remove('hidden');
    listEl.innerHTML = '';
    groups.forEach((group) => {
      const chip = document.createElement('span');
      chip.className = 'recent-chip';
      chip.title = t('multiGroupClientsTitle', { count: group.clientIds?.length || 0 });
      chip.innerHTML = `
        <span>${escapeHtml(group.name)} (${group.clientIds?.length || 0})</span>
        <button type="button" class="recent-chip-del" title="${escapeHtml(t('multiDeleteGroupTitle'))}" aria-label="${escapeHtml(t('multiDeleteGroupTitle'))}">&times;</button>
      `;
      chip.addEventListener('click', (e) => {
        if (e.target.classList.contains('recent-chip-del')) return;
        applySavedClientGroup(group);
      });
      chip.querySelector('.recent-chip-del').addEventListener('click', (e) => {
        e.stopPropagation();
        const next = loadTenantJson(CLIENT_GROUPS_KEY, []).filter((g) => g.id !== group.id);
        saveTenantJson(CLIENT_GROUPS_KEY, next);
        renderSavedClientGroups();
      });
      listEl.appendChild(chip);
    });
  }

  function renderMultiClientChecklist() {
    const container = $('multiClientChecklist');
    if (!container) return;
    const filterTerm = ($('multiClientFilterInput')?.value || '').trim().toLowerCase();

    if (!state.trustors || state.trustors.length === 0) {
      container.innerHTML = `<span class="helper-text">${escapeHtml(t('multiNoClientsLoaded'))}</span>`;
      updateMultiSelectedClientsCount();
      return;
    }

    const visible = filterTerm
      ? state.trustors.filter((c) => c.name.toLowerCase().includes(filterTerm) || c.id.toLowerCase().includes(filterTerm))
      : state.trustors;

    container.innerHTML = '';
    visible.forEach((c) => {
      const label = document.createElement('label');
      label.className = 'multi-client-pill';
      label.title = c.name;
      const checked = state.multiSelectedClientIds.has(c.id);
      label.innerHTML = `
        <input type="checkbox" value="${escapeHtml(c.id)}" ${checked ? 'checked' : ''} />
        <span>${escapeHtml(c.name)}</span>
      `;
      label.querySelector('input').addEventListener('change', (e) => {
        if (e.target.checked) state.multiSelectedClientIds.add(c.id);
        else state.multiSelectedClientIds.delete(c.id);
        updateMultiSelectedClientsCount();
      });
      container.appendChild(label);
    });
    updateMultiSelectedClientsCount();
  }

  function renderMultiPeriodCheckboxes(preserveChecked = false) {
    const wrap = $('multiPeriodsCheckboxes');
    if (!wrap) return;
    const checkedValues = new Set();
    if (preserveChecked) {
      wrap.querySelectorAll('.multi-period-cb:checked').forEach((cb) => {
        checkedValues.add(Number(cb.value));
      });
    }
    wrap.innerHTML = '';
    for (let i = 0; i <= 12; i += 1) {
      const label = document.createElement('label');
      label.className = 'period-check-pill';
      label.innerHTML = `
        <input type="checkbox" class="multi-period-cb" value="${i}" ${checkedValues.has(i) ? 'checked' : ''} />
        <span>${escapeHtml(i === 0 ? t('periodCurrentShort') : `-${i}`)}</span>
      `;
      wrap.appendChild(label);
    }
  }

  function setMultiPeriodPreset(count) {
    document.querySelectorAll('.multi-period-cb').forEach((cb) => {
      cb.checked = Number(cb.value) < count;
    });
  }

  function getSelectedMultiPeriodIndices() {
    const indices = [];
    document.querySelectorAll('.multi-period-cb:checked').forEach((cb) => {
      const n = Number(cb.value);
      if (Number.isInteger(n) && n >= 0) indices.push(n);
    });
    return indices.sort((a, b) => a - b);
  }

  async function fetchOverviewWithRetry(clientId, idx) {
    const cacheKey = getPeriodCacheKey(clientId, idx);
    if (state.periodCache.has(cacheKey)) {
      return state.periodCache.get(cacheKey);
    }
    let attempt = 0;
    while (attempt < 3) {
      try {
        const result = await billingAdapter.getBillingOverview(clientId, idx);
        return cachePeriodOverview(clientId, idx, result.overview || {});
      } catch (err) {
        if (err.status === 429 && attempt < 2) {
          attempt += 1;
          await new Promise((r) => setTimeout(r, 800 * attempt));
          continue;
        }
        throw err;
      }
    }
    return null;
  }

  function disposeAllMultiCharts() {
    state.multiChartEntries.forEach((entry) => {
      try { entry.instance?.dispose(); } catch {}
    });
    state.multiChartEntries.clear();
    const grid = $('multiChartsGrid');
    if (grid) grid.innerHTML = '';
  }

  function buildClientPortfolioResult(client, periodsChrono, periodMap, familyKey, customQuery) {
    const matcher = PORTFOLIO_FAMILIES[familyKey] || PORTFOLIO_FAMILIES.cx_licenses;
    const itemMap = new Map(); // key -> { meta, byPeriod: Map<idx, item> }

    periodsChrono.forEach((p) => {
      const entry = periodMap.get(p.index);
      const usages = Array.isArray(entry?.overview?.usages) ? entry.overview.usages : [];
      usages.forEach((u) => {
        if (!matcher.match(u, customQuery)) return;
        const key = getUsageItemKey(u);
        if (!key) return;
        if (!itemMap.has(key)) {
          itemMap.set(key, {
            meta: {
              key,
              name: u.name || u.partNumber || key,
              partNumber: u.partNumber || '',
              unitOfMeasureType: u.unitOfMeasureType || ''
            },
            byPeriod: new Map()
          });
        }
        itemMap.get(key).byPeriod.set(p.index, u);
      });
    });

    // Filtra fuori serie che sono sempre 0 su usage e prepay
    let colorIdx = 0;
    const series = [];
    itemMap.forEach((rec) => {
      const points = periodsChrono.map((p) => {
        const match = rec.byPeriod.get(p.index);
        if (!match) {
          return { period: p, found: false, usageQty: null, prepayQty: null, overageQty: null, overageCost: null, currency: null };
        }
        return {
          period: p,
          found: true,
          usageQty: Number(match.usageQuantity) || 0,
          prepayQty: Number(match.prepayQuantity) || 0,
          overageQty: getEffectiveOverageQty(match),
          overageCost: getEffectiveOverageCost(match),
          currency: periodMap.get(p.index)?.overview?.currency
        };
      });
      const anyNonZero = points.some((pt) => pt.found && (pt.usageQty > 0 || pt.prepayQty > 0 || pt.overageQty > 0));
      if (!anyNonZero && itemMap.size > 1) return;
      series.push({
        meta: rec.meta,
        color: TREND_COLORS[colorIdx % TREND_COLORS.length],
        points
      });
      colorIdx += 1;
    });

    const latestIdx = periodsChrono.length - 1;
    let latestUsage = 0;
    let latestPrepay = 0;
    let latestOverage = 0;
    let firstUsage = 0;
    let hasLatest = false;
    let hasFirst = false;

    series.forEach((s) => {
      const lastPt = s.points[latestIdx];
      if (lastPt?.found) {
        hasLatest = true;
        latestUsage += lastPt.usageQty;
        latestPrepay += lastPt.prepayQty;
        latestOverage += lastPt.overageQty;
      }
      const firstPt = s.points.find((pt) => pt.found);
      if (firstPt) {
        hasFirst = true;
        firstUsage += firstPt.usageQty;
      }
    });

    const deltaDiff = hasLatest && hasFirst ? latestUsage - firstUsage : null;
    const deltaPct = (deltaDiff !== null && firstUsage > 0) ? (deltaDiff / firstUsage) * 100 : null;
    const maxRatio = latestPrepay > 0 ? (latestUsage / latestPrepay) : (latestOverage > 0 ? 2 : 0);

    return {
      clientId: client.id,
      clientName: client.name,
      licenseTag: extractFamilyItemTag(familyKey, series),
      series,
      latestUsage: hasLatest ? latestUsage : null,
      latestPrepay: hasLatest ? latestPrepay : null,
      latestOverage: hasLatest ? latestOverage : 0,
      hasOverage: latestOverage > 0,
      deltaDiff,
      deltaPct,
      maxRatio
    };
  }

  async function loadMultiClientTrend() {
    clearAlerts();
    const clientIds = Array.from(state.multiSelectedClientIds);
    if (clientIds.length === 0) {
      showAlert(t('multiNeedClient'), 'warning');
      return;
    }
    const indices = getSelectedMultiPeriodIndices();
    if (indices.length === 0) {
      showAlert(t('multiNeedPeriod'), 'warning');
      return;
    }
    const familyKey = $('multiFamilySelect').value;
    const customQuery = $('multiCustomQueryInput').value.trim();
    if (familyKey === 'custom' && !customQuery) {
      showAlert(t('multiNeedCustomQuery'), 'warning');
      $('multiCustomQueryInput').focus();
      return;
    }

    state.multiLoading = true;
    state.multiCancelRequested = false;
    $('loadMultiTrendBtn').disabled = true;
    $('cancelMultiTrendBtn').classList.remove('hidden');
    $('multiProgressWrap').classList.remove('hidden');
    $('multiProgressFill').style.width = '0%';

    const tasks = [];
    clientIds.forEach((cid) => {
      indices.forEach((idx) => {
        tasks.push({ cid, idx });
      });
    });

    const totalTasks = tasks.length;
    let completedTasks = 0;
    let errorCount = 0;
    const clientPeriodMaps = new Map();
    clientIds.forEach((cid) => clientPeriodMaps.set(cid, new Map()));

    let cursor = 0;
    const concurrency = 4;

    const updateProgress = () => {
      const pct = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 100;
      $('multiProgressFill').style.width = `${pct}%`;
      $('multiStatusText').textContent = t('multiProgressText', { done: completedTasks, total: totalTasks });
    };
    updateProgress();

    async function worker() {
      while (cursor < tasks.length && !state.multiCancelRequested) {
        const myIndex = cursor;
        cursor += 1;
        const { cid, idx } = tasks[myIndex];
        try {
          const entry = await fetchOverviewWithRetry(cid, idx);
          if (entry) clientPeriodMaps.get(cid).set(idx, entry);
        } catch (err) {
          if (err.status !== 404) errorCount += 1;
        } finally {
          completedTasks += 1;
          updateProgress();
        }
      }
    }

    await Promise.all(Array.from({ length: Math.min(concurrency, tasks.length) }, () => worker()));

    state.multiLoading = false;
    $('loadMultiTrendBtn').disabled = false;
    $('cancelMultiTrendBtn').classList.add('hidden');

    if (state.multiCancelRequested) {
      $('multiStatusText').textContent = t('multiCancelledStatus', { done: completedTasks, total: totalTasks });
      return;
    }

    // Costruisci l'asse cronologico globale dei periodi trovati
    const periodMetaByIdx = new Map();
    clientPeriodMaps.forEach((pMap) => {
      pMap.forEach((entry, idx) => {
        if (!periodMetaByIdx.has(idx) && (entry.startRaw || entry.endRaw)) {
          periodMetaByIdx.set(idx, entry);
        }
      });
    });

    const periodsChrono = indices.map((idx) => {
      const sample = periodMetaByIdx.get(idx);
      return {
        index: idx,
        startRaw: sample?.startRaw || '',
        endRaw: sample?.endRaw || '',
        label: sample ? sample.label : buildShortPeriodLabel(idx, '', '')
      };
    }).sort((a, b) => {
      const ta = a.startRaw ? Date.parse(a.startRaw) : NaN;
      const tb = b.startRaw ? Date.parse(b.startRaw) : NaN;
      if (Number.isFinite(ta) && Number.isFinite(tb) && ta !== tb) return ta - tb;
      return b.index - a.index;
    });

    const clientLookup = new Map(state.trustors.map((c) => [c.id, c]));
    state.multiPeriodsLoaded = periodsChrono;
    state.multiClientResults = clientIds.map((cid) => {
      const client = clientLookup.get(cid) || { id: cid, name: cid };
      return buildClientPortfolioResult(client, periodsChrono, clientPeriodMaps.get(cid), familyKey, customQuery);
    });

    const errSuffix = errorCount > 0 ? ` · ${t('trendErrors', { list: errorCount })}` : '';
    $('multiStatusText').textContent = t('multiDoneStatus', {
      clients: state.multiClientResults.length,
      reqs: totalTasks,
      errors: errSuffix
    });

    $('multiResultsCard').classList.remove('hidden');
    $('exportMultiXlsxBtn').disabled = state.multiClientResults.length === 0;
    $('printMultiPdfBtn').disabled = state.multiClientResults.length === 0;
    renderMultiResultsGrid();
  }

  function buildMiniChartOption(periods, series, showPrepay, showOverageArea, dark) {
    const textMuted = dark ? '#94a3b8' : '#6b7280';
    const gridColor = dark ? '#1e293b' : '#f1f5f9';
    const echartsSeries = [];
    const overagePolygons = [];

    series.forEach((s) => {
      echartsSeries.push({
        name: s.meta.name,
        type: 'line',
        data: s.points.map((pt) => (pt.found ? pt.usageQty : null)),
        color: s.color,
        symbol: 'circle',
        symbolSize: 5,
        lineStyle: { width: 2, color: s.color },
        itemStyle: {
          color: (params) => (s.points[params.dataIndex]?.overageQty > 0 ? '#dc2626' : s.color)
        },
        z: 3
      });

      if (showPrepay) {
        echartsSeries.push({
          name: `${s.meta.name} · Prepay`,
          type: 'line',
          data: s.points.map((pt) => (pt.found ? pt.prepayQty : null)),
          color: s.color,
          symbol: 'none',
          lineStyle: { width: 1.5, type: 'dashed', color: s.color, opacity: 0.75 },
          z: 2
        });
      }

      if (showOverageArea && showPrepay) {
        computeOverageDataSegments(s.points).forEach((poly) => overagePolygons.push(poly));
      }
    });

    if (showOverageArea && showPrepay && overagePolygons.length > 0) {
      echartsSeries.push({
        name: '__overage_area__',
        type: 'custom',
        silent: true,
        clip: true,
        z: 1,
        data: [0],
        renderItem: (params, api) => ({
          type: 'group',
          children: overagePolygons.map((poly) => ({
            type: 'polygon',
            shape: { points: poly.map((coord) => api.coord(coord)) },
            style: { fill: 'rgba(239, 68, 68, 0.18)' }
          }))
        })
      });
    }

    return {
      backgroundColor: 'transparent',
      animationDuration: 200,
      grid: { top: 10, left: 6, right: 8, bottom: 4, containLabel: true },
      tooltip: {
        trigger: 'axis',
        confine: true,
        backgroundColor: 'rgba(15, 23, 42, 0.94)',
        borderColor: '#334155',
        textStyle: { color: '#f8fafc', fontSize: 11 },
        formatter: (params) => {
          const list = Array.isArray(params) ? params : [params];
          if (!list.length) return '';
          const pIdx = list[0].dataIndex;
          const period = periods[pIdx];
          if (!period) return '';
          const lines = series.map((s) => {
            const pt = s.points[pIdx];
            if (!pt || !pt.found) return `${escapeHtml(s.meta.name)}: —`;
            const ov = pt.overageQty > 0 ? ` · <span style="color:#fca5a5;">OV ${escapeHtml(formatNumber(pt.overageQty))}</span>` : '';
            return `<span style="color:${s.color};">●</span> ${escapeHtml(s.meta.name)}: <strong>${escapeHtml(formatNumber(pt.usageQty))}</strong> / ${escapeHtml(formatNumber(pt.prepayQty))}${ov}`;
          });
          return `<div style="font-weight:700;color:#93c5fd;">${escapeHtml(period.label)}</div>${lines.join('<br/>')}`;
        }
      },
      xAxis: {
        type: 'category',
        data: periods.map((p) => p.label.replace(/\s*\(idx \d+\)/, '')),
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { color: textMuted, fontSize: 10 }
      },
      yAxis: {
        type: 'value',
        splitNumber: 3,
        splitLine: { lineStyle: { color: gridColor } },
        axisLabel: { color: textMuted, fontSize: 10 }
      },
      series: echartsSeries
    };
  }

  function getFilteredSortedMultiResults() {
    const search = ($('multiCardSearchInput')?.value || '').trim().toLowerCase();
    const onlyOverage = $('multiOnlyOverageCheck')?.checked;
    const sortBy = $('multiSortSelect')?.value || 'criticality';

    const list = state.multiClientResults.filter((r) => {
      if (onlyOverage && !r.hasOverage) return false;
      if (search) {
        const hay = `${r.clientName} ${r.licenseTag}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (sortBy === 'criticality') {
        if (b.hasOverage !== a.hasOverage) return Number(b.hasOverage) - Number(a.hasOverage);
        if (b.latestOverage !== a.latestOverage) return b.latestOverage - a.latestOverage;
        if (b.maxRatio !== a.maxRatio) return b.maxRatio - a.maxRatio;
        return a.clientName.localeCompare(b.clientName, i18n.getLang());
      }
      if (sortBy === 'delta_desc') {
        return (b.deltaPct ?? -999999) - (a.deltaPct ?? -999999);
      }
      if (sortBy === 'usage_desc') {
        return (b.latestUsage ?? -1) - (a.latestUsage ?? -1);
      }
      return a.clientName.localeCompare(b.clientName, i18n.getLang());
    });

    return list;
  }

  function renderMultiResultsGrid() {
    const grid = $('multiChartsGrid');
    const emptyEl = $('multiEmptyResults');
    if (!grid) return;

    disposeAllMultiCharts();

    const showPrepay = $('multiShowPrepayCheck')?.checked ?? true;
    const showOverageArea = $('multiShowOverageAreaCheck')?.checked ?? true;
    const dark = isDarkTheme();
    const list = getFilteredSortedMultiResults();

    const overageClientsCount = list.filter((r) => r.hasOverage).length;
    $('multiResultsSummary').textContent = t('multiResultsSummary', {
      shown: list.length,
      overage: overageClientsCount
    });
    if ($('printMultiPdfBtn')) {
      $('printMultiPdfBtn').disabled = list.length === 0;
    }

    if (list.length === 0) {
      grid.classList.add('hidden');
      emptyEl.classList.remove('hidden');
      return;
    }

    grid.classList.remove('hidden');
    emptyEl.classList.add('hidden');

    list.forEach((res) => {
      const card = document.createElement('div');
      card.className = `multi-chart-card${res.hasOverage ? ' is-overage' : ''}`;
      card.title = t('multiCardExpandHint');

      const usageStr = res.latestUsage !== null ? formatNumber(res.latestUsage) : '—';
      const prepayStr = res.latestPrepay !== null ? formatNumber(res.latestPrepay) : '—';
      let deltaBadge = '';
      if (res.deltaPct !== null) {
        const sign = res.deltaPct > 0 ? '+' : '';
        const cls = res.deltaPct > 0 ? 'trend-delta-up' : (res.deltaPct < 0 ? 'trend-delta-down' : 'trend-delta-flat');
        deltaBadge = `<span class="${cls}">${escapeHtml(`${sign}${res.deltaPct.toFixed(1)}%`)}</span>`;
      }

      card.innerHTML = `
        <div class="multi-card-head">
          <div class="multi-card-title">${escapeHtml(res.clientName)}</div>
          ${res.hasOverage ? `<span class="overage-badge">${escapeHtml(t('overageBadgeShort'))} ${escapeHtml(formatNumber(res.latestOverage))}</span>` : ''}
        </div>
        <div class="multi-card-meta">
          <span class="unit-chip">${escapeHtml(res.licenseTag)}</span>
          <span class="multi-card-stats">
            <strong>${escapeHtml(usageStr)}</strong> / ${escapeHtml(prepayStr)}
            ${deltaBadge}
          </span>
        </div>
        <div class="multi-echarts-box"></div>
      `;

      const box = card.querySelector('.multi-echarts-box');
      grid.appendChild(card);

      if (window.echarts && res.series.length > 0) {
        const inst = window.echarts.init(box, dark ? 'dark' : null, { renderer: 'canvas' });
        inst.setOption(buildMiniChartOption(state.multiPeriodsLoaded, res.series, showPrepay, showOverageArea, dark), true);
        state.multiChartEntries.set(res.clientId, { instance: inst, theme: dark ? 'dark' : null });
      } else {
        box.innerHTML = `<div class="empty-state" style="padding:20px;font-size:12px;">${escapeHtml(t('multiNoMatchBadge'))}</div>`;
      }

      card.addEventListener('click', () => openMultiChartModal(res.clientId));
    });
  }

  function openMultiChartModal(clientId) {
    const res = state.multiClientResults.find((r) => r.clientId === clientId);
    if (!res) return;
    state.multiModalClientId = clientId;

    $('multiChartModalTitle').textContent = res.clientName;
    $('multiChartModalSubtitle').textContent = res.licenseTag;
    $('multiChartModal').classList.remove('hidden');

    if (state.multiModalChartInstance) {
      state.multiModalChartInstance.dispose();
      state.multiModalChartInstance = null;
    }

    const box = $('multiModalChartBox');
    if (window.echarts && res.series.length > 0) {
      const dark = isDarkTheme();
      state.multiModalChartInstance = window.echarts.init(box, dark ? 'dark' : null, { renderer: 'canvas' });
      const opt = buildTrendEChartsOption(state.multiPeriodsLoaded, res.series, {
        chartType: 'line',
        metric: 'usage_prepay',
        scale: 'absolute',
        showPrepay: $('multiShowPrepayCheck')?.checked ?? true,
        showOverageArea: $('multiShowOverageAreaCheck')?.checked ?? true,
        forPrint: true
      });
      state.multiModalChartInstance.setOption(opt, true);
      state.multiModalChartInstance.resize();
    } else {
      box.innerHTML = `<div class="empty-state">${escapeHtml(t('multiNoMatchBadge'))}</div>`;
    }

    const tableWrap = $('multiModalTableWrap');
    if (res.series.length === 0) {
      tableWrap.innerHTML = '';
      return;
    }
    const pHeaders = state.multiPeriodsLoaded.map((p) => `<th class="num-col">${escapeHtml(p.label)}</th>`).join('');
    const rowsHtml = res.series.map((s) => {
      const cells = s.points.map((pt) => {
        if (!pt.found) return '<td class="num-col">—</td>';
        const ov = pt.overageQty > 0 ? ` <span class="overage-badge">${escapeHtml(t('overageBadgeShort'))}</span>` : '';
        return `<td class="num-col"><strong>${escapeHtml(formatNumber(pt.usageQty))}</strong>${ov}<div class="trend-cell-prepay">${escapeHtml(t('tooltipPrepay'))}: ${escapeHtml(formatNumber(pt.prepayQty))}</div></td>`;
      }).join('');
      return `
        <tr>
          <td><strong>${escapeHtml(s.meta.name)}</strong>${s.meta.partNumber ? `<div class="item-note mono">${escapeHtml(s.meta.partNumber)}</div>` : ''}</td>
          <td>${s.meta.unitOfMeasureType ? `<span class="unit-chip">${escapeHtml(s.meta.unitOfMeasureType)}</span>` : '—'}</td>
          ${cells}
        </tr>
      `;
    }).join('');

    tableWrap.innerHTML = `
      <table class="usage-table">
        <thead>
          <tr>
            <th>${escapeHtml(t('trendTableColItem'))}</th>
            <th>${escapeHtml(t('trendTableColUnit'))}</th>
            ${pHeaders}
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    `;
  }

  function closeMultiChartModal() {
    $('multiChartModal')?.classList.add('hidden');
    state.multiModalClientId = '';
    if (state.multiModalChartInstance) {
      state.multiModalChartInstance.dispose();
      state.multiModalChartInstance = null;
    }
  }

  function exportMultiModalPng() {
    if (!state.multiModalChartInstance || !state.multiModalClientId) return;
    const bgHex = isDarkTheme() ? '#0f172a' : '#ffffff';
    const dataUrl = state.multiModalChartInstance.getDataURL({
      type: 'png',
      pixelRatio: 2,
      backgroundColor: bgHex
    });
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `clients_portfolio_${safeFileSlug(state.multiModalClientId)}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  function exportMultiXlsx() {
    if (!window.XLSX || state.multiClientResults.length === 0) return;
    const XLSX = window.XLSX;
    const wb = XLSX.utils.book_new();
    const headers = [t('xlsxClient'), t('multiXlsxItemCol'), t('xlsxDetUnit')];
    state.multiPeriodsLoaded.forEach((p) => {
      headers.push(`${p.label} - ${t('colUsageQty')}`);
      headers.push(`${p.label} - ${t('colPrepayQty')}`);
      headers.push(`${p.label} - ${t('colOverageQty')}`);
    });
    headers.push(t('xlsxTrendDelta'), t('xlsxTrendDeltaPct'));

    const aoa = [headers];
    state.multiClientResults.forEach((res) => {
      if (res.series.length === 0) {
        aoa.push([res.clientName, t('multiNoMatchBadge'), '']);
        return;
      }
      res.series.forEach((s) => {
        const row = [res.clientName, s.meta.name, s.meta.unitOfMeasureType || ''];
        s.points.forEach((pt) => {
          row.push(pt.found ? pt.usageQty : '');
          row.push(pt.found ? pt.prepayQty : '');
          row.push(pt.found ? pt.overageQty : '');
        });
        const found = s.points.filter((pt) => pt.found);
        if (found.length >= 2) {
          const diff = found[found.length - 1].usageQty - found[0].usageQty;
          row.push(Math.round(diff * 10000) / 10000);
          row.push(found[0].usageQty !== 0 ? Math.round((diff / found[0].usageQty) * 1000) / 10 : '');
        } else {
          row.push('', '');
        }
        aoa.push(row);
      });
    });

    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = headers.map((h, i) => ({ wch: i < 2 ? 30 : Math.max(14, Math.min(24, h.length + 2)) }));
    XLSX.utils.book_append_sheet(wb, ws, t('multiXlsxSheet'));
    XLSX.writeFile(wb, `clients_multi_portfolio.xlsx`);
  }

  function renderMultiPrintChartDataUrl(periods, series, showPrepay, showOverageArea) {
    if (!window.echarts || !periods.length || !series.length) return '';
    const width = 460;
    const height = 200;
    const tempDiv = document.createElement('div');
    tempDiv.style.cssText = `position:fixed;left:-99999px;top:0;width:${width}px;height:${height}px;`;
    document.body.appendChild(tempDiv);

    try {
      const chart = window.echarts.init(tempDiv, null, { renderer: 'canvas', width, height });
      const opt = buildMiniChartOption(periods, series, showPrepay, showOverageArea, false);
      opt.animation = false;
      opt.animationDuration = 0;
      opt.backgroundColor = '#ffffff';
      chart.setOption(opt, true);
      const dataUrl = chart.getDataURL({ type: 'png', pixelRatio: 2, backgroundColor: '#ffffff' });
      chart.dispose();
      return dataUrl;
    } catch {
      return '';
    } finally {
      document.body.removeChild(tempDiv);
    }
  }

  async function prepareAndPrintMultiReport() {
    const list = getFilteredSortedMultiResults();
    if (list.length === 0) {
      showAlert(t('printMultiNeedData'), 'warning');
      return;
    }

    const familySel = $('multiFamilySelect');
    const familyKey = familySel.value;
    const familyLabel = familyKey === 'custom'
      ? ($('multiCustomQueryInput').value.trim() || t('multiFamilyCustom'))
      : (familySel.options[familySel.selectedIndex]?.textContent || t('multiFamilyCx'));
    const generatedAt = new Date().toLocaleString(i18n.getLocale(), {
      year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'
    });

    const periods = state.multiPeriodsLoaded;
    const firstP = periods[0];
    const lastP = periods[periods.length - 1];
    const periodRange = periods.length > 0
      ? `${firstP.label} → ${lastP.label}`
      : t('overviewPeriodFallback');

    const showPrepay = $('multiShowPrepayCheck')?.checked ?? true;
    const showOverageArea = $('multiShowOverageAreaCheck')?.checked ?? true;

    const matchedClientsCount = list.filter((r) => r.series.length > 0).length;
    const overageClientsCount = list.filter((r) => r.hasOverage).length;

    const cardsHtml = list.map((res) => {
      const usageStr = res.latestUsage !== null ? formatNumber(res.latestUsage) : '—';
      const prepayStr = res.latestPrepay !== null ? formatNumber(res.latestPrepay) : '—';
      const deltaStr = res.deltaPct !== null
        ? ` (${res.deltaPct > 0 ? '+' : ''}${res.deltaPct.toFixed(1)}%)`
        : '';
      const imgUrl = res.series.length > 0
        ? renderMultiPrintChartDataUrl(periods, res.series, showPrepay, showOverageArea)
        : '';
      const chartHtml = imgUrl
        ? `<img class="pr-chart-img" src="${imgUrl}" alt="${escapeHtml(res.clientName)}" />`
        : `<div class="pr-note">${escapeHtml(t('multiNoMatchBadge'))}</div>`;

      return `
        <div class="pr-multi-card${res.hasOverage ? ' is-overage' : ''}">
          <div class="pr-multi-card-head">
            <span>${escapeHtml(res.clientName)}</span>
            ${res.hasOverage ? `<span class="pr-ov-badge">${escapeHtml(t('overageBadgeShort'))} ${escapeHtml(formatNumber(res.latestOverage))}</span>` : ''}
          </div>
          <div class="pr-multi-card-meta">
            <span>${escapeHtml(res.licenseTag)}</span>
            <span><strong>${escapeHtml(usageStr)}</strong> / ${escapeHtml(prepayStr)}${escapeHtml(deltaStr)}</span>
          </div>
          ${chartHtml}
        </div>
      `;
    }).join('');

    const pHeaders = periods.map((p) => `<th class="num">${escapeHtml(p.label)}</th>`).join('');
    const tableRowsHtml = list.map((res) => {
      if (res.series.length === 0) {
        return `
          <tr>
            <td><strong>${escapeHtml(res.clientName)}</strong></td>
            <td>${escapeHtml(t('multiNoMatchBadge'))}</td>
            <td>—</td>
            ${periods.map(() => '<td class="num">—</td>').join('')}
            <td class="num">—</td>
          </tr>
        `;
      }
      return res.series.map((s) => {
        const pCells = s.points.map((pt) => {
          if (!pt.found) return '<td class="num">—</td>';
          const ov = pt.overageQty > 0 ? ` <span class="pr-ov-badge">${escapeHtml(t('overageBadgeShort'))}</span>` : '';
          return `<td class="num"><strong>${escapeHtml(formatNumber(pt.usageQty))}</strong>${ov}<div class="pr-sub">${escapeHtml(t('tooltipPrepay'))}: ${escapeHtml(formatNumber(pt.prepayQty))}</div></td>`;
        }).join('');
        const found = s.points.filter((pt) => pt.found);
        let delta = '—';
        if (found.length >= 2) {
          const diff = found[found.length - 1].usageQty - found[0].usageQty;
          const pct = found[0].usageQty !== 0 ? ` (${diff > 0 ? '+' : ''}${((diff / found[0].usageQty) * 100).toFixed(1)}%)` : '';
          delta = `${diff > 0 ? '+' : ''}${formatNumber(diff)}${pct}`;
        }
        return `
          <tr class="${res.hasOverage ? 'is-overage' : ''}">
            <td><strong>${escapeHtml(res.clientName)}</strong></td>
            <td>${escapeHtml(s.meta.name)}</td>
            <td>${escapeHtml(s.meta.unitOfMeasureType || '—')}</td>
            ${pCells}
            <td class="num"><strong>${escapeHtml(delta)}</strong></td>
          </tr>
        `;
      }).join('');
    }).join('');

    const reportEl = $('printReport');
    reportEl.innerHTML = `
      <div class="pr-header">
        <div>
          <div class="pr-title">${escapeHtml(t('printMultiTitle'))}</div>
          <div class="pr-subtitle">${escapeHtml(t('printMultiFamilyPrefix', { family: familyLabel }))}</div>
        </div>
        <div class="pr-header-meta">
          <div><strong>${escapeHtml(t('printPeriodLabel'))}</strong> ${escapeHtml(periodRange)}</div>
          <div><strong>${escapeHtml(t('printGeneratedLabel'))}</strong> ${escapeHtml(generatedAt)}</div>
        </div>
      </div>

      <div class="pr-section">
        <div class="pr-kpi-grid">
          <div class="pr-kpi-card">
            <span class="pr-kpi-label">${escapeHtml(t('printMultiKpiClients'))}</span>
            <strong class="pr-kpi-value">${escapeHtml(formatNumber(list.length))}</strong>
          </div>
          <div class="pr-kpi-card">
            <span class="pr-kpi-label">${escapeHtml(t('printMultiKpiMatched'))}</span>
            <strong class="pr-kpi-value">${escapeHtml(formatNumber(matchedClientsCount))}</strong>
          </div>
          <div class="pr-kpi-card ${overageClientsCount > 0 ? 'is-alert' : ''}">
            <span class="pr-kpi-label">${escapeHtml(t('printMultiKpiOverage'))}</span>
            <strong class="pr-kpi-value">${escapeHtml(formatNumber(overageClientsCount))}</strong>
          </div>
        </div>
      </div>

      <div class="pr-section">
        <div class="pr-section-title">${escapeHtml(t('printTrendTitle'))}</div>
        <div class="pr-multi-grid">${cardsHtml}</div>
      </div>

      <div class="pr-section">
        <div class="pr-section-title">${escapeHtml(t('trendTableTitle'))}</div>
        <table class="pr-table">
          <thead>
            <tr>
              <th>${escapeHtml(t('printMultiColClient'))}</th>
              <th>${escapeHtml(t('printTrendColItem'))}</th>
              <th>${escapeHtml(t('trendTableColUnit'))}</th>
              ${pHeaders}
              <th class="num">${escapeHtml(t('trendTableColDelta'))}</th>
            </tr>
          </thead>
          <tbody>${tableRowsHtml}</tbody>
        </table>
      </div>

      <div class="pr-footer">
        <span>${escapeHtml(t('printMultiFooterLeft'))}</span>
        <span>${escapeHtml(t('printFooterRight'))}</span>
      </div>
    `;

    const chartImgs = Array.from(reportEl.querySelectorAll('.pr-chart-img')).filter((img) => !img.complete);
    if (chartImgs.length > 0) {
      await Promise.all(chartImgs.map((img) => new Promise((resolve) => {
        img.onload = resolve;
        img.onerror = resolve;
      })));
    }
    window.print();
  }

  // =========================================================================
  // EVENT LISTENERS
  // =========================================================================
  function bindEvents() {
    $('langSelect')?.addEventListener('change', (e) => {
      onLanguageChange(e.target.value);
    });
    $('themeToggleBtn').addEventListener('click', () => {
      applyTheme(isDarkTheme() ? 'light' : 'dark', true);
    });
    $('toggleSettingsBtn').addEventListener('click', () => {
      syncSettingsUI();
      $('settingsDrawer').classList.toggle('hidden');
    });
    $('closeSettingsBtn').addEventListener('click', () => $('settingsDrawer').classList.add('hidden'));
    $('authOpenSettingsBtn').addEventListener('click', () => {
      syncSettingsUI();
      $('settingsDrawer').classList.remove('hidden');
    });

    $('saveSettingsBtn').addEventListener('click', () => {
      const region = $('cfgRegion').value.trim() || DEFAULT_REGION;
      const clientId = $('cfgClientId').value.trim();
      const scope = $('cfgScope').value.trim();
      gcAuth.setConfig({ region, clientId, scope });
      syncSettingsUI();
      $('settingsDrawer').classList.add('hidden');
      showAlert(t('settingsSaved'), 'success');
    });

    $('resetSettingsBtn').addEventListener('click', () => {
      gcAuth.setConfig({ region: DEFAULT_REGION, clientId: DEFAULT_CLIENT_ID, scope: '' });
      syncSettingsUI();
      showAlert(t('settingsReset'), 'info');
    });

    $('copyRedirectBtn').addEventListener('click', () => {
      copyToClipboard($('cfgRedirectUri').value, t('labelRedirectUri'));
    });

    $('authSignInBtn').addEventListener('click', startLogin);
    $('loginHeaderBtn').addEventListener('click', startLogin);
    $('logoutBtn').addEventListener('click', doLogout);

    $('reloadTrustorsBtn').addEventListener('click', loadTrustors);
    $('trustorFilterInput').addEventListener('input', populateTrustorsSelect);

    $('billingPeriodSelect').addEventListener('change', () => {
      const isCustom = $('billingPeriodSelect').value === 'CUSTOM';
      $('customPeriodInput').classList.toggle('hidden', !isCustom);
      if (isCustom) $('customPeriodInput').focus();
    });

    $('billingQueryForm').addEventListener('submit', handleBillingSubmit);

    $('prevPeriodBtn').addEventListener('click', () => shiftBillingPeriod(1));
    $('nextPeriodBtn').addEventListener('click', () => shiftBillingPeriod(-1));
    $('printClientPdfBtn').addEventListener('click', prepareAndPrintClientReport);
    $('copyShareLinkBtn').addEventListener('click', () => {
      copyToClipboard(window.location.href, t('labelShareLink'));
    });
    $('viewRawJsonBtn').addEventListener('click', () => {
      if (state.overview) {
        const label = state.overview.organization?.name || state.overview.name || state.selectedTrustorId;
        openJsonModal(t('modalOverviewTitle', { label }), state.overview);
      }
    });

    $('toggleProductsBtn').addEventListener('click', () => {
      state.productsExpanded = !state.productsExpanded;
      $('enabledProductsList').classList.toggle('hidden', !state.productsExpanded);
      $('toggleProductsBtn').textContent = state.productsExpanded ? t('hideListBtn') : t('showListBtn');
      $('toggleProductsBtn').setAttribute('aria-expanded', String(state.productsExpanded));
    });

    $('toggleGroupingSummaryBtn').addEventListener('click', () => {
      state.groupingExpanded = !state.groupingExpanded;
      $('groupingSummaryPanel').classList.toggle('hidden', !state.groupingExpanded);
      $('toggleGroupingSummaryBtn').textContent = state.groupingExpanded ? t('hideSummaryBtn') : t('showSummaryBtn');
      $('toggleGroupingSummaryBtn').setAttribute('aria-expanded', String(state.groupingExpanded));
    });

    $('selectAllVisibleCheck').addEventListener('change', (e) => {
      const checked = e.target.checked;
      state.filteredUsages.forEach((item) => {
        const key = getUsageItemKey(item);
        if (!key) return;
        if (checked) {
          state.selectedItemKeys.add(key);
          state.selectedItemsMeta.set(key, {
            key,
            name: item.name || item.partNumber || key,
            partNumber: item.partNumber || '',
            unitOfMeasureType: item.unitOfMeasureType || ''
          });
        } else {
          state.selectedItemKeys.delete(key);
          state.selectedItemsMeta.delete(key);
          state.hiddenTrendSeriesKeys.delete(key);
        }
      });

      updateSelectedItemsUI();
      renderUsageTable(state.filteredUsages);
    });

    $('saveItemPresetBtn').addEventListener('click', saveCurrentItemPreset);

    $('clearSelectedItemsBtn').addEventListener('click', () => {
      state.selectedItemKeys.clear();
      state.selectedItemsMeta.clear();
      state.hiddenTrendSeriesKeys.clear();
      updateSelectedItemsUI();
      renderUsageTable(state.filteredUsages);
    });

    $('goToTrendBtn').addEventListener('click', () => {
      $('trendCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    document.querySelectorAll('.period-preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        setTrendPeriodPreset(Number(btn.dataset.preset));
      });
    });

    $('loadTrendBtn').addEventListener('click', loadAndRenderTrend);
    $('exportTrendCsvBtn').addEventListener('click', exportTrendCsv);
    $('trendChartTypeSelect').addEventListener('change', renderTrendVisuals);
    $('trendMetricSelect').addEventListener('change', renderTrendVisuals);
    $('trendScaleSelect').addEventListener('change', renderTrendVisuals);
    $('showPrepayInChartCheck').addEventListener('change', renderTrendVisuals);
    $('showOverageAreaCheck').addEventListener('change', renderTrendVisuals);
    window.addEventListener('resize', () => {
      state.chartEntries.forEach((entry) => {
        entry.instance?.resize();
      });
      state.multiChartEntries.forEach((entry) => {
        entry.instance?.resize();
      });
      state.multiModalChartInstance?.resize();
    });

    // Tab navigation & Tab 2 Multi-Client events
    $('tabSingleClientBtn').addEventListener('click', () => switchWorkspaceTab('single'));
    $('tabMultiClientBtn').addEventListener('click', () => switchWorkspaceTab('multi'));
    $('multiClientFilterInput').addEventListener('input', renderMultiClientChecklist);
    $('multiSelectAllBtn').addEventListener('click', () => {
      const term = ($('multiClientFilterInput').value || '').trim().toLowerCase();
      state.trustors.forEach((c) => {
        if (!term || c.name.toLowerCase().includes(term) || c.id.toLowerCase().includes(term)) {
          state.multiSelectedClientIds.add(c.id);
        }
      });
      renderMultiClientChecklist();
    });
    $('multiClearAllBtn').addEventListener('click', () => {
      state.multiSelectedClientIds.clear();
      renderMultiClientChecklist();
    });
    $('multiSelectRecentBtn').addEventListener('click', () => {
      const recents = loadTenantJson(RECENT_TRUSTORS_KEY, []);
      if (Array.isArray(recents)) {
        const available = new Set(state.trustors.map((c) => c.id));
        recents.forEach((r) => {
          if (r?.id && (available.size === 0 || available.has(r.id))) {
            state.multiSelectedClientIds.add(r.id);
          }
        });
      }
      renderMultiClientChecklist();
    });
    $('multiSaveGroupBtn').addEventListener('click', saveCurrentClientGroup);
    $('multiFamilySelect').addEventListener('change', () => {
      const isCustom = $('multiFamilySelect').value === 'custom';
      $('multiCustomQueryInput').classList.toggle('hidden', !isCustom);
      if (isCustom) $('multiCustomQueryInput').focus();
    });
    document.querySelectorAll('.multi-period-preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => setMultiPeriodPreset(Number(btn.dataset.preset)));
    });
    $('loadMultiTrendBtn').addEventListener('click', loadMultiClientTrend);
    $('cancelMultiTrendBtn').addEventListener('click', () => {
      state.multiCancelRequested = true;
    });
    $('multiCardSearchInput').addEventListener('input', renderMultiResultsGrid);
    $('multiSortSelect').addEventListener('change', renderMultiResultsGrid);
    $('multiOnlyOverageCheck').addEventListener('change', renderMultiResultsGrid);
    $('multiShowPrepayCheck').addEventListener('change', renderMultiResultsGrid);
    $('multiShowOverageAreaCheck').addEventListener('change', renderMultiResultsGrid);
    $('exportMultiXlsxBtn').addEventListener('click', exportMultiXlsx);
    $('printMultiPdfBtn').addEventListener('click', prepareAndPrintMultiReport);

    $('closeMultiChartModalBtn').addEventListener('click', closeMultiChartModal);
    $('multiModalPngBtn').addEventListener('click', exportMultiModalPng);
    $('multiModalOpenClientBtn').addEventListener('click', () => {
      const cid = state.multiModalClientId;
      closeMultiChartModal();
      if (!cid) return;
      switchWorkspaceTab('single');
      if ($('trustorFilterInput')) $('trustorFilterInput').value = '';
      populateTrustorsSelect();
      ensureTrustorOptionExists(cid, cid);
      $('trustorSelect').value = cid;
      applyPeriodValueToInputs('0');
      fetchTrusteeBillingOverview(cid);
    });
    $('multiChartModal').addEventListener('click', (e) => {
      if (e.target === $('multiChartModal')) closeMultiChartModal();
    });

    $('filterTextInput').addEventListener('input', applyUsageFiltersAndRender);
    $('filterGroupSelect').addEventListener('change', applyUsageFiltersAndRender);
    $('filterUnitSelect').addEventListener('change', applyUsageFiltersAndRender);
    $('filterOnlyActiveCheck').addEventListener('change', applyUsageFiltersAndRender);
    $('filterOnlyOverageCheck').addEventListener('change', applyUsageFiltersAndRender);
    $('showRunRateCheck').addEventListener('change', applyUsageFiltersAndRender);

    document.querySelectorAll('.usage-table th.sortable').forEach((th) => {
      th.addEventListener('click', () => {
        const key = th.dataset.sort;
        if (state.sortKey === key) {
          state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
        } else {
          state.sortKey = key;
          state.sortDir = ['prepayQuantity', 'usageQuantity', 'overageQuantity', 'overageCost'].includes(key) ? 'desc' : 'asc';
        }
        applyUsageFiltersAndRender();
      });
    });

    $('exportXlsxBtn').addEventListener('click', exportXlsx);
    $('exportCsvBtn').addEventListener('click', exportCsv);
    $('exportJsonBtn').addEventListener('click', exportJson);

    window.addEventListener('afterprint', () => {
      const reportEl = $('printReport');
      if (reportEl) reportEl.innerHTML = '';
    });

    $('copyModalJsonBtn').addEventListener('click', () => {
      if (state.modalJsonPayload !== null) {
        copyToClipboard(JSON.stringify(state.modalJsonPayload, null, 2), t('labelJsonPayload'));
      }
    });
    $('closeDetailModalBtn').addEventListener('click', () => $('detailModal').classList.add('hidden'));
    $('detailModal').addEventListener('click', (e) => {
      if (e.target === $('detailModal')) $('detailModal').classList.add('hidden');
    });
  }

  window.addEventListener('load', initApp);
})();
