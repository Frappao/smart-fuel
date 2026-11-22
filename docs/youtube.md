# Canale YouTube e caricamento automatico

Canale: [@rifornio](https://www.youtube.com/@rifornio). Il link è nel footer
della home.

Lo script `scripts/youtube-upload.ts` carica i video tramite la YouTube Data
API v3. Non usa dipendenze esterne: OAuth e upload sono fatti con `fetch`.

## Configurazione (una volta sola, dal Mac)

1. **Progetto Google Cloud.** Su https://console.cloud.google.com crea un
   progetto (per esempio `rifornio-youtube`) con lo stesso account Google che
   gestisce il canale.
2. **API.** In *API e servizi → Libreria*, attiva **YouTube Data API v3**.
3. **Schermata di consenso OAuth.** In *Google Auth Platform*:
   - tipo **Esterno**;
   - nome app "Rifornio", email di supporto;
   - in *Pubblico*, aggiungi il tuo account tra gli **utenti di test**;
   - in *Accesso ai dati*, aggiungi l'ambito
     `https://www.googleapis.com/auth/youtube.upload`.
4. **Client OAuth.** In *Client → Crea client*, scegli **App desktop**, poi
   scarica il JSON e salvalo così:

   ```bash
   mkdir -p ~/.config/rifornio && mv ~/Downloads/client_secret_*.json ~/.config/rifornio/youtube-client.json
   ```

5. **Autorizzazione.**

   ```bash
   npm run youtube:auth
   ```

   Si apre il browser: scegli l'account (o l'account brand) del canale
   @rifornio e accetta. Il refresh token viene salvato in
   `~/.config/rifornio/youtube-token.json` con permessi 600.

Le credenziali stanno fuori dal repository, e `.gitignore` blocca comunque i
file `youtube-client*.json` e `youtube-token*.json`. Per usare altri percorsi
imposta `YOUTUBE_CLIENT_FILE` e `YOUTUBE_TOKEN_FILE`.

**Scadenza del token:** finché l'app OAuth è in modalità *Test*, Google fa
scadere il refresh token dopo 7 giorni e l'upload risponde `invalid_grant`.
In quel caso basta rilanciare `npm run youtube:auth`. Per evitarlo, pubblica
l'app (*Pubblico → Pubblica app*); per il solo ambito `youtube.upload` usato
da te può restare non verificata.

## Caricare un video

Accanto al video metti un JSON con lo stesso nome (`video.mp4` → `video.json`),
oppure passalo con `--meta`:

```json
{
  "title": "Il distributore più economico non sempre conviene ⛽ #shorts",
  "description": "Testo del video…\n\n—\n⛽ https://rifornio.it",
  "tags": ["Rifornio", "prezzi carburante", "benzina"],
  "privacyStatus": "private",
  "publishAt": "2026-11-25T18:00:00+01:00",
  "containsSyntheticMedia": true
}
```

```bash
npm run youtube:upload -- reviews/youtube/short01/rifornio-short-01.mp4 --dry-run
```

```bash
npm run youtube:upload -- reviews/youtube/short01/rifornio-short-01.mp4
```

- `--dry-run` controlla i metadati e mostra la richiesta senza caricare nulla.
- **Valori predefiniti:** visibilità privata, categoria "Auto e veicoli" (2),
  lingua italiana, "non destinato ai bambini". `containsSyntheticMedia: true`
  dichiara a YouTube che il video contiene clip realistiche generate con l'AI:
  mettilo a `false` solo per video senza clip AI realistiche.
- `publishAt` programma la pubblicazione e richiede `privacyStatus: "private"`.
- Lo script stampa il link allo Short e a YouTube Studio.

## Limiti da sapere

- **Video forzati a privati:** finché il progetto Google Cloud non supera
  l'audit dell'API YouTube, YouTube imposta come **privati** tutti i video
  caricati via API, anche con `publishAt` o `public`. Si pubblicano a mano da
  YouTube Studio. L'audit si chiede dal modulo "YouTube API Services – Audit
  and Quota Extension" nella documentazione della YouTube Data API.
- **Quota:** quella gratuita è di 10.000 unità al giorno, e un upload ne
  consuma circa 1.600, quindi bastano pochi video al giorno.
- **Miniatura:** lo script non imposta miniature. Negli Shorts il fotogramma
  di copertina si sceglie dall'app YouTube.

## Produzione dei video

Gli asset dei video stanno in `reviews/youtube/`, che non è tracciata da git:
- banner del canale;
- per ogni Short, una cartella con le grafiche (`overlays.cjs`), il montaggio
  (`build.sh`, richiede `ffmpeg`) e il JSON dei metadati.

Voce e clip AI vengono da ElevenLabs.
