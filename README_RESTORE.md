# Rifornio — guida di ripristino e configurazione su un nuovo computer

Questa guida serve per configurare il repository Rifornio su un nuovo computer senza perdere il contesto tecnico del progetto e senza trasferire secret tramite Git.

Il repository GitHub è:

`Frappao/smart-fuel`

Il branch principale è:

`main`

Il nome pubblico del prodotto è **Rifornio**. Alcuni identificatori tecnici mantengono ancora il vecchio nome Fuel Smart / smart-fuel e non devono essere rinominati solo per uniformità estetica.

---

## 1. Prerequisiti

Configurazione verificata sul computer di sviluppo principale:

- Node.js: `24.19.0`
- npm: `11.17.0`
- Git: `2.50.1`
- Java: Temurin JDK `21.0.12 LTS`

Non è necessario avere esattamente la stessa patch version di Git.

Usare Node 24 (fissato in `package.json`) e preferibilmente Java 21.

Java 21 è necessario in particolare per la build Android corrente.

Se sul nuovo computer si lavora soltanto sul sito web, Android Studio e Java possono essere configurati in un secondo momento.

---

## 2. Clonare il repository

Clonare il repository:

```bash
git clone https://github.com/Frappao/smart-fuel.git
````

Entrare nella cartella:

```bash
cd smart-fuel
```

Controllare branch e stato:

```bash
git status -sb
git branch --show-current
git log -1 --oneline
```

Il branch deve essere:

```text
main
```

e il working tree deve essere pulito.

---

## 3. Installare le dipendenze

Installare le dipendenze usando il lockfile versionato:

```bash
npm install
```

Non eliminare o rigenerare `package-lock.json` senza una ragione tecnica reale.

Dopo l'installazione:

```bash
node -v
npm -v
```

---

## 4. Contesto per Codex

Il repository contiene:

```text
AGENTS.md
```

Questo file contiene il contesto operativo aggiornato per Codex:

* architettura;
* stato corrente;
* regole operative;
* ranking;
* MIMIT;
* Mapbox routing;
* Supabase;
* Android;
* Google Play;
* cron giornaliero;
* sicurezza e secret.

Quando si apre il repository su un nuovo computer, Codex deve leggere e rispettare `AGENTS.md`.

Non affidarsi esclusivamente alla cronologia di una vecchia sessione Codex.

Il repository e `AGENTS.md` sono la fonte persistente per riprendere il lavoro.

---

## 5. Variabili ambiente locali

Le credenziali reali non sono versionate.

Il file:

```text
.env.example
```

contiene soltanto i nomi delle variabili richieste, senza valori reali.

Creare il file locale:

```bash
cp .env.example .env.local
```

Poi inserire manualmente i valori reali.

Non copiare `.env.local` in:

* Git;
* GitHub;
* ChatGPT;
* Codex;
* screenshot;
* documentazione pubblica.

### Variabili

`NEXT_PUBLIC_SUPABASE_URL`

URL pubblico del progetto Supabase.

`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`

Publishable key usata dove previsto dal client.

`SUPABASE_SECRET_KEY`

Secret server-side.

Non deve mai arrivare nel browser o nel bundle mobile.

`GOOGLE_MAPS_API_KEY`

Chiave legacy disponibile per i test di confronto con Google Routes.

`MAPBOX_ACCESS_TOKEN`

Token usato server-side per Mapbox Geocoding, Directions e Matrix.

Non deve essere esposta al client.

`NEXT_PUBLIC_ADS_ENABLED`

Interruttore generale per il banner Adsterra. Il valore predefinito resta:

```dotenv
NEXT_PUBLIC_ADS_ENABLED=false
```

Impostarlo a `true` soltanto negli ambienti in cui il banner deve essere
caricato.

---

## 6. CRON_SECRET

La produzione utilizza anche:

```text
CRON_SECRET
```

per proteggere:

```text
GET /api/cron/import-mimit
```

Il valore reale è già configurato nelle Environment Variables di Vercel Production.

Normalmente non è necessario inserirlo in `.env.local`.

Non committare mai il valore.

---

## 7. Controllo iniziale del progetto

Dopo installazione e configurazione `.env.local`:

```bash
npm run check
```

Poi:

```bash
npm run build
```

Se questi controlli sono verdi, la parte web è configurata correttamente.

---

## 8. Avviare il sito in locale

Avviare:

```bash
npm run dev
```

Aprire:

```text
http://localhost:3000
```

Il sito di produzione è:

```text
https://rifornio.it
```

---

## 9. Architettura dati

Vedi "Core ranking" e "Architecture" in [AGENTS.md](AGENTS.md).

---

## 10. Formula di convenienza

La formula aggiornata, che comprende il costo d'uso dell'auto, è in "Core
ranking" di [AGENTS.md](AGENTS.md). Motivazioni e numeri: [docs/calcolo.md](docs/calcolo.md).

---

## 11. Import MIMIT

Come funziona la pipeline: [docs/mimit.md](docs/mimit.md).

Su un nuovo Mac l'import di riserva va reinstallato (controlla ogni 30 minuti e
importa solo se ci sono CSV nuovi, **scrivendo sul database di produzione**):

```bash
scripts/install-mimit-launchd.sh
```

Disinstallarlo prima dal vecchio Mac con `--uninstall`.

---

## 12. Import MIMIT giornaliero in produzione

Vercel Cron, `CRON_SECRET` e relay dal database: [docs/mimit.md](docs/mimit.md).

---

## 13. Test di integrazione

Disabilitati per default. Elenco dei flag e avvertenze: "Commands" in
[AGENTS.md](AGENTS.md). Quelli che importano dati scrivono sul database.

---

## 14. Mobile Android

Il frontend mobile si trova in:

```text
mobile/
```

Il progetto Android nativo si trova in:

```text
android/
```

App ID:

```text
it.rifornio.app
```

App name:

```text
Rifornio
```

### Build frontend mobile

```bash
npm run mobile:build
```

### Sincronizzazione Capacitor Android

```bash
npx cap sync android
```

### Build APK debug

Entrare nella cartella:

```bash
cd android
```

Poi:

```bash
./gradlew assembleDebug
```

Usare Java 21.

APK risultante:

```text
android/app/build/outputs/apk/debug/app-debug.apk
```

---

## 15. Android Studio

Se sul nuovo computer si deve lavorare anche sulla parte Android:

1. installare Android Studio;
2. installare Android SDK compatibile;
3. configurare Java 21;
4. aprire il progetto Android tramite Capacitor o direttamente da `android/`.

Comando disponibile:

```bash
npm run mobile:open:android
```

Il progetto corrente usa Android API 36.

### SDK e adb sul computer di sviluppo principale

Configurazione verificata:

- Android SDK: `~/Library/Android/sdk`
- Java: Temurin JDK 21
- `ANDROID_HOME`: non impostato
- `ANDROID_SDK_ROOT`: non impostato
- `adb`: non presente globalmente nel `PATH`

`adb` può essere eseguito direttamente con:

```bash
~/Library/Android/sdk/platform-tools/adb
```
Sul nuovo computer non è necessario replicare esattamente questa configurazione: Android Studio può gestire il percorso SDK. Se si vuole usare `adb` direttamente dal terminale, aggiungere `platform-tools` al `PATH`.
---

## 16. iOS

La cartella:

```text
ios/
```

esiste già.

iOS non è attualmente il focus del progetto.

Non dedicare tempo alla configurazione Apple/Xcode finché non viene esplicitamente deciso di lavorare sulla release iOS.

---

## 17. Google Play

Stato e passi: [docs/google-play-release.md](docs/google-play-release.md).

---

## 18. Web in produzione

Pagine, rotte e servizi attivi: [AGENTS.md](AGENTS.md). Non ricostruire parti già
funzionanti senza un bug reale.

---

## 19. Git e sicurezza

Prima di ogni modifica:

```bash
git status -sb
```

Dopo modifiche:

```bash
git diff --check
```

Usare test mirati quando possibile.

Non fare commit o push automaticamente senza una decisione esplicita.

Non committare:

* `.env.local`;
* `.env.test`;
* secret;
* chiavi API private;
* file di signing;
* keystore Android;
* credenziali.

Il `.gitignore` già protegge `.env*`, tranne `.env.example`.

---

## 20. Checklist nuovo computer

La configurazione è completa quando:

* [ ] repository clonato;
* [ ] branch `main`;
* [ ] working tree pulito;
* [ ] `npm install` completato;
* [ ] `.env.local` ricreato in modo sicuro;
* [ ] `npm run check` verde;
* [ ] `npm run build` verde;
* [ ] `npm run dev` avvia il sito;
* [ ] Codex riconosce `AGENTS.md`;
* [ ] Java 21 disponibile, se si lavora sul mobile;
* [ ] `npm run mobile:build` verde, se necessario;
* [ ] Android Studio configurato, se necessario.

---

## 21. Regola principale per il ripristino

Il repository GitHub è la fonte del codice.

`AGENTS.md` è la fonte persistente del contesto operativo per gli agenti.

I secret vanno trasferiti separatamente e mai tramite Git.

Se il repository, i test e le variabili ambiente sono corretti, non è necessario ricostruire manualmente database, architettura o pipeline già operative.
