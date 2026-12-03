# Prezzi live dal MIMIT

Stato (3/12/2026): passi 1-3 fatti. L'import giornaliero passa da
`upsert_fuel_prices_if_newer` (in produzione dal 3/12), l'import live è in
`lib/mimit/live/` e gira dal Mac con `npm run import:mimit:live`. Manca un
host sempre acceso (passo 4). Misure iniziali del 29/11/2026, verso le 13:50.

## Perché

Oggi Rifornio importa una volta al giorno `prezzo_alle_8.csv`, che è
l'estrazione del giorno prima. Il 29/11 alle 13:50 il prezzo più recente nel
database era stato comunicato il 28/11 alle 09:01 (ora italiana), cioè circa
29 ore prima.

Confronto fra l'API live e il CSV in uso, su Benzina, Gasolio e GPL:

| | prezzi |
| --- | --- |
| uguali | 67.668 |
| cambiati | 5.203 (7,1%), di cui 5.058 in calo |
| nuovi (non presenti nel CSV) | 98 |

Su una ricerca con 20 candidati, in media uno o due distributori mostrano un
prezzo sbagliato e il vincitore può cambiare. prezzicarburante.app rilegge la
provincia guardata ogni 5 minuti: è il divario più grande con loro.

## L'API

È quella che usa il sito ufficiale `carburanti.mise.gov.it/ospzSearch`. Non è
documentata, quindi può cambiare senza preavviso; i dati sono comunque quelli
aperti del MIMIT (IODL 2.0).

Base: `https://carburanti.mise.gov.it/ospzApi`

| Endpoint | Uso |
| --- | --- |
| `GET /registry/region` | 20 regioni (`id`, `description`) |
| `GET /registry/province?regionId=19` | province di una regione |
| `GET /registry/fuels` | codici carburante (`1-x` Benzina, `2-x` Gasolio, `4-x` GPL…) |
| `POST /search/area` `{"region":19}` | **tutti** i distributori della regione con i prezzi |
| `POST /search/area` `{"region":19,"province":"MI"}` | una provincia |
| `POST /search/zone` `{"points":[{"lat":…,"lng":…}],"radius":5}` | intorno a un punto; raggio massimo 10 km |
| `GET /registry/servicearea/{id}` | scheda di un distributore: data per carburante, orari, servizi |

Risposta di `search/area` e `search/zone`, per distributore: `id` (è il nostro
`stations.mimit_id`), `brand`, `location`, `insertDate` (ultima comunicazione
del distributore, con fuso orario), `fuels[]` con `name`, `price` e `isSelf`.
I nomi dei carburanti coincidono con `fuel_prices.fuel_type` (`Benzina`,
`Gasolio`, `GPL`, `Blue Diesel`…). La data è per distributore e non per
carburante: un gestore che comunica rimanda tutti i prezzi insieme.

### Volumi misurati (dal Mac)

Un giro completo: 20 chiamate `search/area` per regione, una alla volta.

- 21.707 distributori e 92.972 prezzi (lo stesso volume del CSV);
- 12,2 MB di JSON in 17 secondi (da 0,2 s per la Valle d'Aosta a 1,6 s per la
  Lombardia);
- età dell'ultima comunicazione: 220 distributori < 1 ora, 4.513 < 24 ore,
  11.497 < 72 ore, 5.071 < 8 giorni, 406 oltre 8 giorni.

Un giro ogni 10 minuti sono 2.880 richieste al giorno. Fra due giri cambiano
poche centinaia di distributori.

## Da dove si raggiunge

| Origine | Esito |
| --- | --- |
| Mac (rete italiana) | funziona |
| Database Supabase (AWS Francoforte), estensione `http` | **rifiutato**: `SSL_ERROR_SYSCALL` a ogni tentativo, anche con User-Agent da browser e Referer (riprovato il 3/12: uguale) |
| Database Supabase verso `www.mimit.gov.it` (CSV) | funziona con le intestazioni di `fetch_mimit_csv`; senza User-Agent fallisce |
| Funzioni Vercel `fra1` | non provato; molto probabilmente rifiutato (stessa rete AWS, e il MIMIT già blocca Vercel per il CSV) |
| Browser degli utenti | no: l'API non manda intestazioni CORS (preflight 403) |

Il server TLS accetta solo TLS 1.2 con cifrari comuni: il rifiuto da AWS è un
blocco di rete, non un problema di compatibilità.

Il relay attraverso il database, che salva il cron del CSV, qui **non basta**:
serve un'uscita che il MIMIT accetti.

## Dove farlo girare

1. **Mac, agente launchd** (esiste già `it.rifornio.import-mimit`): costo zero,
   pronto subito, ma funziona solo quando il Mac è acceso. Va bene per
   verificare il codice e per una prima versione.
2. **Cloudflare Worker con Cron Trigger**: da provare, perché esce da IP
   Cloudflare e non da AWS. Analizzare 12 MB di JSON richiede probabilmente il
   piano a pagamento (5 $/mese, più CPU), oppure si spezza il giro per regione.
3. **Funzione Vercel**: da provare con un endpoint di prova in una preview.
   Costa poco verificarlo, ma mi aspetto un rifiuto.
4. **VPS in Italia** (Aruba, Seeweb, OVH Milano, pochi €/mese): la soluzione
   affidabile se 2 e 3 vengono rifiutati. Anche qui va prima verificato che il
   MIMIT accetti quegli IP.

Proposta: partire con il Mac (1) per avere il flusso funzionante e misurato;
intanto provare 2 e 3 con una richiesta a `/registry/fuels`; se falliscono,
VPS (4).

## Come implementarlo

### Codice (`lib/mimit/live/`)

- `fetchLiveRegion(regionId)`: POST `search/area` con timeout (30 s),
  2 tentativi, User-Agent di Rifornio come per il CSV.
- `fetchLivePrices()`: le 20 regioni una alla volta (con una pausa breve), da
  `/registry/region`. Una regione che fallisce non ferma le altre e finisce
  nel riepilogo.
- `mapLiveStationToRows(station)`: righe `{ mimit_id, fuel_type, is_self,
  price, communicated_at = insertDate }`. Scarta prezzi ≤ 0 o assurdi con le
  stesse regole del parser CSV.
- Delta: tiene solo i distributori con `insertDate` più recente di
  (ultima comunicazione già nel database − 60 minuti). Restano poche centinaia
  di righe per giro.
- I distributori che non sono in `stations` vengono saltati: li aggiunge
  l'import giornaliero dell'anagrafica.

### Database (nuova migrazione)

Funzione `upsert_fuel_prices_if_newer(rows jsonb)` con `security definer` e
solo `service_role`, che fa l'upsert su `(station_id, fuel_type, is_self)`:

- aggiorna `price` e `communicated_at` **solo se** la comunicazione in arrivo
  è più recente di quella salvata;
- aggiorna comunque `updated_at`.

Il controllo serve anche all'**import giornaliero**, che deve passare dalla
stessa funzione. Senza, il CSV delle 9:50 (estrazione del giorno prima)
riscriverebbe sopra i prezzi live più nuovi. `updated_at` va aggiornato anche
quando il prezzo non cambia, perché la pulizia finale dell'import cancella le
righe con `updated_at` precedente all'inizio dell'import.

Ogni giro va registrato in `import_runs` con `source = 'mimit-live'` (righe
lette, aggiornate, saltate, regioni fallite, durata).

### Orari

`communicated_at` contiene l'ora italiana del CSV salvata come se fosse UTC
(`parseMimitDateTime` non mette il fuso). L'API invece dà orari con il fuso
(`2026-11-29T12:43:21+01:00`). Per confrontarli, il modulo live deve
convertire `insertDate` nell'ora italiana e salvarla allo stesso modo
(es. `12:43:21` senza fuso), altrimenti in inverno i prezzi del CSV
sembrerebbero più recenti di un'ora e quelli live verrebbero scartati.

### Prodotto

- La data «Prezzi aggiornati al …» (`getLatestPriceUpdate`, letta dal browser
  tramite `/api/latest-price-update`, cache 60 s) diventa di pochi minuti fa
  senza toccare l'interfaccia.
- `verifyPriceFreshness` (soglie 72/96 ore) potrà stringersi molto, ma solo
  quando l'uscita sarà affidabile e non dipenderà dal Mac.
- Il testo «aggiornati ogni N minuti» va messo sul sito solo dopo, a flusso
  stabile.
- Idea separata, presa da prezzicarburante.app: escludere dal ranking i prezzi
  non confermati da più di 8 giorni (406 distributori oggi).

## Rischi

- API non documentata: può cambiare o chiudere. Il CSV giornaliero resta come
  base e come rete di sicurezza.
- Blocco degli IP: va monitorato con `import_runs` e con un avviso se non ci
  sono giri riusciti da più di un'ora.
- Carico: 20 richieste ogni 10 minuti al MIMIT, poche centinaia di upsert per
  giro su Supabase. Trascurabile.
- AGENTS.md chiede di non rifare la pipeline MIMIT senza un bug verificato:
  questo la affianca e non la sostituisce, ma l'import giornaliero va toccato
  per il controllo sulla data.

## Prima prova (3/12/2026, 9:57, dal Mac, a vuoto)

21.638 distributori letti in 17,7 s; 12.160 avevano comunicato dopo l'ultimo
prezzo nel database (2/12 alle 8:04, dal CSV), per 55.657 righe da inviare;
41 righe di distributori non ancora in anagrafica.

## Passi

1. **Fatto**: migrazione `202611290001_upsert_fuel_prices_if_newer.sql`
   (applicata in produzione il 29/11/2026) e import giornaliero che la usa,
   con test (anche la SQL, provata su PGlite). Il codice va online con il
   prossimo deploy.
2. **Fatto**: modulo `lib/mimit/live/` (`fetchLiveStations`,
   `mapLiveStations`, `importMimitLivePrices`) con test. Le regioni che
   falliscono non fermano le altre; date oltre 15 minuti nel futuro scartate.
   L'import del Mac conta solo i giri CSV per decidere se scaricare i file.
3. **Fatto**: `npm run import:mimit:live` (`MIMIT_LIVE_DRY_RUN=1` per provare
   senza scrivere) e agente launchd `scripts/install-mimit-launchd.sh --live`
   ogni 10 minuti.
4. Provare Cloudflare Worker e Vercel con una sola richiesta; decidere l'host
   definitivo.
5. Avviso di freschezza e testi del sito, quando l'host è affidabile.
