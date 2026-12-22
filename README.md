# Rifornio

[rifornio.it](https://rifornio.it) — Fai rifornimento dove conviene davvero.

Trova il distributore che conviene raggiungere, considerando il prezzo del
carburante, quello consumato per arrivarci e il costo d'uso dell'auto. I prezzi
sono quelli ufficiali del MIMIT.

Il repository contiene il sito e il backend (Next.js) e l'app Android
(Capacitor). I nomi tecnici usano ancora il vecchio nome `smart-fuel`.

## Avvio

Serve Node.js 24.

```bash
npm install
cp .env.example .env.local   # poi inserisci i valori reali
npm run dev                  # http://localhost:3000
```

Prima di proporre una modifica:

```bash
npm run check                # tipi, lint, test
```

## Documentazione

- [AGENTS.md](AGENTS.md) — regole di lavoro, architettura, API, database
- [docs/](docs/) — guide per area
- [README_RESTORE.md](README_RESTORE.md) — configurazione su un nuovo computer

Un push su `main` va in produzione.
