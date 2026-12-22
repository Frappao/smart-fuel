# Import dei dati MIMIT

Dettagli spostati da `AGENTS.md`, che resta il punto di partenza e contiene le
regole da non violare. Se questo file non corrisponde al codice, vale il codice:
aggiornalo nella stessa modifica.

Official data from MIMIT Open Data, code in `lib/mimit/`: download CSVs (30 s
timeout, 3 retries), parse, import stations then prices in batches, upsert,
remove obsolete rows only after a successful import. Do not rebuild it without
a verified bug. Never edit fuel prices in the database by hand.

Prices are written through `public.upsert_fuel_prices_if_newer(p_rows)`: a
row's price changes only if its `communicated_at` is not older than the stored
one (the CSV is the previous day's extract and must not overwrite later
prices, e.g. live ones, see `docs/prezzi-live.md`); `updated_at` is always
bumped. The cleanup deletes rows not touched by the import, except those
communicated after the newest date in the file. `communicated_at` holds the
MIMIT Italian wall-clock time stored as UTC (no time zone): format it with
`timeZone: 'UTC'`, never `Europe/Rome`.

Two CSV import paths plus the live importer, all recorded in
`public.import_runs`:

1. **Vercel Cron** — `GET /api/cron/import-mimit`, schedule `0 8 * * *` (UTC),
   protected by `CRON_SECRET` (`Authorization: Bearer …`), region `fra1`,
   max duration 300 s, `source = 'mimit'`. MIMIT drops TCP connections from
   Vercel functions (even in `fra1`) and from non-European IPs, but answers
   the Supabase database server (AWS eu-central-1). So
   `lib/mimit/downloadMimitCsv.ts` tries the direct download once and then
   falls back to the `public.fetch_mimit_csv(dataset)` RPC, which downloads
   the CSV from the database through the `http` extension. Do not remove this
   fallback: without it the cron cannot download. When the import succeeds it
   also calls `snapshot_city_fuel_prices` for the city trend.
2. **Mac launchd agent** (secondary fallback) — `scripts/install-mimit-launchd.sh` installs
   `it.rifornio.import-mimit`, which runs `npm run import:mimit:local` every
   30 minutes and at login. It imports only when the MIMIT CSV `Last-Modified`
   is newer than the last successful CSV import (`lib/mimit/localImportSchedule.ts`,
   sources `mimit` and `mimit-mac` only: live runs must not count);
   `FORCE_MIMIT_IMPORT=1` forces it. `source = 'mimit-mac'`, log in
   `~/Library/Logs/rifornio-import-mimit.log`. It does **not** take the city
   price snapshot.
3. **Live prices** (`lib/mimit/live/`, `docs/prezzi-live.md`) — reads the
   undocumented API behind carburanti.mise.gov.it (`ospzApi`, one
   `search/area` call per region, ~21.6k stations in ~18 s) and upserts, via
   `upsert_fuel_prices_if_newer`, only stations that communicated after the
   latest stored price minus 60 minutes. Never deletes. The API refuses AWS
   (Supabase database, Vercel functions), so it runs from the Mac:
   `npm run import:mimit:live` (`MIMIT_LIVE_DRY_RUN=1` reads without writing),
   launchd agent `it.rifornio.import-mimit-live` every 10 minutes
   (`scripts/install-mimit-launchd.sh --live`), `source = 'mimit-live'`, log in
   `~/Library/Logs/rifornio-import-mimit-live.log`. The API gives one date per
   station, used as `communicated_at` for all its fuels.
   **Status (checked 2026-12-22): the launchd agent is not installed, by
   Francesco's choice.** Live prices arrive only when the command is run by hand;
   do not install the agent without an explicit request.

MIMIT publishes prices as of 8:00 of the previous day, so the “stale prices”
warning starts at 72 hours. Typical import: ~24k stations, ~93k prices,
~76 s.

Vitest excludes `.claude/**`, otherwise worktrees run the local import once per
copy.
