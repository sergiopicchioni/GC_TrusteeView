/**
 * Genesys Cloud Clients Billing Explorer - Localization (IT / EN)
 * Default ricavato automaticamente dalla lingua del browser (navigator.languages / navigator.language).
 * Supporta override da querystring (?lang=en|it) e persistenza in localStorage.
 */
(function (global) {
  'use strict';

  const LANG_STORAGE_KEY = 'gc_trusteebilling_lang_v1';

  const MESSAGES = {
    it: {
      // Document & Topbar
      pageTitle: 'Genesys Cloud Clients Billing Explorer',
      brandTitle: 'Genesys Cloud Clients Billing Explorer',
      brandSubtitle: 'Consultazione riepilogo fatturazione e dettaglio consumi dei Clienti',
      langToggleTitle: 'Seleziona lingua',
      themeDark: 'Tema scuro',
      themeLight: 'Tema chiaro',
      themeToggleTitle: 'Attiva/disattiva tema scuro',
      settingsBtn: 'Impostazioni',
      settingsBtnTitle: 'Configura Region, Client ID e Scope',
      loginBtn: 'Accedi',
      logoutBtn: 'Disconnetti',
      logoutBtnTitle: 'Cancella il token di sessione locale',
      authOnline: 'Autenticato',
      authOffline: 'Non autenticato',
      pillRegion: 'Region: {region}',
      pillUser: 'Utente: {user}',
      pillOrg: 'Org: {org}',
      pillClientsLoading: 'Clienti: caricamento...',
      pillClientsCount: 'Clienti: {count}',
      pillClientsUnavailable: 'Clienti: non disponibile',

      // Settings Drawer
      settingsTitle: 'Impostazioni Connessione Genesys Cloud (OAuth 2.0 PKCE)',
      closeBtn: 'Chiudi',
      settingsRegion: 'Region',
      settingsClientId: 'OAuth Client ID (PKCE)',
      settingsScope: 'OAuth Scope (opzionale)',
      settingsRedirect: 'Redirect URI (sola lettura)',
      copyBtn: 'Copia',
      saveSettingsBtn: 'Salva impostazioni',
      resetSettingsBtn: 'Ripristina default',
      settingsSaved: 'Impostazioni salvate.',
      settingsReset: 'Impostazioni ripristinate ai valori predefiniti.',

      // Auth Card
      authTitle: 'Autenticazione Genesys Cloud richiesta',
      authSubtitle: 'Accedi con il tuo account Clients Genesys Cloud per selezionare un Cliente e consultare il riepilogo fatturazione e i consumi.',
      authSignInBtn: 'Accedi con Genesys Cloud',
      authConfigBtn: 'Configura Client / Region',
      authNotConfigured: 'Non configurato',
      authHintHtml: 'Passa il Client ID via querystring: <code>?clientId=&lt;OAUTH_CLIENT_ID&gt;&amp;region=mypurecloud.ie</code> (nessun segreto salvato nel codice).',
      authMissingClientId: 'Inserisci un OAuth Client ID PKCE valido nelle impostazioni prima di accedere.',
      authErrorLogin: 'Errore login OAuth: {msg}',
      authErrorCallback: 'Errore callback OAuth: {msg}',
      authErrorAuth: 'Errore autenticazione OAuth: {msg}',
      authLoggedOut: 'Sessione disconnessa.',
      authProfileError: 'Connesso, ma impossibile leggere profilo utente: {msg}',

      // Stepper
      stepperAria: 'Flusso consultazione Clients Billing',
      step1Name: 'Seleziona Cliente',
      step1Desc: 'Cliente e periodo',
      step2Name: 'Riepilogo Billing',
      step2Desc: 'Contratto, stato e prodotti',
      step3Name: 'Dettaglio Consumi',
      step3Desc: 'Consumi, filtri ed export',
      step4Name: 'Trend nel Tempo',
      step4Desc: 'Confronto multi-periodo',

      // Step 1
      step1Title: 'Seleziona Cliente e Periodo',
      reloadClientsBtn: 'Ricarica lista Clienti',
      clientLabel: 'Cliente',
      clientFilterPlaceholder: 'Filtra cliente per nome...',
      clientsLoadingOption: 'Caricamento clienti...',
      clientsLoadingFullOption: 'Caricamento clienti in corso...',
      clientsNoneOption: 'Nessun cliente trovato',
      clientsUnavailableOption: 'Lista clienti non disponibile',
      clientsNoMatchOption: 'Nessun cliente corrisponde a "{term}"',
      clientsSelectPrompt: '— Seleziona Cliente ({visible}/{total}) —',
      clientDisabledSuffix: ' [disabilitato]',
      periodLabel: 'Periodo',
      periodDefault: 'Default (non specificato)',
      period0: '0 — Periodo corrente',
      period1: '1 — Periodo precedente (-1)',
      period2: '2 — 2 cicli fa (-2)',
      period3: '3 — 3 cicli fa (-3)',
      periodCustom: 'Indice personalizzato...',
      periodCustomPlaceholder: 'Es. 4',
      fetchBtn: 'Recupera Billing Overview',
      loadingBtn: 'Caricamento...',
      step1Helper: 'Seleziona un cliente dall\'elenco e scegli il periodo da consultare.',
      noClientsAvailable: 'Nessun cliente disponibile per questo account.',
      clientsForbidden: 'Permessi insufficienti per visualizzare l\'elenco dei Clienti.',
      clientsLoadError: 'Impossibile caricare la lista Clienti ({msg}).',
      recentsLabel: 'Recenti:',
      removeRecentTitle: 'Rimuovi dai recenti',
      removeBtnAria: 'Rimuovi',
      alertSelectClient: 'Seleziona un Cliente dall\'elenco.',
      alertInvalidPeriod: 'Il periodo personalizzato deve essere un numero intero >= 0.',
      errFetchGeneric: 'Errore durante il recupero dei dati: {msg}',
      errFetch403: 'Accesso negato (403). Verifica i permessi di fatturazione per questo Cliente.',
      errFetch404: 'Dati non trovati (404) per il Cliente e il periodo selezionati.',

      // Step 2
      step2Title: 'Riepilogo Billing Overview',
      prevPeriodBtn: '← Periodo Prec.',
      prevPeriodTitle: 'Periodo precedente',
      nextPeriodBtn: 'Periodo Succ. →',
      nextPeriodTitle: 'Periodo successivo',
      printClientPdfBtn: 'Stampa / PDF Cliente',
      printClientPdfTitle: 'Stampa o salva PDF dei consumi per il cliente (esclude tutti i costi al partner)',
      copyShareLinkBtn: 'Copia Link',
      copyShareLinkTitle: 'Copia link diretto a questo Cliente e periodo',
      viewRawJsonBtn: 'Vedi JSON Raw',
      overviewAccountLabel: 'Cliente / Account',
      overviewPeriodRange: 'Periodo: {start} → {end}',
      overviewPeriodFallback: 'Periodo selezionato',
      metaSummaryId: 'ID Riepilogo',
      metaClientId: 'ID Cliente',
      metaAccountName: 'Nome / Account',
      metaSubType: 'Tipo Sottoscrizione',
      metaCurrency: 'Valuta',
      metaMinMonthlyPartner: 'Minimo Mensile (Partner)',
      metaPeriodStart: 'Inizio Periodo',
      metaPeriodEnd: 'Fine Periodo',
      metaContractStart: 'Contract Effective Date',
      metaContractAmend: 'Contract Amendment Date',
      metaContractEnd: 'Contract End Date',
      metaRampPeriod: 'Ramp Period',
      yes: 'Sì',
      no: 'No',
      enabledProductsTitle: 'Prodotti Abilitati',
      showListBtn: 'Mostra elenco',
      hideListBtn: 'Nascondi elenco',
      kpiTotalItems: 'Voci Usage Totali',
      kpiActiveItems: 'Voci con Consumo (> 0)',
      kpiOverageItems: 'Voci in Overage',
      kpiTotalOveragePartner: 'Totale Overage Stimato (Partner)',
      partnerCostNoteHtml: 'Nota: gli importi economici mostrati in questa vista sono <strong>costi al partner</strong> e non i costi fatturati al cliente finale (che dipendono dal contratto). Il report <strong>Stampa / PDF Cliente</strong> include esclusivamente le quantità di consumo.',
      groupingSummaryTitle: 'Riepilogo Costi Overage (Partner)',
      showSummaryBtn: 'Mostra riepilogo',
      hideSummaryBtn: 'Nascondi riepilogo',
      grpColCategory: 'Categoria',
      grpColTotal: 'Voci Totali',
      grpColActive: 'Con Consumo',
      grpColOverage: 'In Overage',
      grpColSubtotal: 'Subtotale Overage € (Partner)',
      noCategory: '(Senza categoria)',

      // Step 3
      step3Title: 'Dettaglio Consumi',
      countItems: '{shown} di {total} voci',
      countItemsShort: '{count} voci',
      exportXlsxBtn: 'Esporta Excel (.xlsx)',
      exportXlsxTitle: 'Esporta workbook Excel multi-foglio (include i costi al partner)',
      exportCsvBtn: 'Esporta CSV',
      exportJsonBtn: 'Esporta JSON',
      filterSearchPlaceholder: 'Filtra per nome prodotto, codice, categoria, note...',
      filterAllGroups: 'Tutti i gruppi',
      filterAllUnits: 'Tutte le unità',
      filterOnlyActive: 'Solo usage > 0',
      filterOnlyOverage: 'Solo overage > 0',
      runRateLabel: 'Stima fine mese (Run-Rate)',
      runRateDayProgress: 'Giorno {elapsed}/{total} ({pct}%)',
      runRateNoDates: 'Date periodo non disponibili',
      runRateEnded: 'Periodo già concluso',
      runRateNotStarted: 'Periodo non ancora iniziato',
      runRateEstSuffix: '{val} stim. (partner)',
      runRateRiskBadge: 'Rischio sforamento',
      selectedCountOne: '1 item selezionato',
      selectedCountMany: '{count} item selezionati',
      selectedUnitBadge: 'Unità: {unit}',
      selectedUnitsMany: '{count} unità: {units}',
      selectionRuleHint: 'Seleziona uno o più item: verrà generato un grafico separato per ogni unità di misura',
      savePresetBtn: 'Salva preferiti',
      clearSelectedBtn: 'Deseleziona tutti',
      goToTrendBtn: 'Analizza Trend nel Tempo ↓',
      savedPresetsLabel: 'Preferiti salvati:',
      deletePresetTitle: 'Elimina preferito',
      selectAllTitle: 'Seleziona / deseleziona voci visibili',
      colProduct: 'Prodotto / Nome',
      colPartNumber: 'Part Number',
      colUnit: 'Unità',
      colPrepayQty: 'Prepay Qty',
      colUsageQty: 'Usage Qty',
      colOverageQty: 'Overage Qty',
      colOverageCostPartner: 'Overage € (Partner)',
      colOverageCostPartnerTitle: 'Costo al partner (overageQty × overagePrice)',
      colRunRate: 'Stima Fine Mese',
      colActions: 'Azioni',
      overageComputedTitle: 'Calcolato (usage - prepay)',
      overageContractTitle: 'Valore da contratto',
      overageCostTooltip: 'Costo al partner: {qty} × {price}',
      incompatibleUnitTitle: 'Unità "{unit}" diversa da "{active}" (consentita solo selezione omogenea)',
      selectItemAria: 'Seleziona {name}',
      emptyUsagesPeriod: 'Nessuna voce di consumo trovata per questo periodo.',
      emptyUsagesFiltered: 'Nessuna voce di consumo trovata con i filtri selezionati.',
      alertHomogeneousUnit: 'Selezione limitata a dati omogenei: l\'unità attiva è "{active}". Deseleziona prima gli altri item per selezionare "{unit}".',
      alertSelectAllPartial: 'Selezionati solo gli item con unità "{active}" ({skipped} esclusi perché di unità diversa).',
      promptPresetName: 'Nome del set di item preferito:',
      alertPresetSaved: 'Preferito "{name}" salvato.',
      unitFallback: '(n/d)',

      // Step 4
      step4Title: 'Trend Consumi nel Tempo',
      exportTrendCsvBtn: 'Esporta CSV Trend',
      trendSelectedItemsLabel: 'Item selezionati',
      trendSelectedEmpty: 'Seleziona uno o più item nella tabella dello Step 3.',
      removeItemTitle: 'Rimuovi item',
      trendPeriodsLabel: 'Periodi da confrontare',
      presetLast3: 'Ultimi 3',
      presetLast6: 'Ultimi 6',
      presetLast12: 'Ultimi 12',
      periodCurrentShort: '0 (Corr.)',
      periodFallbackLabel: 'Periodo {index}',
      customPeriodsPlaceholder: 'Periodi aggiuntivi opzionali (es. 12,13,14)',
      loadTrendBtn: 'Carica e Confronta Periodi',
      trendLoadingProgress: 'Caricamento periodo {current}/{total}...',
      trendLoadedCount: 'Caricati {count} periodi',
      trendUnavailable404: 'non disponibili (404): {list}',
      trendErrors: 'errori: {list}',
      trendNeedClient: 'Seleziona prima un Cliente nello Step 1.',
      trendNeedItem: 'Seleziona almeno un item dalla tabella dello Step 3 per analizzarne il trend.',
      trendNeedPeriod: 'Seleziona almeno un periodo da confrontare.',
      chartTitle: 'Andamento Grafico nel Tempo',
      chartUnitHeader: 'Andamento · {unit}',
      chartUnitItemsOne: '1 item',
      chartUnitItemsMany: '{count} item',
      chartTypeLabel: 'Tipo:',
      chartTypeLine: 'Linee',
      chartTypeBar: 'Barre',
      chartMetricLabel: 'Metrica:',
      metricUsagePrepay: 'Usage Qty (+ Prepay)',
      metricOverageQty: 'Overage Qty',
      metricOverageCost: 'Overage € (Partner)',
      chartScaleLabel: 'Scala:',
      scaleAbsolute: 'Assoluta',
      scaleBase100: 'Base 100 (Var. %)',
      togglePrepayLine: 'Linea Prepay',
      toggleOverageArea: 'Area Overage',
      exportSvgBtn: 'Scarica SVG',
      exportPngBtn: 'Scarica PNG',
      echartsMissing: 'Impossibile caricare il componente grafico.',
      chartHintLegend: 'Clicca una voce in legenda per mostrarla/nasconderla',
      chartHintZoom: 'Usa rotella o trascina per zoom',
      chartHintPrepay: 'Linea tratteggiata = Prepay',
      chartHintPrepayArea: 'Linea tratteggiata = Prepay · Rosso = Area Overage',
      tooltipIndex: 'Indice',
      tooltipOverageQty: 'Overage Qty',
      tooltipOveragePartner: 'Overage € (Partner)',
      tooltipUsage: 'Usage',
      tooltipPrepay: 'Prepay',
      tooltipPartnerCostBit: ' (Partner: {val})',
      trendTableTitle: 'Tabella Storica Usage Qty & Prepay Qty per Periodo',
      trendTableColItem: 'Item (Nome / Part Number)',
      trendTableColUnit: 'Unità',
      trendTableColDelta: 'Variazione',
      trendEmptyHtml: 'Seleziona almeno un item nello Step 3, scegli i periodi desiderati e clicca <strong>Carica e Confronta Periodi</strong>.',
      overageBadgeShort: 'OV',
      overageBadgeTitle: 'Overage: {qty}',

      // Modal & Clipboard
      modalDefaultTitle: 'Dettaglio JSON',
      modalItemTitle: 'Voce Usage · {name}',
      modalOverviewTitle: 'Riepilogo Fatturazione · {label}',
      modalCopyJsonBtn: 'Copia JSON',
      clipboardOk: '{label} copiato negli appunti.',
      clipboardErr: 'Impossibile copiare {label}.',
      clipboardUnavailable: 'Clipboard API non disponibile in questo contesto.',
      clipboardManualTitle: 'Copia {label}',
      clipboardManualHint: 'La copia automatica è bloccata dal browser o dall\'iframe (Permissions Policy). Premi Ctrl+C (o Cmd+C su Mac) per copiare il testo già selezionato:',
      labelShareLink: 'Link condivisibile',
      labelJsonPayload: 'Payload JSON',
      labelRedirectUri: 'Redirect URI',

      // Print / PDF Client Report
      printNeedData: 'Seleziona prima un Cliente e recupera i dati da stampare.',
      printTitle: 'Report Consumi Genesys Cloud',
      printClientPrefix: 'Cliente: {name}',
      printPeriodLabel: 'Periodo:',
      printStatusLabel: 'Stato:',
      printGeneratedLabel: 'Generato il:',
      printKpiTotal: 'Voci Totali',
      printKpiActive: 'Voci con Consumo (> 0)',
      printKpiOverage: 'Voci in Overage',
      printMetaStatus: 'Stato Periodo',
      printMetaSubType: 'Tipo Sottoscrizione',
      printMetaPeriodStart: 'Inizio Periodo',
      printMetaPeriodEnd: 'Fine Periodo',
      printMetaContractStart: 'Inizio Contratto',
      printMetaContractEnd: 'Scadenza Contratto',
      printMetaRamp: 'Ramp Period',
      printDetailTitle: 'Dettaglio Consumi ({shown} di {total} voci)',
      printRunRateHeader: 'Stima Fine Mese ({pct}%)',
      printNoRows: 'Nessuna voce di consumo corrisponde ai filtri selezionati.',
      printFiltersApplied: 'Filtri applicati: {list}.',
      printFilterActive: 'solo voci con usage > 0',
      printFilterOverage: 'solo voci in overage',
      printFilterGroup: 'categoria: {val}',
      printFilterUnit: 'unità: {val}',
      printFilterSearch: 'ricerca: "{val}"',
      printTrendTitle: 'Andamento Consumi nel Tempo',
      printChartUnitTitle: 'Grafico · Unità: {unit}',
      printChartMetricNote: 'Metrica visualizzata: {metric} · Esclusi importi economici.',
      printMetricBase100: 'Usage Qty (Indice Base 100)',
      printMetricUsagePrepay: 'Usage Qty e Prepay Qty',
      printTrendColItem: 'Prodotto / Voce',
      printFooterLeft: 'Genesys Cloud Clients Billing Explorer — Report consumi per il cliente',
      printFooterRight: 'Solo quantità rilevate: esclusi costi e importi commerciali',

      // Excel Export (.xlsx)
      xlsxMissing: 'Libreria Excel (.xlsx) non disponibile.',
      xlsxSheetSummary: 'Riepilogo',
      xlsxSheetDetail: 'Dettaglio Consumi',
      xlsxSheetTrend: 'Trend Storico',
      xlsxSummaryTitle: 'Genesys Cloud Clients Billing Explorer — Riepilogo',
      xlsxWarningLabel: 'AVVERTENZA',
      xlsxWarningText: 'I costi esposti dalle API rappresentano costi al PARTNER e non i costi al cliente finale (che dipendono dal contratto).',
      xlsxColField: 'Campo',
      xlsxColValue: 'Valore',
      xlsxClient: 'Cliente',
      xlsxClientId: 'ID Cliente',
      xlsxSummaryId: 'ID Riepilogo',
      xlsxStatus: 'Stato',
      xlsxStart: 'Inizio Periodo',
      xlsxEnd: 'Fine Periodo',
      xlsxSubType: 'Tipo Sottoscrizione',
      xlsxCurrency: 'Valuta',
      xlsxMinMonthlyPartner: 'Minimo Mensile (Partner)',
      xlsxContractStart: 'Inizio Contratto',
      xlsxContractEnd: 'Scadenza Contratto',
      xlsxKpiHeader: 'KPI',
      xlsxKpiTotal: 'Voci Usage Totali',
      xlsxKpiActive: 'Voci con Consumo (> 0)',
      xlsxKpiOverage: 'Voci in Overage',
      xlsxKpiOverageCostPartner: 'Totale Overage Stimato (Partner)',
      xlsxGroupSection: 'Riepilogo Costi Overage per Categoria (Partner)',
      xlsxSubtotalPartner: 'Subtotale Overage {currency} (Partner)',
      xlsxDetProduct: 'Prodotto / Nome',
      xlsxDetPart: 'Part Number',
      xlsxDetCategory: 'Categoria',
      xlsxDetUnit: 'Unità',
      xlsxDetPrepayQty: 'Prepay Qty',
      xlsxDetUsageQty: 'Usage Qty',
      xlsxDetOverageQty: 'Overage Qty',
      xlsxDetCurrency: 'Valuta',
      xlsxDetPrepayPricePartner: 'Prezzo Prepay (Partner)',
      xlsxDetOveragePricePartner: 'Prezzo Overage (Partner)',
      xlsxDetOverageCostPartner: 'Overage Costo (Partner)',
      xlsxDetBundle: 'Bundle Qty',
      xlsxDetNotes: 'Note',
      xlsxDetRunRateQty: 'Stima Fine Mese Qty',
      xlsxDetRunRateOvQty: 'Stima Overage Qty',
      xlsxDetRunRateOvPartner: 'Stima Overage (Partner)',
      xlsxTrendDelta: 'Variazione Usage',
      xlsxTrendDeltaPct: 'Variazione %'
    },

    en: {
      // Document & Topbar
      pageTitle: 'Genesys Cloud Clients Billing Explorer',
      brandTitle: 'Genesys Cloud Clients Billing Explorer',
      brandSubtitle: 'Billing overview and consumption details for managed Clients',
      langToggleTitle: 'Select language',
      themeDark: 'Dark theme',
      themeLight: 'Light theme',
      themeToggleTitle: 'Toggle dark theme',
      settingsBtn: 'Settings',
      settingsBtnTitle: 'Configure Region, Client ID and Scope',
      loginBtn: 'Sign in',
      logoutBtn: 'Sign out',
      logoutBtnTitle: 'Clear local session token',
      authOnline: 'Signed in',
      authOffline: 'Not signed in',
      pillRegion: 'Region: {region}',
      pillUser: 'User: {user}',
      pillOrg: 'Org: {org}',
      pillClientsLoading: 'Clients: loading...',
      pillClientsCount: 'Clients: {count}',
      pillClientsUnavailable: 'Clients: unavailable',

      // Settings Drawer
      settingsTitle: 'Genesys Cloud Connection Settings (OAuth 2.0 PKCE)',
      closeBtn: 'Close',
      settingsRegion: 'Region',
      settingsClientId: 'OAuth Client ID (PKCE)',
      settingsScope: 'OAuth Scope (optional)',
      settingsRedirect: 'Redirect URI (read-only)',
      copyBtn: 'Copy',
      saveSettingsBtn: 'Save settings',
      resetSettingsBtn: 'Reset defaults',
      settingsSaved: 'Settings saved.',
      settingsReset: 'Settings reset to defaults.',

      // Auth Card
      authTitle: 'Genesys Cloud authentication required',
      authSubtitle: 'Sign in with your Genesys Cloud Clients account to select a Client and inspect its billing summary and usage details.',
      authSignInBtn: 'Sign in with Genesys Cloud',
      authConfigBtn: 'Configure Client / Region',
      authNotConfigured: 'Not configured',
      authHintHtml: 'Pass the Client ID via query string: <code>?clientId=&lt;OAUTH_CLIENT_ID&gt;&amp;region=mypurecloud.ie</code> (no secrets stored in code).',
      authMissingClientId: 'Enter a valid PKCE OAuth Client ID in Settings before signing in.',
      authErrorLogin: 'OAuth sign-in error: {msg}',
      authErrorCallback: 'OAuth callback error: {msg}',
      authErrorAuth: 'OAuth authentication error: {msg}',
      authLoggedOut: 'Signed out.',
      authProfileError: 'Connected, but unable to read user profile: {msg}',

      // Stepper
      stepperAria: 'Clients Billing workflow',
      step1Name: 'Select Client',
      step1Desc: 'Client and period',
      step2Name: 'Billing Summary',
      step2Desc: 'Contract, status and products',
      step3Name: 'Usage Details',
      step3Desc: 'Usage, filters and export',
      step4Name: 'Trend Over Time',
      step4Desc: 'Multi-period comparison',

      // Step 1
      step1Title: 'Select Client and Period',
      reloadClientsBtn: 'Reload Clients list',
      clientLabel: 'Client',
      clientFilterPlaceholder: 'Filter client by name...',
      clientsLoadingOption: 'Loading clients...',
      clientsLoadingFullOption: 'Loading clients...',
      clientsNoneOption: 'No clients found',
      clientsUnavailableOption: 'Clients list unavailable',
      clientsNoMatchOption: 'No client matches "{term}"',
      clientsSelectPrompt: '— Select Client ({visible}/{total}) —',
      clientDisabledSuffix: ' [disabled]',
      periodLabel: 'Period',
      periodDefault: 'Default (unspecified)',
      period0: '0 — Current period',
      period1: '1 — Previous period (-1)',
      period2: '2 — 2 cycles ago (-2)',
      period3: '3 — 3 cycles ago (-3)',
      periodCustom: 'Custom index...',
      periodCustomPlaceholder: 'e.g. 4',
      fetchBtn: 'Load Billing Overview',
      loadingBtn: 'Loading...',
      step1Helper: 'Select a client from the list and choose the billing period to review.',
      noClientsAvailable: 'No clients available for this account.',
      clientsForbidden: 'Insufficient permissions to view the Clients list.',
      clientsLoadError: 'Unable to load the Clients list ({msg}).',
      recentsLabel: 'Recent:',
      removeRecentTitle: 'Remove from recent',
      removeBtnAria: 'Remove',
      alertSelectClient: 'Select a Client from the list.',
      alertInvalidPeriod: 'Custom period index must be an integer >= 0.',
      errFetchGeneric: 'Error retrieving data: {msg}',
      errFetch403: 'Access denied (403). Check billing permissions for this Client.',
      errFetch404: 'No data found (404) for the selected Client and period.',

      // Step 2
      step2Title: 'Billing Overview Summary',
      prevPeriodBtn: '← Prev. Period',
      prevPeriodTitle: 'Previous period',
      nextPeriodBtn: 'Next Period →',
      nextPeriodTitle: 'Next period',
      printClientPdfBtn: 'Print / Client PDF',
      printClientPdfTitle: 'Print or save a customer-facing usage PDF (excludes all partner costs)',
      copyShareLinkBtn: 'Copy Link',
      copyShareLinkTitle: 'Copy direct link to this Client and period',
      viewRawJsonBtn: 'View Raw JSON',
      overviewAccountLabel: 'Client / Account',
      overviewPeriodRange: 'Period: {start} → {end}',
      overviewPeriodFallback: 'Selected period',
      metaSummaryId: 'Summary ID',
      metaClientId: 'Client ID',
      metaAccountName: 'Name / Account',
      metaSubType: 'Subscription Type',
      metaCurrency: 'Currency',
      metaMinMonthlyPartner: 'Monthly Minimum (Partner)',
      metaPeriodStart: 'Period Start',
      metaPeriodEnd: 'Period End',
      metaContractStart: 'Contract Effective Date',
      metaContractAmend: 'Contract Amendment Date',
      metaContractEnd: 'Contract End Date',
      metaRampPeriod: 'Ramp Period',
      yes: 'Yes',
      no: 'No',
      enabledProductsTitle: 'Enabled Products',
      showListBtn: 'Show list',
      hideListBtn: 'Hide list',
      kpiTotalItems: 'Total Usage Items',
      kpiActiveItems: 'Active Items (> 0)',
      kpiOverageItems: 'Items in Overage',
      kpiTotalOveragePartner: 'Estimated Overage Total (Partner)',
      partnerCostNoteHtml: 'Note: monetary amounts shown in this view are <strong>partner costs</strong>, not end-customer billed prices (which depend on the contract). The <strong>Print / Client PDF</strong> report includes usage quantities only.',
      groupingSummaryTitle: 'Overage Cost Summary (Partner)',
      showSummaryBtn: 'Show summary',
      hideSummaryBtn: 'Hide summary',
      grpColCategory: 'Category',
      grpColTotal: 'Total Items',
      grpColActive: 'Active',
      grpColOverage: 'In Overage',
      grpColSubtotal: 'Overage Subtotal € (Partner)',
      noCategory: '(Uncategorized)',

      // Step 3
      step3Title: 'Usage Details',
      countItems: '{shown} of {total} items',
      countItemsShort: '{count} items',
      exportXlsxBtn: 'Export Excel (.xlsx)',
      exportXlsxTitle: 'Export multi-sheet Excel workbook (includes partner costs)',
      exportCsvBtn: 'Export CSV',
      exportJsonBtn: 'Export JSON',
      filterSearchPlaceholder: 'Filter by product name, part number, category, notes...',
      filterAllGroups: 'All categories',
      filterAllUnits: 'All units',
      filterOnlyActive: 'Usage > 0 only',
      filterOnlyOverage: 'Overage > 0 only',
      runRateLabel: 'Month-end projection (Run-Rate)',
      runRateDayProgress: 'Day {elapsed}/{total} ({pct}%)',
      runRateNoDates: 'Period dates unavailable',
      runRateEnded: 'Period already closed',
      runRateNotStarted: 'Period not started yet',
      runRateEstSuffix: '{val} est. (partner)',
      runRateRiskBadge: 'Overage risk',
      selectedCountOne: '1 item selected',
      selectedCountMany: '{count} items selected',
      selectedUnitBadge: 'Unit: {unit}',
      selectedUnitsMany: '{count} units: {units}',
      selectionRuleHint: 'Select one or more items: a separate chart will be generated for each unit of measure',
      savePresetBtn: 'Save preset',
      clearSelectedBtn: 'Clear selection',
      goToTrendBtn: 'Analyze Trend Over Time ↓',
      savedPresetsLabel: 'Saved presets:',
      deletePresetTitle: 'Delete preset',
      selectAllTitle: 'Select / deselect visible items',
      colProduct: 'Product / Name',
      colPartNumber: 'Part Number',
      colUnit: 'Unit',
      colPrepayQty: 'Prepay Qty',
      colUsageQty: 'Usage Qty',
      colOverageQty: 'Overage Qty',
      colOverageCostPartner: 'Overage € (Partner)',
      colOverageCostPartnerTitle: 'Partner cost (overageQty × overagePrice)',
      colRunRate: 'Month-End Est.',
      colActions: 'Actions',
      overageComputedTitle: 'Computed (usage - prepay)',
      overageContractTitle: 'Contract value',
      overageCostTooltip: 'Partner cost: {qty} × {price}',
      incompatibleUnitTitle: 'Unit "{unit}" differs from "{active}" (only homogeneous selection allowed)',
      selectItemAria: 'Select {name}',
      emptyUsagesPeriod: 'No usage items found for this period.',
      emptyUsagesFiltered: 'No usage items match the selected filters.',
      alertHomogeneousUnit: 'Selection is limited to homogeneous data: active unit is "{active}". Deselect other items before picking "{unit}".',
      alertSelectAllPartial: 'Selected only items with unit "{active}" ({skipped} skipped due to different unit).',
      promptPresetName: 'Name for this favorite item set:',
      alertPresetSaved: 'Preset "{name}" saved.',
      unitFallback: '(n/a)',

      // Step 4
      step4Title: 'Usage Trend Over Time',
      exportTrendCsvBtn: 'Export Trend CSV',
      trendSelectedItemsLabel: 'Selected items',
      trendSelectedEmpty: 'Select one or more items in the Step 3 table.',
      removeItemTitle: 'Remove item',
      trendPeriodsLabel: 'Periods to compare',
      presetLast3: 'Last 3',
      presetLast6: 'Last 6',
      presetLast12: 'Last 12',
      periodCurrentShort: '0 (Curr.)',
      periodFallbackLabel: 'Period {index}',
      customPeriodsPlaceholder: 'Optional extra periods (e.g. 12,13,14)',
      loadTrendBtn: 'Load & Compare Periods',
      trendLoadingProgress: 'Loading period {current}/{total}...',
      trendLoadedCount: 'Loaded {count} periods',
      trendUnavailable404: 'unavailable (404): {list}',
      trendErrors: 'errors: {list}',
      trendNeedClient: 'Select a Client in Step 1 first.',
      trendNeedItem: 'Select at least one item in Step 3 to analyze its trend.',
      trendNeedPeriod: 'Select at least one period to compare.',
      chartTitle: 'Trend Chart Over Time',
      chartUnitHeader: 'Trend · {unit}',
      chartUnitItemsOne: '1 item',
      chartUnitItemsMany: '{count} items',
      chartTypeLabel: 'Type:',
      chartTypeLine: 'Lines',
      chartTypeBar: 'Bars',
      chartMetricLabel: 'Metric:',
      metricUsagePrepay: 'Usage Qty (+ Prepay)',
      metricOverageQty: 'Overage Qty',
      metricOverageCost: 'Overage € (Partner)',
      chartScaleLabel: 'Scale:',
      scaleAbsolute: 'Absolute',
      scaleBase100: 'Base 100 (% Change)',
      togglePrepayLine: 'Prepay Line',
      toggleOverageArea: 'Overage Area',
      exportSvgBtn: 'Download SVG',
      exportPngBtn: 'Download PNG',
      echartsMissing: 'Unable to load the charting component.',
      chartHintLegend: 'Click a legend item to show/hide it',
      chartHintZoom: 'Scroll or drag to zoom',
      chartHintPrepay: 'Dashed line = Prepay',
      chartHintPrepayArea: 'Dashed line = Prepay · Red = Overage Area',
      tooltipIndex: 'Index',
      tooltipOverageQty: 'Overage Qty',
      tooltipOveragePartner: 'Overage € (Partner)',
      tooltipUsage: 'Usage',
      tooltipPrepay: 'Prepay',
      tooltipPartnerCostBit: ' (Partner: {val})',
      trendTableTitle: 'Historical Usage Qty & Prepay Qty Table',
      trendTableColItem: 'Item (Name / Part Number)',
      trendTableColUnit: 'Unit',
      trendTableColDelta: 'Change',
      trendEmptyHtml: 'Select at least one item in Step 3, choose the desired periods, and click <strong>Load &amp; Compare Periods</strong>.',
      overageBadgeShort: 'OV',
      overageBadgeTitle: 'Overage: {qty}',

      // Modal & Clipboard
      modalDefaultTitle: 'JSON Details',
      modalItemTitle: 'Usage Item · {name}',
      modalOverviewTitle: 'Billing Summary · {label}',
      modalCopyJsonBtn: 'Copy JSON',
      clipboardOk: '{label} copied to clipboard.',
      clipboardErr: 'Unable to copy {label}.',
      clipboardUnavailable: 'Clipboard API is unavailable in this context.',
      clipboardManualTitle: 'Copy {label}',
      clipboardManualHint: 'Automatic copy is blocked by the browser or iframe (Permissions Policy). Press Ctrl+C (or Cmd+C on Mac) to copy the selected text:',
      labelShareLink: 'Shareable link',
      labelJsonPayload: 'JSON payload',
      labelRedirectUri: 'Redirect URI',

      // Print / PDF Client Report
      printNeedData: 'Select a Client and load billing data before printing.',
      printTitle: 'Genesys Cloud Usage Report',
      printClientPrefix: 'Client: {name}',
      printPeriodLabel: 'Period:',
      printStatusLabel: 'Status:',
      printGeneratedLabel: 'Generated:',
      printKpiTotal: 'Total Items',
      printKpiActive: 'Active Items (> 0)',
      printKpiOverage: 'Items in Overage',
      printMetaStatus: 'Period Status',
      printMetaSubType: 'Subscription Type',
      printMetaPeriodStart: 'Period Start',
      printMetaPeriodEnd: 'Period End',
      printMetaContractStart: 'Contract Start',
      printMetaContractEnd: 'Contract End',
      printMetaRamp: 'Ramp Period',
      printDetailTitle: 'Usage Details ({shown} of {total} items)',
      printRunRateHeader: 'Month-End Est. ({pct}%)',
      printNoRows: 'No usage items match the selected filters.',
      printFiltersApplied: 'Active filters: {list}.',
      printFilterActive: 'usage > 0 only',
      printFilterOverage: 'overage only',
      printFilterGroup: 'category: {val}',
      printFilterUnit: 'unit: {val}',
      printFilterSearch: 'search: "{val}"',
      printTrendTitle: 'Usage Trend Over Time',
      printChartUnitTitle: 'Chart · Unit: {unit}',
      printChartMetricNote: 'Displayed metric: {metric} · Monetary amounts excluded.',
      printMetricBase100: 'Usage Qty (Base 100 Index)',
      printMetricUsagePrepay: 'Usage Qty and Prepay Qty',
      printTrendColItem: 'Product / Item',
      printFooterLeft: 'Genesys Cloud Clients Billing Explorer — Customer usage report',
      printFooterRight: 'Quantities only: commercial costs and pricing excluded',

      // Excel Export (.xlsx)
      xlsxMissing: 'Excel (.xlsx) library is not available.',
      xlsxSheetSummary: 'Summary',
      xlsxSheetDetail: 'Usage Details',
      xlsxSheetTrend: 'Trend History',
      xlsxSummaryTitle: 'Genesys Cloud Clients Billing Explorer — Summary',
      xlsxWarningLabel: 'WARNING',
      xlsxWarningText: 'Costs exposed by the API represent PARTNER costs, not end-customer billed prices (which depend on the contract).',
      xlsxColField: 'Field',
      xlsxColValue: 'Value',
      xlsxClient: 'Client',
      xlsxClientId: 'Client ID',
      xlsxSummaryId: 'Summary ID',
      xlsxStatus: 'Status',
      xlsxStart: 'Period Start',
      xlsxEnd: 'Period End',
      xlsxSubType: 'Subscription Type',
      xlsxCurrency: 'Currency',
      xlsxMinMonthlyPartner: 'Monthly Minimum (Partner)',
      xlsxContractStart: 'Contract Start',
      xlsxContractEnd: 'Contract End',
      xlsxKpiHeader: 'KPI',
      xlsxKpiTotal: 'Total Usage Items',
      xlsxKpiActive: 'Active Items (> 0)',
      xlsxKpiOverage: 'Items in Overage',
      xlsxKpiOverageCostPartner: 'Estimated Overage Total (Partner)',
      xlsxGroupSection: 'Overage Cost Summary by Category (Partner)',
      xlsxSubtotalPartner: 'Overage Subtotal {currency} (Partner)',
      xlsxDetProduct: 'Product / Name',
      xlsxDetPart: 'Part Number',
      xlsxDetCategory: 'Category',
      xlsxDetUnit: 'Unit',
      xlsxDetPrepayQty: 'Prepay Qty',
      xlsxDetUsageQty: 'Usage Qty',
      xlsxDetOverageQty: 'Overage Qty',
      xlsxDetCurrency: 'Currency',
      xlsxDetPrepayPricePartner: 'Prepay Price (Partner)',
      xlsxDetOveragePricePartner: 'Overage Price (Partner)',
      xlsxDetOverageCostPartner: 'Overage Cost (Partner)',
      xlsxDetBundle: 'Bundle Qty',
      xlsxDetNotes: 'Notes',
      xlsxDetRunRateQty: 'Month-End Est. Qty',
      xlsxDetRunRateOvQty: 'Est. Overage Qty',
      xlsxDetRunRateOvPartner: 'Est. Overage (Partner)',
      xlsxTrendDelta: 'Usage Change',
      xlsxTrendDeltaPct: 'Change %'
    }
  };

  function normalizeLang(raw) {
    const s = String(raw || '').trim().toLowerCase();
    if (!s) return null;
    if (s.startsWith('it')) return 'it';
    if (s.startsWith('en')) return 'en';
    return null;
  }

  function detectBrowserLang() {
    try {
      const list = Array.isArray(global.navigator?.languages) && global.navigator.languages.length
        ? global.navigator.languages
        : [global.navigator?.language || global.navigator?.userLanguage || 'en'];
      for (let i = 0; i < list.length; i += 1) {
        const hit = normalizeLang(list[i]);
        if (hit) return hit;
      }
    } catch {}
    return 'en';
  }

  function resolveInitialLang() {
    try {
      const sp = new URLSearchParams(global.location.search);
      const fromUrl = normalizeLang(sp.get('lang'));
      if (fromUrl) {
        try { global.localStorage.setItem(LANG_STORAGE_KEY, fromUrl); } catch {}
        return fromUrl;
      }
    } catch {}
    try {
      const saved = normalizeLang(global.localStorage.getItem(LANG_STORAGE_KEY));
      if (saved) return saved;
    } catch {}
    return detectBrowserLang();
  }

  let currentLang = resolveInitialLang();

  function getLang() {
    return currentLang;
  }

  function getLocale() {
    if (currentLang === 'it') return 'it-IT';
    try {
      const navLang = String(global.navigator?.language || '');
      if (navLang.toLowerCase().startsWith('en-')) return navLang;
    } catch {}
    return 'en-US';
  }

  function setLang(lang, persist = true) {
    const next = normalizeLang(lang) || 'en';
    currentLang = next;
    if (persist) {
      try { global.localStorage.setItem(LANG_STORAGE_KEY, next); } catch {}
    }
    global.document?.documentElement?.setAttribute('lang', next);
    applyStaticDom();
    return next;
  }

  function t(key, vars = {}) {
    const dict = MESSAGES[currentLang] || MESSAGES.en;
    let template = Object.prototype.hasOwnProperty.call(dict, key)
      ? dict[key]
      : (MESSAGES.en[key] ?? MESSAGES.it[key] ?? key);
    return String(template).replace(/\{(\w+)\}/g, (match, name) => (
      Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : match
    ));
  }

  function applyStaticDom() {
    if (!global.document) return;
    global.document.documentElement.setAttribute('lang', currentLang);
    global.document.title = t('pageTitle');

    global.document.querySelectorAll('[data-i18n]').forEach((el) => {
      el.textContent = t(el.dataset.i18n);
    });
    global.document.querySelectorAll('[data-i18n-html]').forEach((el) => {
      el.innerHTML = t(el.dataset.i18nHtml);
    });
    global.document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
      el.setAttribute('placeholder', t(el.dataset.i18nPlaceholder));
    });
    global.document.querySelectorAll('[data-i18n-title]').forEach((el) => {
      el.setAttribute('title', t(el.dataset.i18nTitle));
    });
    global.document.querySelectorAll('[data-i18n-aria-label]').forEach((el) => {
      el.setAttribute('aria-label', t(el.dataset.i18nAriaLabel));
    });

    const langSelect = global.document.getElementById('langSelect');
    if (langSelect && langSelect.value !== currentLang) {
      langSelect.value = currentLang;
    }
  }

  global.GCI18N = {
    getLang,
    getLocale,
    setLang,
    t,
    applyStaticDom,
    LANG_STORAGE_KEY,
    MESSAGES
  };
})(window);
