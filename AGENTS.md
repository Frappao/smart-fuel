<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Rifornio — Agent Instructions

Last reviewed: 2026-12-03. When something here disagrees with the code or the
database, trust the code/database and update this file.

## Project identity

- Public product name: **Rifornio** — https://rifornio.it
- Claim: “Fai rifornimento dove conviene davvero.”
- Technical names still use the old Fuel Smart / smart-fuel naming: package
  `fuel-smart`, GitHub `Frappao/smart-fuel`, Vercel project `smart-fuel`,
  Supabase project `fuel-smart`, branch `main`.
- Do not rename technical identifiers only for branding.

## Product goal and core ranking

Rifornio finds the station that is actually worth reaching, considering both
the fuel price and the fuel burned to get there.

```
litersPurchased  = refuelAmount / pricePerLiter
travelFuelLiters = travelDistanceKm * consumptionLitersPer100Km / 100
netFuelLiters    = litersPurchased - travelFuelLiters
```

The station with the highest `netFuelLiters` wins (on ties, the nearer one).
Never replace this with sorting by price, geographic distance or nominal cost.

- Nearby search: `travelDistanceKm = (distanceMeters / 1000) * 2`
  (MVP assumption: return trip ≈ outbound trip).
- Nearby candidates (Mapbox Matrix takes 20): never the 20 nearest. The client
  sends `refuelAmount` and `consumption` to `/api/nearby-stations`, which reads
  every priced station in the 15 km radius (up to 1,000) and keeps the 20 with
  the highest upper bound of net liters (straight-line round trip, a road is
  never shorter): `selectCandidatesByNetFuel`. In Rome the 20 nearest sit
  within ~1 km and the real winner was often left out (≈3.5 L lost on 50 €,
  simulated on 25 points, 3/12/2026).
- Route search: subtract only the fuel for the extra road detour compared with
  the base origin → destination route.

Shared logic (do not duplicate in web or mobile components):

- `lib/calculation/calculateConvenience.ts`
- `lib/calculation/rankNearbyStations.ts` — candidate validation and
  selection by net-liters upper bound, order preservation, `destinationIndex` mapping, per-candidate missing routes,
  round trip, descending `netFuelLiters`, display names.
- `lib/calculation/rankStationsAlongRoute.ts` — route/detour ranking.
- `lib/calculation/calculateChargingConvenience.ts` and
  `rankNearbyChargers.ts` — the same rule for electric charging (below).

## Electric charging (Elettrico)

“Carburante / Elettrico” switch at the top of the calculator
(`components/calculation/FuelSearchCalculator.tsx`); Elettrico renders
`components/electric/ElectricCalculator.tsx` (nearby only, web only for now:
not in the price map, the trip mode or the Android app).

```
kWhPurchased    = chargeAmount / pricePerKWh
travelEnergyKWh = roadDistanceKm * 2 * consumptionKWhPer100Km / 100
netEnergyKWh    = kWhPurchased - travelEnergyKWh
```

- Data: PUN (Piattaforma Unica Nazionale dei punti di ricarica, GSE),
  read live on every search by `GET /api/nearby-chargers`, nothing stored in
  the database. Undocumented API behind piattaformaunicanazionale.it:
  Cognito guest credentials + SigV4 (`lib/ev/punClient.ts`); search returns
  charge points (EVSE) with real-time status, `/v1/chargepoints/group`
  (max 100) gives operator, address, connectors, power. Reachable from AWS
  (checked 3/12/2026). The PUN gets only the search area, rounded to ~1 km.
- Prices: operators published an ad hoc €/kWh price for only ~2–5% of points.
  `lib/ev/punTariffs.ts` recovers them per area through the PUN price-band
  filter (to the cent, rounded down), cached in memory 1 h per area.
- Operator list prices (`lib/ev/operatorTariffs.ts`): the pay-per-use price
  without subscription that an operator publishes on its official page, per
  power band, with `sourceUrl` and `checkedOn` shown to the user. Today
  Enel X Way (`ITENX`, day/night 20:00–6:59 Europe/Rome) and Plenitude /
  Be Charge (`ITPLN`, `ITBEC`). The operator comes from the EVSE ID (eMI3
  party = first 5 characters without `*`). Operators with per-station or
  dynamic prices (Atlante, Ionity, Electra, A2A, Tesla, …) stay out.
  Re-check the pages at least monthly and update `checkedOn`. The power band
  of each point comes from 6 PUN searches with the power filter
  (`lib/ev/punPowerBands.ts`), cached like the tariffs (`lib/ev/areaCache.ts`,
  1 h per ~2 km area). Coverage on 3/12/2026: Saronno 10 → 207 priced
  stations, Roma 34 → 755.
- Price of a station: its PUN price (per point, wins over the list price for
  that point), else the list price; then the lower of that and the price the
  user types (their card/subscription). Without any price it is not ranked.
  `priceSource` is `pun`, `listino` or `user`. Never invent or estimate
  prices.
- Candidates: stations (EVSEs grouped by coordinates) with a free point
  (unless the user turns it off), top by net-kWh upper bound on straight
  line, then Mapbox Matrix and final ranking server-side.
- Unpriced stations are never hidden: the 3 nearest without a price go in
  the same Matrix call (20 destinations in all) and the response returns
  them in `unpriced` when their road distance is shorter than the winner's;
  with no priced station at all, the 5 nearest. The UI shows them as “Più
  vicine, ma senza prezzo pubblicato”, outside the ranking.

## Fuels and service

- UI: Benzina, Gasolio, GPL; Self / Servito.
- Backend MIMIT values must stay `Benzina`, `Gasolio`, `GPL` (never `Diesel`).
- Self → `isSelf = true`; Servito → `isSelf = false`.
- See `lib/fuels/supportedFuelTypes.ts`.

## Stack

Node.js ≥ 20 (24 supported), npm, Next.js 16 App Router, React 19, TypeScript,
Tailwind CSS 4, `motion` (animations), Three.js (3D simulator), Supabase
(Postgres 17 + PostGIS, Auth), Mapbox (Geocoding, Directions, Matrix),
Vitest + Testing Library + jsdom, Capacitor 8 + Vite 8 (mobile), Vercel
(region `fra1`), `@vercel/analytics`.

Do not replace the stack or add dependencies without a concrete reason.

## Architecture

```
WEB     Next.js App Router → browser geolocation (or typed address)
        → Rifornio API routes → Supabase/PostGIS pre-filter (top 20 by net-liters bound)
        → Mapbox Matrix (server-side) → shared ranking → results

MOBILE  React + Vite in mobile/ → Capacitor → native geolocation
        → HTTPS API at https://rifornio.it → same backend and ranking
        → external navigation app
```

The Next.js app is both website and backend. The mobile app must never contain
backend secrets.

### Repository map

- `app/` — pages and API routes (`app/api/*/route.ts`).
- `components/` — web UI, grouped by area: `calculation` (main calculator,
  refuel form), `electric` (charging calculator), `trip` (route search), `map` (results map), `account`
  (Supabase Auth, saved vehicles, account panel), `navigation` (“Apri con”
  picker), `cities`, `hero`, `3d`, `ads`, `analytics`, `share`,
  `mobile-promo`, `location`, `motion`, `ui`.
- `lib/` — logic: `calculation`, `mimit`, `ev` (PUN charge points), `maps` (Mapbox), `stations`,
  `supabase`, `vehicles`, `account`, `navigation`, `cities`, `fuels`,
  `location`, `api`, `analytics` (consent, UTM campaign, product events).
- `mobile/src/` — Capacitor app (calculator, trip, navigation, footer).
- `android/`, `ios/` — Capacitor native projects (focus is Android).
- `supabase/` — `schema.sql` and `migrations/`.
- `scripts/` — local MIMIT import, launchd installer, YouTube uploader
  (`youtube-upload.ts`).
- `docs/` — `google-play-release.md`, `vehicle-accounts.md`, `utm.md`
  (campaign link convention and event list), `youtube.md` (channel and
  upload script), `prezzi-live.md` (live MIMIT prices API: reachability,
  design, hosting options; importer implemented, runs from the Mac).
- `reviews/` — local review notes (untracked).

## Pages

- `/` — calculator (“Vicino a me” / “Lungo un percorso”) with the
  “Prezzi dei distributori” map (`components/map/PriceExploreMap.tsx`):
  before any calculation it shows neutral price tags for every station in the
  visible area. On mobile (< lg) the homepage opens on the map full screen
  with a bottom sheet and a big “Calcola dove conviene” button that swaps in
  the calculator (`components/home/HomeMobileStage.tsx`, motion animations,
  “Mappa prezzi” goes back); on desktop the map is the sticky right column
  (`components/map/PriceExploreMapCard.tsx`). The map follows the form's
  fuel and Self/Servito and loads prices from `/api/nearby-stations` as the
  map moves, with `spread=true`: up to 200 stations spread over the whole
  visible area (`lib/stations/spreadStations.ts`) plus `complete` and
  `coveredRadiusMeters`; zooming in requests a denser sample. Old servers
  without `spread` still work (nearest stations). It never highlights the cheapest
  station. On the website the map asks for the location as soon as it opens
  (unless the permission is already denied) and centers on it; the Android
  app only centers when the permission is already granted
  (`shouldLocateOnOpen` prop). After a nearby calculation the full-width results view shows the
  net-liters winner with its road route; trip results use the right column.
  The map core is `PriceExploreMap.tsx` (plain CSS in `price-map.css`, shared
  with the Capacitor app).
  MapLibre helpers (CDN loader, marker host, collisions, Italian labels) live
  in `components/map/maplibre.ts`: give MapLibre a host element and put
  scale/transition on its child, or markers drift during pan and zoom.
- `/prezzi-carburanti` and `/prezzi-carburanti/[citta]` — local SEO pages for
  every municipality with priced stations (~5,300), from the generated catalog
  `lib/cities/municipalities.generated.json` (`npm run cities:generate`, read
  only on Supabase; rerun when MIMIT adds municipalities). Unknown slugs return
  404, alternative slugs (`reggio-nell-emilia`) redirect 308 to the canonical
  one. The 125 cities in `lib/cities/popularCities.ts` keep their published
  slugs and names, are prerendered at build and are the only ones with the
  daily price trend from `city_fuel_price_daily` (the snapshot passes their
  MIMIT names); the others render on first visit (ISR, 6 h).
- `/prezzi-carburanti/provincia/[provincia]` (prices per municipality, from
  `lib/stations/getProvinceFuelSummary.ts`) and
  `/prezzi-carburanti/regione/[regione]` (static) — hubs that link the
  municipality pages. Province codes and regions: `lib/cities/italianProvinces.ts`.
- `/come-funziona`, `/il-progetto`, `/guide/distributore-piu-lontano`,
  `/guide/consumo-auto-convenienza`, `/esperienza-3d`.
- `/privacy`, `/cookie`, `/supporto`.
- SEO: metadata, canonical URLs, `app/sitemap.ts` (pages, regions,
  provinces), `app/prezzi-carburanti/sitemap.ts` (municipalities), both listed
  in `app/robots.ts`, `app/opengraph-image.tsx`.

Support contact: the address shown on `/supporto`. Do not change contact
details without Francesco confirming the new address.

## API routes

| Route | Purpose |
| --- | --- |
| `GET /api/nearby-stations` | PostGIS pre-filter (`nearby_stations` RPC); with `refuelAmount`+`consumption` the calculator candidates, with `spread=true` the price map sample |
| `POST /api/route-matrix` | Mapbox Matrix, max 20 destinations |
| `POST /api/route-path` | Road route to the winner, display only, max 50 km straight-line |
| `POST /api/geocode` | Address search (Mapbox Geocoding) |
| `POST /api/trip-stations` | Stations along a route (`stations_along_route` RPC) |
| `GET /api/nearby-chargers` | Electric: live PUN charge points + Mapbox Matrix, ranked by net kWh (server-side) |
| `GET /api/latest-price-update` | Fresh “Prezzi aggiornati al …” date (read in the browser, the homepage is ISR) |
| `GET /api/price-freshness` | Freshness check (72/96 h thresholds) |
| `GET /api/cron/import-mimit` | Daily MIMIT import (Vercel Cron) |
| `POST /api/app-waitlist` | App beta email signup |
| `POST /api/account/delete` | Deletes the user identified by their Supabase access token |

Rules:

- Route Matrix results are associated by `destinationIndex`, never by name or
  coordinates. PostGIS straight-line distance is never the final travel
  distance.
- Mapbox calls are server-side only. The production endpoints are protected by
  a Vercel WAF rate limit (one custom rule, 20 requests/min per IP: POST
  `route-matrix`, `trip-stations`, `geocode`, `route-path` and GET
  `nearby-chargers`): do not remove or bypass it without an explicit task.
  A new endpoint that calls Mapbox or the PUN belongs in that rule.
- `lib/maps/getRouteMatrix.ts` (Google Routes, `GOOGLE_MAPS_API_KEY`) is
  legacy, used only by integration/comparison tests. Production uses Mapbox.

## MIMIT data pipeline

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

MIMIT publishes prices as of 8:00 of the previous day, so the “stale prices”
warning starts at 72 hours. Typical import: ~24k stations, ~93k prices,
~76 s.

Vitest excludes `.claude/**`, otherwise worktrees run the local import once per
copy.

## Supabase

- Server: `lib/supabase/server.ts` (`NEXT_PUBLIC_SUPABASE_URL` +
  `SUPABASE_SECRET_KEY`, server-only, bypasses RLS).
- Browser: `lib/supabase/client.ts` (`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`),
  used for Auth and the user's own `user_vehicles`.
- Calculation preferences of logged-in users live in auth user metadata
  (`lib/account/accountPreferences.ts`); anonymous users keep form values only
  in `localStorage` (`lib/vehicles/refuelPreferences.ts`; electric form:
  `lib/vehicles/chargingPreferences.ts`).

### Schema and migrations

`supabase/schema.sql` is the idempotent bootstrap. Incremental files in
`supabase/migrations/`:

| Migration | Production (checked 2026-11-11) |
| --- | --- |
| `20260930_add_stations_along_route.sql` | applied |
| `202610210001_user_vehicles.sql` | applied |
| `202610230001_app_waitlist.sql` | applied (2026-11-11) |
| `202611080001_import_runs.sql` | applied |
| `202611100001_city_fuel_price_daily.sql` | applied |
| `202611110001_mimit_csv_relay.sql` | applied (2026-11-11) |
| `202611290001_upsert_fuel_prices_if_newer.sql` | applied (2026-11-29) |

Migrations are applied manually (Supabase SQL Editor, in chronological order)
or with a linked Supabase CLI. Agents must not apply migrations or write to the
production database without an explicit request.

### RLS rules

- RLS enabled on every table.
- Server-only tables (`app_waitlist`, `import_runs`, `city_fuel_price_daily`):
  `revoke all … from public, anon, authenticated`; access only through API
  routes.
- User-owned tables (`user_vehicles`): policies on
  `(select auth.uid()) = user_id`.
- Reference tables (`stations`, `fuel_prices`): no writes from anon or
  authenticated, ever.

## Navigation

Users choose the navigation app with the “Apri con” picker
(`lib/navigation/navigationApps.ts`, `components/navigation/`), stored in
`localStorage` key `rifornio_navigation_app_v1` (same key in the app). Web:
Google Maps, Apple Maps, Waze (default Apple Maps on Apple devices, Google Maps
elsewhere). App: Google Maps and Waze, Apple Maps only on iOS. On trips only
Google Maps keeps the stop; Apple Maps and Waze go straight to the station.
External navigation is intentional: no native map SDK.

## Advertising

- One Adsterra 300×250 banner (`components/ads/AdSlot.tsx`), shown only when
  `NEXT_PUBLIC_ADS_ENABLED=true`, placed above the refuel form in
  `FuelSmartCalculator`.
- No other formats (Native, Popunder, Social Bar, Smartlink) and nothing
  between ranking results without an explicit product request.
- `public/ads.txt` exists; the official Adsterra record must come from the
  Adsterra dashboard — never invent it.
- Ads must never affect the ranking. Before touching ad code, check consent,
  privacy/cookie disclosures and runtime behavior.

## Analytics

- Google Analytics 4 with consent banner:
  `components/analytics/AnalyticsConsent.tsx` (folder name exactly
  `components/analytics/`, no trailing space). Do not rewrite the gtag wrapper
  without a verified bug. GA4 loads only after "Accetta Analytics" (basic
  Consent Mode v2: ad signals always denied, Google Signals off).
- Consent store: `lib/analytics/consent.ts` (localStorage
  `rifornio-analytics-consent`). "Preferenze cookie"
  (`components/analytics/CookiePreferencesButton.tsx`, in the home footer,
  `/cookie` and `/privacy`) reopens the banner; revoking sets
  `ga-disable-<id>`, updates consent to denied and deletes `_ga*` cookies.
- Product events go only through `trackEvent` in
  `lib/analytics/trackEvent.ts` (typed params, no coordinates, addresses,
  email or exact consumption): `search_performed`, `station_viewed`,
  `navigation_started`, `vehicle_set`, `app_download_click`,
  `app_waitlist_signup`, `share_calculation`. Never call `window.gtag`
  directly. Event list and UTM convention: `docs/utm.md`.
- Campaign: `lib/analytics/campaign.ts` keeps the first `utm_*` of the visit
  in memory (sessionStorage `rifornio_campaign_v1` only after consent) and
  passes it to GA4 as `page_location` when consent comes after a page change.
  `buildPlayStoreUrl()` adds the campaign as Google Play `referrer`.
- Vercel Web Analytics, cookieless:
  `components/analytics/VercelWebAnalytics.tsx`. `beforeSend` keeps only the
  path plus `condividi` and `utm_*` parameters. The consent banner governs
  only GA4. The current Vercel plan has no custom events and no UTM
  breakdown, so events are sent to GA4 only.
- The Android app has no analytics yet (`trackEvent` is a no-op there).
  Planned: Firebase Analytics with an in-app consent screen, before the first
  Google Play upload (update Data Safety accordingly).
- Any new browser storage or tracking must be reflected in `/privacy` and
  `/cookie`.

## Android app

- Application ID `it.rifornio.app`, name “Rifornio”.
- Supports native geolocation, the same “Prezzi dei distributori” map as the
  site, opening full screen with a bottom sheet and a big “Calcola dove
  conviene” button that swaps in the calculator (same phases and animations
  as the mobile site: `components/home/useMapCalculatorStage.ts`;
  `mobile/src/MobilePriceMap.tsx`, shared core
  `components/map/PriceExploreMap.tsx` + `components/map/price-map.css`),
  nearby and trip ranking, custom origin, external navigation with app
  choice, privacy/support links.
- Location only on explicit action (submit, or “La mia posizione” on the
  price map); if the permission is already granted the map centers once on
  open (`hasMobileLocationPermission` only checks, never prompts). No
  `watchPosition`, no background location, no location history.
- Permissions: `INTERNET`, `ACCESS_COARSE_LOCATION`, `ACCESS_FINE_LOCATION`
  (plus `<queries>` for navigation apps). No background location without an
  explicit product requirement.
- Release steps and store texts: `docs/google-play-release.md`.

### Google Play status

Focus is Google Play, not the App Store (do not start iOS release work unless
asked). Developer account exists; no release uploaded yet. Pending: physical
device verification, Data Safety, Android privacy review, store screenshots,
release signing, App Bundle, closed testing, production access.

Data Safety working classification: approximate and precise location collected
and shared, purpose app functionality. Verify current Google Play wording and
provider behavior before submitting; do not finalize from assumptions.

## Not in scope unless explicitly requested

- social or complex profile features (basic Auth, saved vehicles and account
  panel exist);
- native map SDK in the app;
- search history or favorites;
- push notifications;
- background location;
- new monetization or ad formats;
- unrelated architectural refactors.

## Development

```
npm run dev                 # http://localhost:3000
npm run build
npx tsc --noEmit
npm test                    # or: npx vitest run <file>
npx eslint <changed-files>
git diff --check
npm run mobile:build | mobile:sync | mobile:open:android
npm run youtube:auth        # one-time OAuth for the @rifornio channel
npm run youtube:upload -- <video.mp4> [--meta file.json] [--dry-run]
npm run cities:generate     # regenerate the municipality catalog (read only)
npm run import:mimit:live   # live MIMIT prices (writes; MIMIT_LIVE_DRY_RUN=1 to only read)
graphify update .           # refresh the code map in graphify-out/ (local CLI on the Mac, AST only; see CLAUDE.md)
```

`youtube:upload` publishes to the real YouTube channel: run it only when
Francesco asks, and use `--dry-run` to check metadata first. Credentials live
in `~/.config/rifornio/` (never in the repo); see `docs/youtube.md`.

Integration tests run only with env flags: `RUN_SUPABASE_INTEGRATION`,
`RUN_GOOGLE_ROUTES_INTEGRATION`, `RUN_ROUTE_PROVIDERS_COMPARISON`,
`RUN_ROUTE_TRIP_INTEGRATION`, `RUN_ROUTE_TRIP_AUDIT`,
`RUN_MIMIT_INTEGRATION`, `RUN_FULL_MIMIT_IMPORT`, `RUN_LOCAL_MIMIT_IMPORT`,
`RUN_LIVE_MIMIT_IMPORT` (used by `import:mimit:live`),
`RUN_GENERATE_MUNICIPALITIES` (used by `cities:generate`).
`RUN_FULL_MIMIT_IMPORT`, `RUN_LOCAL_MIMIT_IMPORT` and `RUN_LIVE_MIMIT_IMPORT` write to the configured
Supabase database: never run them casually or against an unknown environment.

## Secrets

Never commit, print or expose: `SUPABASE_SECRET_KEY`, `MAPBOX_ACCESS_TOKEN`,
`GOOGLE_MAPS_API_KEY`, `CRON_SECRET`, `.env.local`, `.env.test`, `.vercel/`,
Android keystores and `keystore.properties`. Use `.env.example` to know which
variables exist. Public IDs (GA4, ad placements) are not secrets but avoid
duplicating them.

## Working rules for agents

1. `git status` first; never assume a clean tree.
2. Read the relevant files before changing them.
3. Make the smallest reasonable change; preserve behavior unless the task
   changes it.
4. Run targeted tests, `tsc`, ESLint on changed files, `git diff --check`.
   Compiling is not done.
5. Summarize exactly what changed.
6. Commit or push only when asked. A push to `main` deploys to production.

Do not replace working architecture, rename identifiers for aesthetics, add
speculative refactors, silently change ranking behavior, or make legal/privacy
claims without verified support.

## Current priorities

1. Android physical device verification for the Google Play account.
2. Make the city price snapshot run also after a successful Mac import (today
   only the Vercel cron takes it; since 2026-11-11 it downloads through the
   database, so this matters only on days when the cron fails).

Otherwise prefer small reliability, data-quality, documentation and
release-readiness tasks over new product scope.
