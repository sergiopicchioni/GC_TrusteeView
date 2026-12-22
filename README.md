# Genesys Cloud Clients Billing Explorer

Applicazione web statica single-page per consultare il riepilogo di fatturazione e i consumi dei **Clienti** gestiti su Genesys Cloud, con grafici interattivi, reportistica stampabile per il cliente ed export Excel multi-foglio.

> **Importante — Costi al Partner vs Costi al Cliente**: gli importi economici esposti dalle API rappresentano **costi al partner** e **non** i costi fatturati al cliente finale (che dipendono dal contratto commerciale).
> Per questo motivo l'interfaccia etichetta esplicitamente gli importi come `(Partner)`, mentre la funzione **Stampa / PDF Cliente** esclude **tutti** i dati economici e riporta esclusivamente le quantità di consumo.

## Flusso in 4 Step

1. **Step 1 — Seleziona Cliente e Periodo**: carica l'elenco dei Clienti disponibili tramite l'adattatore API (`billing-adapter.js`) con filtro rapido testuale, chip degli **ultimi Clienti consultati** in `localStorage` e selezione del periodo (corrente, precedenti o indice personalizzato). La scelta avviene esclusivamente da elenco.
2. **Step 2 — Riepilogo Billing Overview**: mostra metadati contratto/periodo, stato, lista espandibile dei **Prodotti Abilitati** (nascosta di default), KPI (con indicazione esplicita del **Totale Overage Stimato (Partner)**), **Riepilogo Costi Overage (Partner)** per categoria (nascosto di default), **Copia Link** diretto (sincronizzato con `history.replaceState`), **Stampa / PDF Cliente** (senza costi al partner) e **Vedi JSON Raw**.
3. **Step 3 — Dettaglio Consumi & Export**: tabella interattiva con filtro **Solo usage > 0** attivo di default, colonna **Overage € (Partner)**, toggle **Stima fine mese (Run-Rate)** sui periodi in corso, selezione multi-item anche su **unità di misura differenti**, salvataggio **preferiti** in `localStorage` ed export in **Excel (`.xlsx` multi-foglio)**, **CSV** e **JSON**.
4. **Step 4 — Trend Consumi nel Tempo**: confronto su più periodi (preset 3/6/12 o periodi aggiuntivi) con **un grafico interattivo Apache ECharts 5.6.0 per ciascuna unità di misura selezionata** (vista *Linee / Barre*, metriche *Usage Qty (+ Prepay)*, *Overage Qty*, *Overage € (Partner)*, scala *Assoluta* o *Base 100*, evidenziazione **Area Overage**, legenda interattiva, zoom/pan, tooltip multi-serie, download **SVG / PNG** per singolo grafico), **tabella storica** ed export **CSV Trend**.

## Funzionalità Trasversali

- **Confronto Multi-Cliente (Tab `Confronto Multi-Cliente`)**: seleziona più Clienti (con filtro, *Tutti/Nessuno/Recenti* e **gruppi di clienti salvati** in `localStorage`) e più periodi (`0` .. `-12`) per analizzare in parallelo **Licenze CX** (riconoscimento automatico di `CX 1 / CX 2 / CX 3`, `Named` e `Concurrent`), **Voice & Minuti**, **AI, Bot & Copilot**, **WEM / Workforce & Quality**, **Storage & Recording** o una ricerca personalizzata. Mostra una griglia compatta (3–4 card per riga) ordinabile per **criticità / overage**, variazione % o nome, con pop-up ingrandito al clic, passaggio diretto al dettaglio del singolo Cliente, **Stampa / PDF Portfolio** (senza costi al partner) ed export Excel `.xlsx`.
- **Stampa / PDF per il Cliente**: impaginazione A4 dedicata (`@media print`, sempre in tema chiaro) che esclude topbar, controlli, prezzi, minimo mensile e costi al partner; include unicamente KPI quantitativi, tabella consumi, eventuale stima Run-Rate in quantità e grafico PNG ad alta risoluzione (se sul grafico era selezionata la metrica economica, viene rigenerato automaticamente con `Usage Qty (+ Prepay)`).
- **Export Excel `.xlsx` multi-foglio**: generato interamente lato browser con **SheetJS 0.20.3** locale (`./vendor/xlsx.full.min.js`), composto da:
  - **Riepilogo**: metadati, avvertenza sui costi al partner, KPI e riepilogo categorie.
  - **Dettaglio Consumi**: valori numerici nativi, prezzi/costi al partner e colonne Run-Rate (se attive).
  - **Trend Storico**: matrice multi-periodo con variazioni (quando caricato nello Step 4).
- **Localizzazione IT / EN**: interfaccia, formattazione date/numeri/valute, grafici ECharts, report PDF per il cliente ed export Excel `.xlsx` completamente localizzati in **italiano** e **inglese**. La lingua predefinita viene rilevata automaticamente dal browser (`navigator.languages` / `navigator.language`: `it*` → Italiano, altrimenti Inglese), con selettore manuale `IT / EN` nella topbar persistito in `localStorage`.
- **Tema scuro / chiaro**: toggle nella topbar con persistenza in `localStorage`, rilevamento iniziale da `prefers-color-scheme` e adattamento automatico di Apache ECharts e degli export SVG/PNG.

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
- `lang` (opzionale: `it` o `en`, sovrascrive la lingua rilevata dal browser)
- `trustorOrgId` (opzionale, preseleziona il Cliente e carica i dati dopo il login)
- `billingPeriodIndex` (opzionale)

Permessi Genesys Cloud minimi consigliati:
- `billing:trusteeBillingOverview:view` (lettura riepilogo billing del cliente)
- `authorization:orgTrustor:view` (elencare i Clienti associati; il ruolo deve essere assegnato su `Home` / *All Divisions*)
- `organization:organization:view` (opzionale, mostra il nome organizzazione nella topbar)

## Struttura del Progetto

```text
.
├── index.html                 # Markup principale, CSP, container stampa PDF Cliente
├── style.css                  # Tema chiaro/scuro e layout @media print A4
├── i18n.js                    # Dizionari IT/EN, rilevamento lingua browser e binding DOM
├── app.js                     # Logica UI, filtri, Run-Rate, ECharts, PDF Cliente, export XLSX/CSV/JSON
├── billing-adapter.js         # Layer adattatore API (isola chiamate e normalizzazione payload)
├── shared/
│   ├── gc-auth.js             # Helper OAuth 2.0 PKCE condiviso
│   └── gc-theme.css           # Palette condivisa della suite
└── vendor/
    ├── echarts.min.js         # Apache ECharts 5.6.0 locale (CSP-safe)
    └── xlsx.full.min.js       # SheetJS 0.20.3 locale (CSP-safe)
```

## Architettura `billing-adapter.js`

Tutte le chiamate alle API Genesys Cloud sono isolate in [`billing-adapter.js`](billing-adapter.js) tramite un registro di provider (`PROVIDERS`):
- **`legacy-partner-billing`** (attivo): utilizza `GET /api/v2/orgauthorization/trustors` e `GET /api/v2/billing/trusteebillingoverview/{trustorOrgId}` (incluso header `ININ-Correlation-Id` negli errori).
- **Migrazione futura**: poiché l'endpoint Partner Billing legacy è in transizione verso le nuove API unificate **Contract & Billing** di Genesys Cloud, sarà sufficiente registrare un nuovo provider in `PROVIDERS` con la stessa interfaccia (`listClients`, `getBillingOverview`) senza modificare `app.js`.
