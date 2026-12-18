# Genesys Cloud Trustee Billing Explorer

Applicazione web single-page per consultare il riepilogo di fatturazione e i dettagli di consumo (`usages`) di un'organizzazione Trustor gestita su Genesys Cloud tramite `GET /api/v2/billing/trusteebillingoverview/{trustorOrgId}`.

## Flusso in 4 Step

1. **Step 1 — Seleziona Trustor & Periodo**: carica automaticamente l'elenco delle organizzazioni gestite tramite `GET /api/v2/orgauthorization/trustors` con filtro rapido testuale, chip degli **ultimi Trustor consultati** in `localStorage`, supporto all'inserimento diretto del GUID `trustorOrgId` e selezione di `billingPeriodIndex`.
2. **Step 2 — Riepilogo Billing**: richiama `GET /api/v2/billing/trusteebillingoverview/{trustorOrgId}`, aggiorna automaticamente l'URL condivisibile (`history.replaceState` + pulsante **Copia Link**) e mostra metadati contratto/periodo, stato, lista espandibile dei prodotti abilitati (`enabledProducts`, nascosta di default), KPI significativi, **riepilogo Overage € per `grouping`** e navigazione tra periodi adiacenti.
3. **Step 3 — Dettaglio Consumi & Export**: tabella interattiva dell'array `usages` con colonna **Overage €** (`overageQuantity × overagePrice`), toggle **Stima fine mese (Run-Rate)** per i periodi in corso, ricerca testuale, filtri per `grouping` / `unitOfMeasureType`, selezione multi-item vincolata a **dati omogenei (stessa unità)**, salvataggio/caricamento **preferiti** in `localStorage`, ispezione JSON raw ed esportazione in **CSV** e **JSON**.
4. **Step 4 — Trend Consumi nel Tempo**: confronto su più `billingPeriodIndex` (preset 3/6/12 periodi o indici personalizzati) con **grafico interattivo Apache ECharts** (`./vendor/echarts.min.js`: vista *Linee / Barre*, metriche *Usage + Prepay*, *Overage Qty*, *Overage €*; scala *Assoluta* o *Base 100*; evidenziazione **Area Overage**; legenda interattiva; zoom/pan; tooltip multi-serie; download **SVG / PNG**), **tabella storica** ed export **CSV Trend**.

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
