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
    const steps = [$('stepper1'), $('stepper2'), $('stepper3')];
    steps.forEach((el, idx) => {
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
    state.overview = null;
    state.usages = [];
    state.filteredUsages = [];
    $('step2Card').classList.add('hidden');
    $('step3Card').classList.add('hidden');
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

    state.selectedTrustorId = trustorOrgId;
    state.billingPeriodIndex = periodIndex;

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

      renderOverviewCard();
      populateUsageFilterOptions();
      applyUsageFiltersAndRender();

      $('step2Card').classList.remove('hidden');
      $('step3Card').classList.remove('hidden');
      updateStepper(3);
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

    // Enabled products
    const products = Array.isArray(ov.enabledProducts) ? ov.enabledProducts : [];
    const productsWrap = $('enabledProductsWrap');
    const productsList = $('enabledProductsList');
    if (products.length > 0) {
      productsWrap.classList.remove('hidden');
      productsList.innerHTML = '';
      products.forEach((p) => {
        const chip = document.createElement('span');
        chip.className = 'product-chip';
        chip.textContent = typeof p === 'string' ? p : (p?.name || JSON.stringify(p));
        productsList.appendChild(chip);
      });
    } else {
      productsWrap.classList.add('hidden');
      productsList.innerHTML = '';
    }

    // KPI calcolo sui consumi
    const usages = state.usages;
    let activeCount = 0;
    let overageCount = 0;
    let sumUsage = 0;
    let sumPrepay = 0;
    let sumOverage = 0;

    usages.forEach((u) => {
      const usageQty = Number(u.usageQuantity) || 0;
      const prepayQty = Number(u.prepayQuantity) || 0;
      const overageQty = getEffectiveOverageQty(u);

      if (usageQty > 0) activeCount += 1;
      if (overageQty > 0) overageCount += 1;
      sumUsage += usageQty;
      sumPrepay += prepayQty;
      sumOverage += overageQty;
    });

    $('kpiTotalItems').textContent = formatNumber(usages.length);
    $('kpiActiveItems').textContent = formatNumber(activeCount);
    $('kpiOverageItems').textContent = formatNumber(overageCount);
    $('kpiSumUsage').textContent = formatNumber(sumUsage);
    $('kpiSumPrepay').textContent = formatNumber(sumPrepay);
    $('kpiSumOverage').textContent = formatNumber(sumOverage);

    $('kpiOverageCard').classList.toggle('kpi-alert', overageCount > 0);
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
      let va = key === 'overageQuantity' ? getEffectiveOverageQty(a) : a[key];
      let vb = key === 'overageQuantity' ? getEffectiveOverageQty(b) : b[key];

      const numKeys = ['prepayQuantity', 'usageQuantity', 'overageQuantity'];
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
      const prepayQty = Number(item.prepayQuantity) || 0;
      const usageQty = Number(item.usageQuantity) || 0;
      const overageQty = getEffectiveOverageQty(item);
      const isComputedOverage = item.overageQuantity === undefined && overageQty > 0;

      if (overageQty > 0) {
        tr.classList.add('row-overage');
      }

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

      tr.innerHTML = `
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
        <td class="num-col"><span class="helper-text">${escapeHtml(priceParts.join(' · ') || '—')}</span></td>
        <td style="text-align: right;">
          <button type="button" class="gc-btn gc-btn-secondary btn-xs">JSON</button>
        </td>
      `;
      tr.querySelector('button').addEventListener('click', () => {
        openJsonModal(`Voce Usage · ${item.name || item.partNumber || ''}`, item);
      });
      tbody.appendChild(tr);
    });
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
          state.sortDir = ['prepayQuantity', 'usageQuantity', 'overageQuantity'].includes(key) ? 'desc' : 'asc';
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
