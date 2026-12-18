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
    selectedTrustorId: '',
    billingPeriodIndex: '0',
    overview: null,         // Risposta raw TrusteeBillingOverview
    endpointUsed: '',
    usages: [],
    filteredUsages: [],
    sortKey: 'usageQuantity',
    sortDir: 'desc',
    productsExpanded: false,
    selectedItemKeys: new Set(),
    selectedItemsMeta: new Map(), // key -> { key, name, partNumber, unitOfMeasureType }
    periodCache: new Map(),       // `${trustorOrgId}::${index}` -> { index, overview, startRaw, endRaw, label }
    trendPeriodsLoaded: [],       // [{ index, overview, startRaw, endRaw, label }]
    trendLoading: false,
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
      <button type="button" class="alert-close" aria-label="Chiudi">&times;</button>
    `;
    div.querySelector('.alert-close').addEventListener('click', () => div.remove());
    container.appendChild(div);
  }

  function formatDateTime(val) {
    if (!val) return '—';
    const d = new Date(val);
    if (Number.isNaN(d.getTime())) return String(val);
    return d.toLocaleString('it-IT', {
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
    return d.toLocaleDateString('it-IT', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    });
  }

  function formatNumber(val) {
    if (val === null || val === undefined || val === '') return '—';
    const n = Number(val);
    if (!Number.isFinite(n)) return String(val);
    return n.toLocaleString('it-IT', { maximumFractionDigits: 4 });
  }

  function formatCurrency(val, currency) {
    if (val === null || val === undefined || val === '') return '—';
    const n = Number(val);
    if (!Number.isFinite(n)) return String(val);
    if (currency) {
      try {
        return n.toLocaleString('it-IT', { style: 'currency', currency });
      } catch {
        return `${formatNumber(n)} ${currency}`;
      }
    }
    return formatNumber(n);
  }

  function copyToClipboard(text, label) {
    if (!text) return;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text)
        .then(() => showAlert(`${label} copiato negli appunti.`, 'success'))
        .catch(() => showAlert(`Impossibile copiare ${label}.`, 'warning'));
    } else {
      showAlert('Clipboard API non disponibile in questo contesto.', 'warning');
    }
  }

  // =========================================================================
  // API HELPER
  // =========================================================================
  async function gcFetchJson(path, options = {}) {
    const res = await gcAuth.apiFetch(path, options);
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    if (!res.ok) {
      const apiMsg = json?.message || json?.error_description || json?.error || text || res.statusText;
      const err = new Error(`HTTP ${res.status}: ${apiMsg}`);
      err.status = res.status;
      err.payload = json;
      throw err;
    }
    return json;
  }

  // =========================================================================
  // IMPOSTAZIONI & AUTH UI
  // =========================================================================
  function syncSettingsUI() {
    const cfg = gcAuth.getConfig();
    $('regionPill').textContent = `Region: ${cfg.region}`;
    $('authPreviewRegion').textContent = cfg.region || '—';
    $('authPreviewClientId').textContent = cfg.clientId || 'Non configurato';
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
      badge.textContent = 'Autenticato';
      $('authCard').classList.add('hidden');
      $('workspace').classList.remove('hidden');
      $('loginHeaderBtn').classList.add('hidden');
      $('logoutBtn').classList.remove('hidden');
    } else {
      badge.className = 'gc-pill gc-pill-warning';
      badge.textContent = 'Non autenticato';
      $('authCard').classList.remove('hidden');
      $('workspace').classList.add('hidden');
      $('loginHeaderBtn').classList.remove('hidden');
      $('logoutBtn').classList.add('hidden');
      $('userPill').textContent = 'Utente: —';
      $('orgPill').textContent = 'Org: —';
      $('trustorsPill').classList.add('hidden');
    }
    syncSettingsUI();
  }

  async function startLogin() {
    clearAlerts();
    const cfg = gcAuth.getConfig();
    if (!cfg.clientId) {
      $('settingsDrawer').classList.remove('hidden');
      showAlert('Inserisci un OAuth Client ID PKCE valido nelle impostazioni prima di accedere.', 'warning');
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
      showAlert(`Errore login OAuth: ${err.message}`, 'error');
    }
  }

  function doLogout() {
    gcAuth.clearToken();
    state.authenticated = false;
    state.me = null;
    state.org = null;
    state.trustors = [];
    state.selectedTrustorId = '';
    state.overview = null;
    state.usages = [];
    state.filteredUsages = [];
    state.selectedItemKeys.clear();
    state.selectedItemsMeta.clear();
    state.periodCache.clear();
    state.trendPeriodsLoaded = [];
    $('step2Card').classList.add('hidden');
    $('step3Card').classList.add('hidden');
    $('trendCard').classList.add('hidden');
    updateStepper(1);
    updateAuthUI();
    showAlert('Sessione disconnessa.', 'info');
  }

  async function onAuthenticatedBootstrap() {
    state.authenticated = true;
    updateAuthUI();
    updateStepper(1);

    try {
      const [me, org] = await Promise.all([
        gcFetchJson('/api/v2/users/me'),
        gcFetchJson('/api/v2/organizations/me').catch(() => null)
      ]);
      state.me = me;
      state.org = org;
      $('userPill').textContent = `Utente: ${me.name || me.email || me.id}`;
      $('orgPill').textContent = `Org: ${org?.name || '—'}`;
    } catch (err) {
      showAlert(`Connesso, ma impossibile leggere profilo utente: ${err.message}`, 'warning');
    }

    await loadTrustors();

    const sp = new URLSearchParams(window.location.search);
    const urlTrustor = (sp.get('trustorOrgId') || '').trim();
    const urlPeriod = (sp.get('billingPeriodIndex') || '').trim();
    if (urlPeriod) {
      applyPeriodValueToInputs(urlPeriod);
    }
    if (urlTrustor) {
      $('trustorOrgIdInput').value = urlTrustor;
      syncTrustorDropdownSelection(urlTrustor);
      await fetchTrusteeBillingOverview();
    }
  }

  async function initApp() {
    renderTrendPeriodCheckboxes();
    setTrendPeriodPreset(6);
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
          showAlert(`Errore autenticazione OAuth: ${cb.error}`, 'error');
        }
      }
    } catch (err) {
      showAlert(`Errore callback OAuth: ${err.message}`, 'error');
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
  // STEP 1: CARICAMENTO TRUSTOR & SELEZIONE PERIODO
  // =========================================================================
  async function loadTrustors() {
    const pill = $('trustorsPill');
    const select = $('trustorSelect');
    const reloadBtn = $('reloadTrustorsBtn');

    pill.classList.remove('hidden');
    pill.textContent = 'Trustor: caricamento...';
    select.innerHTML = '<option value="">Caricamento trustor in corso...</option>';
    reloadBtn.disabled = true;

    try {
      const collected = [];
      let pageNumber = 1;
      const pageSize = 100;
      let pageCount = 1;

      while (pageNumber <= pageCount && pageNumber <= 10) {
        const data = await gcFetchJson(`/api/v2/orgauthorization/trustors?pageSize=${pageSize}&pageNumber=${pageNumber}`);
        const entities = Array.isArray(data?.entities) ? data.entities : [];
        entities.forEach((item) => {
          const orgId = item.organization?.id || item.id;
          const orgName = item.organization?.name || item.name || orgId;
          if (orgId) {
            collected.push({
              id: orgId,
              name: orgName,
              enabled: item.enabled,
              raw: item
            });
          }
        });
        pageCount = Number(data?.pageCount) || 1;
        pageNumber += 1;
        if (entities.length === 0) break;
      }

      // Deduplica e ordina alfabeticamente
      const byId = new Map();
      collected.forEach((t) => {
        if (!byId.has(t.id)) byId.set(t.id, t);
      });
      state.trustors = Array.from(byId.values()).sort((a, b) => a.name.localeCompare(b.name, 'it'));

      populateTrustorsSelect();
      pill.textContent = `Trustor: ${state.trustors.length} org`;

      if (state.trustors.length === 0) {
        $('trustorHelperText').innerHTML =
          'Nessun trustor restituito da <code>/api/v2/orgauthorization/trustors</code>. Puoi comunque inserire manualmente un <code>trustorOrgId</code>.';
      }
    } catch (err) {
      state.trustors = [];
      select.innerHTML = '<option value="">Lista non disponibile — inserisci GUID manuale</option>';
      pill.textContent = 'Trustor: inserimento manuale';
      const hint = err.status === 403
        ? 'Permesso orgauthorization:trustor:view mancante per listare automaticamente i trustor; inserisci manualmente il GUID trustorOrgId.'
        : `Impossibile caricare la lista trustor (${err.message}). Inserisci manualmente il GUID trustorOrgId.`;
      showAlert(hint, 'warning');
    } finally {
      reloadBtn.disabled = false;
    }
  }

  function populateTrustorsSelect() {
    const select = $('trustorSelect');
    const currentInput = $('trustorOrgIdInput').value.trim();

    if (state.trustors.length === 0) {
      select.innerHTML = '<option value="">Nessun trustor trovato — usa GUID manuale</option>';
      return;
    }

    select.innerHTML = '<option value="">— Seleziona un\'organizzazione Trustor —</option>';
    state.trustors.forEach((t) => {
      const opt = document.createElement('option');
      opt.value = t.id;
      const disabledSuffix = t.enabled === false ? ' [disabilitato]' : '';
      opt.textContent = `${t.name} (${t.id})${disabledSuffix}`;
      select.appendChild(opt);
    });

    if (currentInput) {
      syncTrustorDropdownSelection(currentInput);
    } else if (state.trustors.length === 1) {
      select.value = state.trustors[0].id;
      $('trustorOrgIdInput').value = state.trustors[0].id;
    }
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

  async function fetchTrusteeBillingOverview() {
    clearAlerts();
    const trustorOrgId = $('trustorOrgIdInput').value.trim();
    if (!trustorOrgId) {
      showAlert('Seleziona un Trustor o inserisci un trustorOrgId (GUID) valido.', 'warning');
      $('trustorOrgIdInput').focus();
      return;
    }

    const periodIndex = getSelectedPeriodIndex();
    if (periodIndex !== '' && (!/^\d+$/.test(periodIndex) || Number(periodIndex) < 0)) {
      showAlert('billingPeriodIndex deve essere un numero intero >= 0.', 'warning');
      return;
    }

    const previousTrustorId = state.selectedTrustorId;
    state.selectedTrustorId = trustorOrgId;
    state.billingPeriodIndex = periodIndex;

    if (previousTrustorId && previousTrustorId !== trustorOrgId) {
      state.selectedItemKeys.clear();
      state.selectedItemsMeta.clear();
      state.trendPeriodsLoaded = [];
      renderTrendVisuals();
    }

    const btn = $('fetchBillingBtn');
    const origHtml = btn.innerHTML;
    btn.disabled = true;
    btn.textContent = 'Caricamento...';

    const query = periodIndex !== '' ? `?billingPeriodIndex=${encodeURIComponent(periodIndex)}` : '';
    const path = `/api/v2/billing/trusteebillingoverview/${encodeURIComponent(trustorOrgId)}${query}`;

    try {
      const data = await gcFetchJson(path);
      state.overview = data || {};
      state.endpointUsed = path;
      state.usages = Array.isArray(data?.usages) ? data.usages : [];

      if (periodIndex !== '') {
        cachePeriodOverview(trustorOrgId, Number(periodIndex), state.overview);
      }

      renderOverviewCard();
      populateUsageFilterOptions();
      applyUsageFiltersAndRender();
      updateSelectedItemsUI();

      $('step2Card').classList.remove('hidden');
      $('step3Card').classList.remove('hidden');
      $('trendCard').classList.remove('hidden');
      updateStepper(state.selectedItemKeys.size > 0 ? 4 : 3);
    } catch (err) {
      let msg = `Errore durante la chiamata ${path}: ${err.message}`;
      if (err.status === 403) {
        msg = `Accesso negato (403). Verifica di avere il permesso billing:trusteeBillingOverview:view e che la relazione di trust consenta l'accesso billing per ${trustorOrgId}.`;
      } else if (err.status === 404) {
        msg = `Risorsa non trovata (404) per trustorOrgId "${trustorOrgId}"${periodIndex !== '' ? ` e billingPeriodIndex=${periodIndex}` : ''}. Verifica che l'organizzazione sia un trustor valido e che il periodo richiesto esista.`;
      }
      showAlert(msg, 'error');
    } finally {
      btn.disabled = false;
      btn.innerHTML = origHtml;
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
  function renderOverviewCard() {
    const ov = state.overview || {};
    const trustorFromList = state.trustors.find((t) => t.id === state.selectedTrustorId);

    const orgTitle =
      ov.organization?.name ||
      ov.name ||
      trustorFromList?.name ||
      state.selectedTrustorId;
    $('overviewOrgTitle').textContent = orgTitle;
    $('overviewEndpointUrl').textContent = `GET ${state.endpointUsed}`;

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
      ? `Periodo: ${formatDateOnly(startRaw)} → ${formatDateOnly(endRaw)}`
      : `billingPeriodIndex: ${state.billingPeriodIndex === '' ? 'default' : state.billingPeriodIndex}`;
    $('overviewPeriodRange').textContent = periodText;

    // Aggiorna stato pulsante periodo successivo (index 0 è il più recente)
    const curPeriodNum = state.billingPeriodIndex === '' ? 0 : Number(state.billingPeriodIndex);
    $('nextPeriodBtn').disabled = !Number.isFinite(curPeriodNum) || curPeriodNum <= 0;

    // Metadati dinamici (mostra i campi valorizzati nella risposta)
    const knownMetaDefs = [
      { label: 'Overview ID', value: ov.id, mono: true },
      { label: 'Trustor Org ID', value: ov.organization?.id || state.selectedTrustorId, mono: true },
      { label: 'Nome / Account', value: ov.name },
      { label: 'Subscription Type', value: ov.subscriptionType },
      { label: 'Valuta (Currency)', value: ov.currency },
      { label: 'Minimo Mensile', value: ov.minimumMonthlyAmount !== undefined ? formatCurrency(ov.minimumMonthlyAmount, ov.currency) : undefined },
      { label: 'Inizio Periodo', value: startRaw ? formatDateTime(startRaw) : undefined },
      { label: 'Fine Periodo', value: endRaw ? formatDateTime(endRaw) : undefined },
      { label: 'Contract Effective Date', value: ov.contractEffectiveDate ? formatDateOnly(ov.contractEffectiveDate) : undefined },
      { label: 'Contract Amendment Date', value: ov.contractAmendmentDate ? formatDateOnly(ov.contractAmendmentDate) : undefined },
      { label: 'Contract End Date', value: ov.contractEndDate ? formatDateOnly(ov.contractEndDate) : undefined },
      {
        label: 'Ramp Period',
        value: ov.inRampPeriod !== undefined
          ? `${ov.inRampPeriod ? 'Sì' : 'No'}${ov.rampPeriodStartDate || ov.rampPeriodEndDate ? ` (${formatDateOnly(ov.rampPeriodStartDate)} → ${formatDateOnly(ov.rampPeriodEndDate)})` : ''}`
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
    state.productsExpanded = false;
    if (products.length > 0) {
      productsWrap.classList.remove('hidden');
      $('enabledProductsCount').textContent = String(products.length);
      productsList.classList.add('hidden');
      toggleBtn.textContent = 'Mostra elenco';
      toggleBtn.setAttribute('aria-expanded', 'false');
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
  function populateUsageFilterOptions() {
    const groups = new Set();
    const units = new Set();

    state.usages.forEach((u) => {
      if (u.grouping) groups.add(u.grouping);
      if (u.unitOfMeasureType) units.add(u.unitOfMeasureType);
    });

    const groupSel = $('filterGroupSelect');
    groupSel.innerHTML = '<option value="ALL">Tutti i gruppi</option>';
    Array.from(groups).sort().forEach((g) => {
      const opt = document.createElement('option');
      opt.value = g;
      opt.textContent = g;
      groupSel.appendChild(opt);
    });

    const unitSel = $('filterUnitSelect');
    unitSel.innerHTML = '<option value="ALL">Tutte le unità</option>';
    Array.from(units).sort().forEach((unit) => {
      const opt = document.createElement('option');
      opt.value = unit;
      opt.textContent = unit;
      unitSel.appendChild(opt);
    });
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
      return String(va || '').localeCompare(String(vb || ''), 'it') * dir;
    });

    state.filteredUsages = filtered;
    $('usagesCountLabel').textContent = `${filtered.length} di ${state.usages.length} voci`;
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

  function renderUsageTable(rows) {
    const tbody = $('usageTableBody');
    const wrap = $('usageTableWrap');
    const empty = $('usageEmptyState');

    if (rows.length === 0) {
      wrap.classList.add('hidden');
      empty.classList.remove('hidden');
      empty.textContent = state.usages.length === 0
        ? 'Nessuna voce di consumo (usages) restituita dall\'API per questo periodo.'
        : 'Nessuna voce di consumo trovata con i filtri selezionati.';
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

      const priceParts = [];
      if (item.prepayPrice !== undefined && item.prepayPrice !== null) {
        priceParts.push(`Prepay: ${formatCurrency(item.prepayPrice, currency)}`);
      }
      if (item.overagePrice !== undefined && item.overagePrice !== null) {
        priceParts.push(`Overage: ${formatCurrency(item.overagePrice, currency)}`);
      }
      if (item.bundleQuantity !== undefined && item.bundleQuantity !== null) {
        priceParts.push(`Bundle: ${formatNumber(item.bundleQuantity)}`);
      }

      const overageHtml = overageQty > 0
        ? `<span class="overage-badge" title="${isComputedOverage ? 'Calcolato (usage - prepay)' : 'Valore overageQuantity API'}">${escapeHtml(formatNumber(overageQty))}${isComputedOverage ? '*' : ''}</span>`
        : `<span class="qty-muted">${escapeHtml(formatNumber(item.overageQuantity ?? 0))}</span>`;

      let overageCostHtml = '<span class="qty-muted">—</span>';
      if (overageCost !== null) {
        const formattedCost = formatCurrency(overageCost, currency);
        overageCostHtml = overageCost > 0
          ? `<span class="overage-cost-val" title="${escapeHtml(`${formatNumber(overageQty)} × ${formatCurrency(item.overagePrice, currency)}`)}">${escapeHtml(formattedCost)}</span>`
          : `<span class="qty-muted">${escapeHtml(formattedCost)}</span>`;
      }

      tr.innerHTML = `
        <td class="check-col">
          <input type="checkbox" class="usage-row-check" ${isSelected ? 'checked' : ''} aria-label="Seleziona ${escapeHtml(item.name || item.partNumber || 'item')}" />
        </td>
        <td>
          <div class="item-name">${escapeHtml(item.name || '—')}</div>
          ${item.usageNotes ? `<div class="item-note">${escapeHtml(item.usageNotes)}</div>` : ''}
        </td>
        <td class="mono">${escapeHtml(item.partNumber || '—')}</td>
        <td>${item.grouping ? `<span class="group-chip">${escapeHtml(item.grouping)}</span>` : '—'}</td>
        <td>${item.unitOfMeasureType ? `<span class="unit-chip">${escapeHtml(item.unitOfMeasureType)}</span>` : '—'}</td>
        <td class="num-col">${escapeHtml(formatNumber(prepayQty))}</td>
        <td class="num-col"><strong>${escapeHtml(formatNumber(usageQty))}</strong></td>
        <td class="num-col">${overageHtml}</td>
        <td class="num-col">${overageCostHtml}</td>
        <td class="num-col"><span class="helper-text">${escapeHtml(priceParts.join(' · ') || '—')}</span></td>
        <td style="text-align: right;">
          <button type="button" class="gc-btn gc-btn-secondary btn-xs">JSON</button>
        </td>
      `;

      tr.querySelector('.usage-row-check').addEventListener('change', (e) => {
        toggleItemSelection(item, e.target.checked);
        tr.classList.toggle('row-selected', e.target.checked);
      });
      tr.querySelector('button').addEventListener('click', () => {
        openJsonModal(`Voce Usage · ${item.name || item.partNumber || ''}`, item);
      });
      tbody.appendChild(tr);
    });
  }

  // =========================================================================
  // SELEZIONE MULTI-ITEM & STEP 4 TREND NEL TEMPO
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
    }
    updateSelectedItemsUI();
  }

  function syncSelectAllVisibleCheckbox() {
    const selectAllEl = $('selectAllVisibleCheck');
    if (!selectAllEl) return;
    const visible = state.filteredUsages;
    if (visible.length === 0) {
      selectAllEl.checked = false;
      selectAllEl.indeterminate = false;
      return;
    }
    const checkedCount = visible.filter((item) => state.selectedItemKeys.has(getUsageItemKey(item))).length;
    selectAllEl.checked = checkedCount === visible.length;
    selectAllEl.indeterminate = checkedCount > 0 && checkedCount < visible.length;
  }

  function updateSelectedItemsUI() {
    const count = state.selectedItemKeys.size;
    $('selectedItemsCount').textContent = `${count} ${count === 1 ? 'item selezionato' : 'item selezionati'}`;
    $('clearSelectedItemsBtn').disabled = count === 0;
    $('goToTrendBtn').disabled = count === 0;
    $('trendSelectedCount').textContent = String(count);

    const chipsWrap = $('trendSelectedItemsList');
    chipsWrap.innerHTML = '';

    if (count === 0) {
      chipsWrap.innerHTML = '<span class="helper-text">Seleziona uno o più item nella tabella dello Step 3.</span>';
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
          <button type="button" class="trend-chip-remove" title="Rimuovi item" aria-label="Rimuovi">&times;</button>
        `;
        chip.querySelector('.trend-chip-remove').addEventListener('click', () => {
          state.selectedItemKeys.delete(key);
          state.selectedItemsMeta.delete(key);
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

  function renderTrendPeriodCheckboxes() {
    const wrap = $('trendPeriodsCheckboxes');
    wrap.innerHTML = '';
    for (let i = 0; i < 12; i += 1) {
      const label = document.createElement('label');
      label.className = 'period-check-pill';
      label.innerHTML = `
        <input type="checkbox" class="trend-period-cb" value="${i}" />
        <span>${i === 0 ? '0 (Corr.)' : `-${i}`}</span>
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
    state.periodCache.set(`${trustorId}::${index}`, entry);
    return entry;
  }

  function buildShortPeriodLabel(index, startRaw, endRaw) {
    if (startRaw) {
      const d = new Date(startRaw);
      if (!Number.isNaN(d.getTime())) {
        const m = d.toLocaleDateString('it-IT', { month: 'short', year: '2-digit' });
        return `${m} (idx ${index})`;
      }
    }
    if (endRaw) {
      const d = new Date(endRaw);
      if (!Number.isNaN(d.getTime())) {
        const m = d.toLocaleDateString('it-IT', { month: 'short', year: '2-digit' });
        return `${m} (idx ${index})`;
      }
    }
    return `Periodo ${index}`;
  }

  async function loadAndRenderTrend() {
    clearAlerts();
    if (!state.selectedTrustorId) {
      showAlert('Seleziona prima un Trustor nello Step 1.', 'warning');
      return;
    }
    if (state.selectedItemKeys.size === 0) {
      showAlert('Seleziona almeno un item dalla tabella dello Step 3 per analizzarne il trend.', 'warning');
      return;
    }
    const indices = getSelectedTrendPeriodIndices();
    if (indices.length === 0) {
      showAlert('Seleziona almeno un periodo (billingPeriodIndex) da confrontare.', 'warning');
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
      const cacheKey = `${state.selectedTrustorId}::${idx}`;
      if (state.periodCache.has(cacheKey)) {
        loaded.push(state.periodCache.get(cacheKey));
        continue;
      }

      statusEl.textContent = `Caricamento periodo billingPeriodIndex=${idx} (${i + 1}/${indices.length})...`;
      const path = `/api/v2/billing/trusteebillingoverview/${encodeURIComponent(state.selectedTrustorId)}?billingPeriodIndex=${idx}`;
      try {
        const data = await gcFetchJson(path);
        loaded.push(cachePeriodOverview(state.selectedTrustorId, idx, data || {}));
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

    const statusNotes = [`Caricati ${loaded.length} periodi`];
    if (unavailable.length > 0) statusNotes.push(`non disponibili (404): ${unavailable.join(', ')}`);
    if (failed.length > 0) statusNotes.push(`errori: ${failed.join('; ')}`);
    statusEl.textContent = statusNotes.join(' · ');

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
      $('trendChartSvg').innerHTML = '';
      $('trendLegend').innerHTML = '';
      $('trendTableHead').innerHTML = '';
      $('trendTableBody').innerHTML = '';
      return;
    }

    const { series } = buildTrendSeries();
    renderTrendChartSvg(periods, series);
    renderTrendMatrixTable(periods, series);
  }

  function renderTrendChartSvg(periods, series) {
    const svg = $('trendChartSvg');
    const legend = $('trendLegend');
    const tooltip = $('trendTooltip');
    const showPrepay = $('showPrepayInChartCheck').checked;
    tooltip.classList.add('hidden');

    // Legenda
    legend.innerHTML = '';
    series.forEach((s) => {
      const item = document.createElement('span');
      item.className = 'trend-legend-item';
      item.innerHTML = `
        <span class="trend-chip-dot" style="background: ${s.color};"></span>
        <span>${escapeHtml(s.meta.name)}${s.meta.unitOfMeasureType ? ` [${escapeHtml(s.meta.unitOfMeasureType)}]` : ''}</span>
      `;
      legend.appendChild(item);
    });
    if (showPrepay) {
      const prepayNote = document.createElement('span');
      prepayNote.className = 'helper-text';
      prepayNote.textContent = '(Linea continua = Usage · Tratteggiata = Prepay)';
      legend.appendChild(prepayNote);
    }

    const W = 920;
    const H = 340;
    const padL = 78;
    const padR = 28;
    const padT = 24;
    const padB = 56;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    let maxVal = 0;
    series.forEach((s) => {
      s.points.forEach((pt) => {
        if (!pt.found) return;
        if (pt.usageQty > maxVal) maxVal = pt.usageQty;
        if (showPrepay && pt.prepayQty > maxVal) maxVal = pt.prepayQty;
      });
    });
    if (maxVal <= 0) maxVal = 1;
    const yMax = maxVal * 1.12;

    const xForIndex = (i) => {
      if (periods.length === 1) return padL + plotW / 2;
      return padL + (i / (periods.length - 1)) * plotW;
    };
    const yForVal = (v) => padT + plotH - (v / yMax) * plotH;

    const parts = [];

    // Griglia orizzontale & tick Y (5 livelli)
    const tickCount = 5;
    for (let t = 0; t <= tickCount; t += 1) {
      const val = (yMax / tickCount) * t;
      const y = yForVal(val).toFixed(1);
      parts.push(`<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="#e5e7eb" stroke-width="1" />`);
      parts.push(`<text x="${padL - 10}" y="${Number(y) + 4}" text-anchor="end" font-size="11" fill="#6b7280">${escapeHtml(formatNumber(Math.round(val * 100) / 100))}</text>`);
    }

    // Assi principali
    parts.push(`<line x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + plotH}" stroke="#cbd5e1" stroke-width="1.2" />`);
    parts.push(`<line x1="${padL}" y1="${padT + plotH}" x2="${W - padR}" y2="${padT + plotH}" stroke="#cbd5e1" stroke-width="1.2" />`);

    // Etichette asse X
    periods.forEach((p, idx) => {
      const x = xForIndex(idx).toFixed(1);
      parts.push(`<line x1="${x}" y1="${padT + plotH}" x2="${x}" y2="${padT + plotH + 5}" stroke="#94a3b8" stroke-width="1" />`);
      parts.push(`<text x="${x}" y="${padT + plotH + 22}" text-anchor="middle" font-size="11" fill="#475569">${escapeHtml(p.label)}</text>`);
    });

    // Linee e punti per ogni serie (prima Prepay tratteggiata se attiva, poi Usage continua in primo piano)
    series.forEach((s, sIdx) => {
      if (showPrepay) {
        let pPath = '';
        s.points.forEach((pt, pIdx) => {
          if (!pt.found) return;
          const x = xForIndex(pIdx).toFixed(1);
          const y = yForVal(pt.prepayQty).toFixed(1);
          const prevFound = pIdx > 0 && s.points[pIdx - 1].found;
          pPath += `${prevFound ? 'L' : 'M'} ${x} ${y} `;
        });
        if (pPath.trim()) {
          parts.push(`<path d="${pPath.trim()}" fill="none" stroke="${s.color}" stroke-width="1.8" stroke-dasharray="6 4" stroke-opacity="0.72" stroke-linejoin="round" stroke-linecap="round" />`);
        }
        s.points.forEach((pt, pIdx) => {
          if (!pt.found) return;
          const cx = xForIndex(pIdx).toFixed(1);
          const cy = yForVal(pt.prepayQty).toFixed(1);
          parts.push(
            `<rect class="trend-pt" data-s="${sIdx}" data-p="${pIdx}" x="${Number(cx) - 3.5}" y="${Number(cy) - 3.5}" width="7" height="7" rx="1" fill="#ffffff" stroke="${s.color}" stroke-width="1.8" style="cursor:pointer;" />`
          );
        });
      }

      let dPath = '';
      s.points.forEach((pt, pIdx) => {
        if (!pt.found) return;
        const x = xForIndex(pIdx).toFixed(1);
        const y = yForVal(pt.usageQty).toFixed(1);
        const prevFound = pIdx > 0 && s.points[pIdx - 1].found;
        dPath += `${prevFound ? 'L' : 'M'} ${x} ${y} `;
      });
      if (dPath.trim()) {
        parts.push(`<path d="${dPath.trim()}" fill="none" stroke="${s.color}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" />`);
      }

      s.points.forEach((pt, pIdx) => {
        if (!pt.found) return;
        const cx = xForIndex(pIdx).toFixed(1);
        const cy = yForVal(pt.usageQty).toFixed(1);
        const ringColor = pt.overageQty > 0 ? '#dc2626' : '#ffffff';
        parts.push(
          `<circle class="trend-pt" data-s="${sIdx}" data-p="${pIdx}" cx="${cx}" cy="${cy}" r="5" fill="${s.color}" stroke="${ringColor}" stroke-width="2" style="cursor:pointer;" />`
        );
      });
    });

    svg.innerHTML = parts.join('');

    // Interattività tooltip
    const chartWrap = $('trendChartWrap');
    svg.querySelectorAll('.trend-pt').forEach((circle) => {
      circle.addEventListener('mouseenter', (ev) => {
        const s = series[Number(circle.dataset.s)];
        const pt = s?.points[Number(circle.dataset.p)];
        if (!s || !pt) return;

        const dateRange = (pt.period.startRaw || pt.period.endRaw)
          ? `${formatDateOnly(pt.period.startRaw)} → ${formatDateOnly(pt.period.endRaw)}`
          : pt.period.label;

        const overageCostStr = pt.overageCost !== null
          ? `<div>Overage €: <strong>${escapeHtml(formatCurrency(pt.overageCost, pt.currency))}</strong></div>`
          : '';

        tooltip.innerHTML = `
          <div style="font-weight:700; margin-bottom:3px; color:#93c5fd;">${escapeHtml(s.meta.name)}</div>
          <div style="font-size:11px; color:#cbd5e1; margin-bottom:4px;">${escapeHtml(dateRange)} (idx ${pt.period.index})</div>
          <div>Usage Qty: <strong>${escapeHtml(formatNumber(pt.usageQty))}</strong> ${escapeHtml(s.meta.unitOfMeasureType || '')}</div>
          <div>Prepay Qty: ${escapeHtml(formatNumber(pt.prepayQty))}</div>
          <div>Overage Qty: <strong>${escapeHtml(formatNumber(pt.overageQty))}</strong></div>
          ${overageCostStr}
        `;
        tooltip.classList.remove('hidden');

        const rect = chartWrap.getBoundingClientRect();
        const ptRect = ev.target.getBoundingClientRect();
        const left = Math.min(rect.width - 260, Math.max(8, ptRect.left - rect.left + 12));
        const top = Math.max(8, ptRect.top - rect.top - 12);
        tooltip.style.left = `${left}px`;
        tooltip.style.top = `${top}px`;
      });

      circle.addEventListener('mouseleave', () => {
        tooltip.classList.add('hidden');
      });
    });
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
        <th>Item (Nome / Part Number)</th>
        <th>Unità</th>
        ${periodHeaders}
        <th class="num-col">Variazione</th>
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
          ? ` <span class="overage-badge" title="Overage: ${escapeHtml(formatNumber(pt.overageQty))}">OV</span>`
          : '';
        return `
          <td class="num-col">
            <div><strong>${escapeHtml(formatNumber(pt.usageQty))}</strong>${ovMark}</div>
            <div class="trend-cell-prepay">Prepay: ${escapeHtml(formatNumber(pt.prepayQty))}</div>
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
    downloadBlob(csvContent, 'text/csv;charset=utf-8;', `trustee_billing_trend_${state.selectedTrustorId}.csv`);
  }

  // =========================================================================
  // MODAL DETTAGLIO JSON & EXPORT CSV/JSON
  // =========================================================================
  function openJsonModal(title, payload) {
    state.modalJsonPayload = payload;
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
      'PrepayPrice',
      'OveragePrice',
      'OverageCost',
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
  // EVENT LISTENERS
  // =========================================================================
  function bindEvents() {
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
      showAlert('Impostazioni salvate.', 'success');
    });

    $('resetSettingsBtn').addEventListener('click', () => {
      gcAuth.setConfig({ region: DEFAULT_REGION, clientId: DEFAULT_CLIENT_ID, scope: '' });
      syncSettingsUI();
      showAlert('Impostazioni ripristinate ai valori predefiniti.', 'info');
    });

    $('copyRedirectBtn').addEventListener('click', () => {
      copyToClipboard($('cfgRedirectUri').value, 'Redirect URI');
    });

    $('authSignInBtn').addEventListener('click', startLogin);
    $('loginHeaderBtn').addEventListener('click', startLogin);
    $('logoutBtn').addEventListener('click', doLogout);

    $('reloadTrustorsBtn').addEventListener('click', loadTrustors);

    $('trustorSelect').addEventListener('change', () => {
      const val = $('trustorSelect').value;
      if (val) {
        $('trustorOrgIdInput').value = val;
      }
    });

    $('trustorOrgIdInput').addEventListener('input', () => {
      syncTrustorDropdownSelection($('trustorOrgIdInput').value.trim());
    });

    $('copyTrustorIdBtn').addEventListener('click', () => {
      copyToClipboard($('trustorOrgIdInput').value.trim(), 'trustorOrgId');
    });

    $('billingPeriodSelect').addEventListener('change', () => {
      const isCustom = $('billingPeriodSelect').value === 'CUSTOM';
      $('customPeriodInput').classList.toggle('hidden', !isCustom);
      if (isCustom) $('customPeriodInput').focus();
    });

    $('billingQueryForm').addEventListener('submit', handleBillingSubmit);

    $('prevPeriodBtn').addEventListener('click', () => shiftBillingPeriod(1));
    $('nextPeriodBtn').addEventListener('click', () => shiftBillingPeriod(-1));
    $('viewRawJsonBtn').addEventListener('click', () => {
      if (state.overview) {
        openJsonModal(`TrusteeBillingOverview · ${state.selectedTrustorId}`, state.overview);
      }
    });

    $('toggleProductsBtn').addEventListener('click', () => {
      state.productsExpanded = !state.productsExpanded;
      $('enabledProductsList').classList.toggle('hidden', !state.productsExpanded);
      $('toggleProductsBtn').textContent = state.productsExpanded ? 'Nascondi elenco' : 'Mostra elenco';
      $('toggleProductsBtn').setAttribute('aria-expanded', String(state.productsExpanded));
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
        }
      });
      updateSelectedItemsUI();
      renderUsageTable(state.filteredUsages);
    });

    $('clearSelectedItemsBtn').addEventListener('click', () => {
      state.selectedItemKeys.clear();
      state.selectedItemsMeta.clear();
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
    $('showPrepayInChartCheck').addEventListener('change', renderTrendVisuals);

    $('filterTextInput').addEventListener('input', applyUsageFiltersAndRender);
    $('filterGroupSelect').addEventListener('change', applyUsageFiltersAndRender);
    $('filterUnitSelect').addEventListener('change', applyUsageFiltersAndRender);
    $('filterOnlyActiveCheck').addEventListener('change', applyUsageFiltersAndRender);
    $('filterOnlyOverageCheck').addEventListener('change', applyUsageFiltersAndRender);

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

    $('exportCsvBtn').addEventListener('click', exportCsv);
    $('exportJsonBtn').addEventListener('click', exportJson);

    $('copyModalJsonBtn').addEventListener('click', () => {
      if (state.modalJsonPayload !== null) {
        copyToClipboard(JSON.stringify(state.modalJsonPayload, null, 2), 'Payload JSON');
      }
    });
    $('closeDetailModalBtn').addEventListener('click', () => $('detailModal').classList.add('hidden'));
    $('detailModal').addEventListener('click', (e) => {
      if (e.target === $('detailModal')) $('detailModal').classList.add('hidden');
    });
  }

  window.addEventListener('load', initApp);
})();
