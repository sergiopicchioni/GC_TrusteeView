# Genesys Cloud Trustee Billing Explorer

Applicazione web single-page per consultare il riepilogo di fatturazione e i dettagli di consumo (`usages`) di un'organizzazione Trustor gestita su Genesys Cloud tramite `GET /api/v2/billing/trusteebillingoverview/{trustorOrgId}`.

## Flusso in 4 Step

1. **Step 1 — Seleziona Trustor & Periodo**: carica automaticamente l'elenco delle organizzazioni gestite tramite `GET /api/v2/orgauthorization/trustors` (con supporto anche all'inserimento diretto del GUID `trustorOrgId`) e consente di scegliere il parametro opzionale `billingPeriodIndex` (`0` periodo corrente, `1` periodo precedente, ecc.).
2. **Step 2 — Riepilogo Billing**: richiama `GET /api/v2/billing/trusteebillingoverview/{trustorOrgId}` e mostra i metadati di contratto/periodo, lo stato, la lista espandibile dei prodotti abilitati (`enabledProducts`, nascosta di default), i KPI significativi (voci totali, voci con consumo, voci in overage e totale overage stimato) e i pulsanti di navigazione tra periodi adiacenti.
3. **Step 3 — Dettaglio Consumi & Export**: tabella interattiva dell'array `usages` con colonna **Overage €** (`overageQuantity × overagePrice`), ricerca testuale, filtri per `grouping` / `unitOfMeasureType`, filtri rapidi per consumo attivo e overage, ordinamento per colonna, ispezione JSON raw ed esportazione in **CSV** e **JSON**.
4. **Step 4 — Trend Consumi nel Tempo**: selezione di uno o più item dalla tabella e confronto di `usageQuantity` e `prepayQuantity` su più `billingPeriodIndex` (preset 3/6/12 periodi o indici personalizzati), con **grafico multi-linea interattivo SVG** (linea continua per Usage, tratteggiata per Prepay), **tabella storica con variazione %** ed export **CSV Trend**.

## Autenticazione e Configurazione

Utilizza `./shared/gc-auth.js` (OAuth 2.0 Authorization Code with PKCE) e `./shared/gc-theme.css`, coerenti con gli altri progetti della suite (`GC_AuditView`, `GDPR`, `Notification`, `DBManager`).

**Nessun Client ID o dato sensibile è salvato nel repository.** Il `clientId` va passato in querystring (oppure inserito manualmente nel pannello **Impostazioni** del browser):

```text
https://sergiopicchioni.github.io/GC_TrusteeView/?clientId=<OAUTH_CLIENT_ID>&region=mypurecloud.ie
```

Parametri URL supportati:
- `clientId` (oppure `client_id`)
- `region` (oppure `environment` / `env` / `pcEnvironment`, default `mypurecloud.ie`)
- `scope` (opzionale)
- `trustorOrgId` (opzionale, pre-compila ed esegue subito la query dopo il login)
- `billingPeriodIndex` (opzionale)

Permessi Genesys Cloud minimi consigliati:
- `billing:trusteeBillingOverview:view` (lettura del riepilogo billing del trustor)
- `orgauthorization:trustor:view` (opzionale, per elencare automaticamente i trustor disponibili)
- `organization:organization:view` (opzionale, per mostrare il nome dell'organizzazione corrente nella topbar)

> **Nota API**: l'endpoint `/api/v2/billing/trusteebillingoverview/{trustorOrgId}` fa parte delle API Partner Billing legacy di Genesys Cloud (in corso di transizione verso le nuove API unificate di Contract & Billing).
