/**
 * Genesys Cloud Clients Billing Explorer - API Adapter Layer
 *
 * Isola le chiamate API e la normalizzazione dei payload rispetto alla UI (app.js).
 * Nota di dominio: i costi esposti dall'API Partner Billing sono costi al PARTNER,
 * non i costi fatturati al cliente finale (che dipendono dal contratto commerciale).
 *
 * Provider attivi:
 * - 'legacy-partner-billing' (default): usa
 *   - GET /api/v2/orgauthorization/trustors
 *   - GET /api/v2/billing/trusteebillingoverview/{trustorOrgId}?billingPeriodIndex={n}
 *
 * Estendibilità futura:
 * - Registrare un nuovo provider (es. 'unified-contract-billing') in PROVIDERS
 *   implementando i metodi: listClients() e getBillingOverview(clientId, periodIndex).
 */
(function (global) {
  'use strict';

  function buildError(status, message, payload, correlationId) {
    const err = new Error(`HTTP ${status}: ${message}`);
    err.status = status;
    err.payload = payload || null;
    if (correlationId) err.correlationId = correlationId;
    return err;
  }

  function createLegacyPartnerBillingProvider(fetchJson) {
    async function listClients({ pageSize = 100, maxPages = 10 } = {}) {
      const collected = [];
      let pageNumber = 1;
      let pageCount = 1;

      while (pageNumber <= pageCount && pageNumber <= maxPages) {
        const data = await fetchJson(
          `/api/v2/orgauthorization/trustors?pageSize=${encodeURIComponent(pageSize)}&pageNumber=${encodeURIComponent(pageNumber)}`
        );
        const entities = Array.isArray(data?.entities) ? data.entities : [];
        entities.forEach((item) => {
          const orgId = item?.organization?.id || item?.id;
          const orgName = item?.organization?.name || item?.name || orgId;
          if (orgId) {
            collected.push({
              id: orgId,
              name: orgName,
              enabled: item?.enabled,
              raw: item
            });
          }
        });
        pageCount = Number(data?.pageCount) || 1;
        pageNumber += 1;
        if (entities.length === 0) break;
      }

      const byId = new Map();
      collected.forEach((client) => {
        if (!byId.has(client.id)) byId.set(client.id, client);
      });

      return Array.from(byId.values()).sort((a, b) => a.name.localeCompare(b.name, 'it'));
    }

    function normalizeOverviewPayload(raw) {
      const src = raw && typeof raw === 'object' ? raw : {};
      const startDate = src.billingPeriodStartDate || src.startDate || '';
      const endDate = src.billingPeriodEndDate || src.endDate || '';
      const usages = Array.isArray(src.usages) ? src.usages : [];

      return {
        ...src,
        billingPeriodStartDate: startDate,
        billingPeriodEndDate: endDate,
        usages
      };
    }

    async function getBillingOverview(clientId, periodIndex = '') {
      const hasPeriod = periodIndex !== '' && periodIndex !== null && periodIndex !== undefined;
      const query = hasPeriod ? `?billingPeriodIndex=${encodeURIComponent(periodIndex)}` : '';
      const endpoint = `/api/v2/billing/trusteebillingoverview/${encodeURIComponent(clientId)}${query}`;
      const raw = await fetchJson(endpoint);
      const overview = normalizeOverviewPayload(raw);

      return {
        provider: 'legacy-partner-billing',
        costScope: 'partner',
        endpoint,
        overview,
        raw: raw || {}
      };
    }

    return {
      name: 'legacy-partner-billing',
      costScope: 'partner',
      isLegacy: true,
      listClients,
      getBillingOverview
    };
  }

  /**
   * Registro provider disponibili.
   * Per migrare in futuro alle nuove API Contract & Billing di Genesys Cloud,
   * aggiungere qui il nuovo factory con la stessa interfaccia (listClients, getBillingOverview).
   */
  const PROVIDERS = {
    'legacy-partner-billing': createLegacyPartnerBillingProvider
  };

  function createAdapter(gcAuth, options = {}) {
    if (!gcAuth || typeof gcAuth.apiFetch !== 'function') {
      throw new Error('GCBillingAdapter richiede un client gcAuth valido con metodo apiFetch().');
    }

    const providerKey = options.provider && PROVIDERS[options.provider]
      ? options.provider
      : 'legacy-partner-billing';

    async function fetchJson(path, fetchOptions = {}) {
      const res = await gcAuth.apiFetch(path, fetchOptions);
      const correlationId = res.headers?.get?.('ININ-Correlation-Id') || '';
      const text = await res.text();
      let json = null;
      try {
        json = text ? JSON.parse(text) : null;
      } catch {
        json = null;
      }
      if (!res.ok) {
        const apiMsg = json?.message || json?.error_description || json?.error || text || res.statusText;
        throw buildError(res.status, apiMsg, json, correlationId);
      }
      return json;
    }

    const provider = PROVIDERS[providerKey](fetchJson);

    async function getCurrentContext() {
      const [me, org] = await Promise.all([
        fetchJson('/api/v2/users/me'),
        fetchJson('/api/v2/organizations/me').catch(() => null)
      ]);
      return { me, org };
    }

    return {
      providerName: provider.name,
      costScope: provider.costScope,
      isLegacy: Boolean(provider.isLegacy),
      getCurrentContext,
      listClients: (params) => provider.listClients(params),
      getBillingOverview: (clientId, periodIndex) => provider.getBillingOverview(clientId, periodIndex),
      fetchJson
    };
  }

  global.GCBillingAdapter = {
    createAdapter,
    listProviders: () => Object.keys(PROVIDERS)
  };
})(window);
