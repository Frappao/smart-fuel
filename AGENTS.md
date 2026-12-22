<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Rifornio — Agent Instructions

Last reviewed: 2026-12-22. When something here disagrees with the code or the
database, trust the code/database and update this file.

Keep this file under ~17 KB: it is loaded in every session. Only rules that must
not be broken and pointers belong here; details, history and measurements go in
`docs/`.

## Working rules for agents

1. `git status` first; never assume a clean tree. Never discard uncommitted work
   you did not create (`checkout`, `restore`, `stash`, `reset`).
2. Read the relevant files before changing them, and the guide in the table
   below for the area you touch.
3. Make the smallest reasonable change; preserve behavior unless the task
   changes it. No speculative refactors, no renames for aesthetics.
4. Verify with `npm run check` (types, lint, tests, whitespace). While working,
   run only the targeted tests. Compiling is not done.
5. Summarize exactly what changed and what was not verified.
6. Commit or push only when asked. A push to `main` deploys to production.
7. Never change the ranking silently, and never make legal/privacy claims
   without verified support.

### Before touching an area, read

| Area | Guide |
| --- | --- |
| Ranking, usage cost, candidates | `docs/calcolo.md` |
| Electric charging, PUN, operator tariffs | `docs/elettrico.md` |
| Price map, homepage, MapLibre | `docs/mappa-prezzi.md` |
| City/province/region pages, sitemaps, JSON-LD | `docs/seo.md` |
| MIMIT import (cron, Mac, live) | `docs/mimit.md`, `docs/prezzi-live.md` |
| Accounts and saved vehicles | `docs/vehicle-accounts.md` |
| Analytics events, UTM links | `docs/utm.md` |
| Android release, Google Play, Data Safety | `docs/google-play-release.md` |
| YouTube uploads | `docs/youtube.md` |
| New computer setup | `README_RESTORE.md` |

## Project identity

- Public product name: **Rifornio** — https://rifornio.it
- Claim: “Fai rifornimento dove conviene davvero.”
- Technical names still use the old Fuel Smart / smart-fuel naming: package
  `fuel-smart`, GitHub `Frappao/smart-fuel`, Vercel project `smart-fuel`,
  Supabase project `fuel-smart`, branch `main`. Do not rename them only for
  branding.

## Core ranking

Rifornio finds the station that is actually worth reaching, considering the
fuel price, the fuel burned to get there and the cost of using the car.

```
litersPurchased  = refuelAmount / pricePerLiter
travelFuelLiters = travelDistanceKm * consumptionLitersPer100Km / 100
usageCostLiters  = travelDistanceKm * usageCostEurosPerKm / pricePerLiter
netFuelLiters    = litersPurchased - travelFuelLiters - usageCostLiters
```

- The station with the highest `netFuelLiters` wins (on ties, the nearer one).
  Never replace this with sorting by price, geographic distance or nominal cost.
- Nearby search: `travelDistanceKm = (distanceMeters / 1000) * 2` (return trip ≈
  outbound trip). Route search: only the extra road detour compared with the base
  origin → destination route.
- Nearby candidates (max 20 for Mapbox Matrix) are the 20 with the highest upper
  bound of net liters, never the 20 nearest.
- PostGIS straight-line distance is never the final travel distance. Route
  Matrix results are associated by `destinationIndex`, never by name or
  coordinates.
- `usageCostEurosPerKm` comes from the ACI table
  (`lib/calculation/vehicleUsageCost.ts`); it does not apply to electric yet.

Shared logic in `lib/calculation/` (do not duplicate in web or mobile
components): `calculateConvenience.ts`, `rankNearbyStations.ts`,
`rankStationsAlongRoute.ts`, `calculateChargingConvenience.ts`,
`rankNearbyChargers.ts`.

### Electric charging

Same rule in kWh: `netEnergyKWh = chargeAmount / pricePerKWh -
roadDistanceKm * 2 * consumptionKWhPer100Km / 100`. Web only, nearby only. Data
is read live from the PUN on every search and never stored. Never invent or
estimate prices; stations without a price stay outside the ranking but are
shown, not hidden.

### Fuels

- UI: Benzina, Gasolio, GPL; Self / Servito (`lib/fuels/supportedFuelTypes.ts`).
- Backend MIMIT values must stay `Benzina`, `Gasolio`, `GPL` (never `Diesel`).
  Self → `isSelf = true`; Servito → `isSelf = false`.

## Stack

Node.js 24, npm, Next.js 16 App Router, React 19, TypeScript, Tailwind CSS 4,
`motion`, Three.js, Supabase (Postgres 17 + PostGIS, Auth), Mapbox (Geocoding,
Directions, Matrix), MapLibre from unpkg, Vitest + Testing Library + jsdom,
Capacitor 8 + Vite 8 (mobile), Vercel (region `fra1`), `@vercel/analytics`.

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

- `app/` — pages and API routes (`app/api/*/route.ts`).
- `components/` — web UI by area. Main ones: `calculation` (calculator, refuel
  form), `electric`, `trip`, `map`, `home` (mobile stage), `account`,
  `navigation`, `cities`, `3d`, `ads`, `analytics`.
- `lib/` — logic by area: `calculation`, `mimit`, `ev` (PUN), `maps` (Mapbox),
  `stations`, `supabase`, `vehicles`, `account`, `navigation`, `cities`,
  `fuels`, `location`, `api`, `analytics`.
- `mobile/src/` — Capacitor app. `android/`, `ios/` — native projects.
- `supabase/` — `schema.sql` and `migrations/`.
- `scripts/` — MIMIT imports, launchd installer, YouTube uploader.
- `reviews/` — local review notes (untracked).

## Pages

- `/` — calculator (“Vicino a me” / “Lungo un percorso”, Carburante / Elettrico)
  with the price map. The map never highlights the cheapest station.
- `/prezzi-carburanti`, `/prezzi-carburanti/[citta]`,
  `/prezzi-carburanti/provincia/[provincia]`,
  `/prezzi-carburanti/regione/[regione]` — local SEO pages. Published slugs must
  not change.
- `/come-funziona`, `/il-progetto`, `/guide/distributore-piu-lontano`,
  `/guide/consumo-auto-convenienza`, `/esperienza-3d`, `/privacy`, `/cookie`,
  `/supporto`.
- JSON-LD goes through `components/ui/JsonLdScript.tsx`, never `JSON.stringify`
  inside `dangerouslySetInnerHTML`.
- Bumping MapLibre requires recomputing both SRI hashes in
  `components/map/maplibre.ts`, or the browser refuses the files.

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
| `GET /api/cron/import-mimit` | Daily MIMIT import (Vercel Cron, `CRON_SECRET`) |
| `POST /api/app-waitlist` | App beta email signup |
| `POST /api/account/delete` | Deletes the user identified by their Supabase access token |

- Mapbox calls are server-side only. The endpoints are protected by a Vercel WAF
  rate limit (one custom rule, 20 requests/min per IP: POST `route-matrix`,
  `trip-stations`, `geocode`, `route-path` and GET `nearby-chargers`): do not
  remove or bypass it without an explicit task. A new endpoint that calls Mapbox
  or the PUN belongs in that rule. The Hobby plan allows only that one rule, so
  `trip-stations` also has its own limit in code (5/min per IP, per instance:
  `lib/api/ipRateLimit.ts`).
- `lib/maps/getRouteMatrix.ts` (Google Routes) is legacy, used only by
  integration/comparison tests.

## MIMIT data

Daily CSV import from the Vercel cron (08:00 UTC), with a Mac launchd agent as
fallback. The live importer exists but its agent is not installed, by choice.

- Do not rebuild the pipeline without a verified bug. Never edit fuel prices in
  the database by hand.
- Prices are written only through `public.upsert_fuel_prices_if_newer`.
- MIMIT refuses Vercel functions: do not remove the fallback to the
  `public.fetch_mimit_csv` RPC.
- `communicated_at` is Italian wall-clock time stored as UTC: format it with
  `timeZone: 'UTC'`, never `Europe/Rome`.

## Supabase

- Server: `lib/supabase/server.ts` (`SUPABASE_SECRET_KEY`, server-only, bypasses
  RLS). Browser: `lib/supabase/client.ts` (publishable key), only for Auth and
  the user's own `user_vehicles`.
- Preferences of logged-in users live in auth user metadata
  (`lib/account/accountPreferences.ts`); anonymous users keep form values only in
  `localStorage` (`lib/vehicles/refuelPreferences.ts`, `chargingPreferences.ts`).

Migrations:

- `supabase/schema.sql` is the idempotent bootstrap; incremental files are in
  `supabase/migrations/`. Update both.
- They are applied manually (SQL Editor, chronological order) or with a linked
  Supabase CLI. Agents must not apply migrations or write to the production
  database without an explicit request.
- All files up to `202612050001_reference_tables_read_only.sql` are recorded as
  applied in production. Update this line when one is applied.
- A migration applied in production must be committed right away: if it is still
  untracked, tell Francesco.

RLS is enabled on every table:

- Server-only (`app_waitlist`, `import_runs`, `city_fuel_price_daily`):
  `revoke all … from public, anon, authenticated`; access only through API
  routes.
- User-owned (`user_vehicles`): policies on `(select auth.uid()) = user_id`.
- Reference (`stations`, `fuel_prices`): no writes from anon or authenticated,
  ever. No policies, and write grants revoked (TRUNCATE ignores RLS).

## Navigation

Users choose the app with the “Apri con” picker
(`lib/navigation/navigationApps.ts`), stored in `localStorage` key
`rifornio_navigation_app_v1` (same key in the app). Web: Google Maps, Apple Maps,
Waze (default Apple Maps on Apple devices, Google Maps elsewhere). App: Google
Maps and Waze, Apple Maps only on iOS. On trips only Google Maps keeps the stop;
Apple Maps and Waze go straight to the station. External navigation is
intentional: no native map SDK.

## Advertising

- One Adsterra 300×250 banner (`components/ads/AdSlot.tsx`), only when
  `NEXT_PUBLIC_ADS_ENABLED=true`, above the refuel form in `FuelSmartCalculator`.
- No other formats (Native, Popunder, Social Bar, Smartlink) and nothing between
  ranking results without an explicit product request. Ads never affect the
  ranking.
- The official `public/ads.txt` record must come from the Adsterra dashboard:
  never invent it.
- Before touching ad code, check consent, privacy/cookie disclosures and runtime
  behavior.

## Analytics

- GA4 loads only after “Accetta Analytics”
  (`components/analytics/AnalyticsConsent.tsx`, basic Consent Mode v2: ad signals
  always denied, Google Signals off). Do not rewrite the gtag wrapper without a
  verified bug.
- Consent store: `lib/analytics/consent.ts` (localStorage
  `rifornio-analytics-consent`). “Preferenze cookie” reopens the banner; revoking
  sets `ga-disable-<id>`, updates consent to denied and deletes `_ga*` cookies.
- Product events go only through `trackEvent` in `lib/analytics/trackEvent.ts`
  (typed params; no coordinates, addresses, email or exact consumption). Never
  call `window.gtag` directly.
- `lib/analytics/campaign.ts` keeps the first `utm_*` of the visit in memory
  (sessionStorage `rifornio_campaign_v1` only after consent) and passes it to GA4
  as `page_location`. `buildPlayStoreUrl()` adds it as Google Play `referrer`.
- Vercel Web Analytics is cookieless and outside the banner; `beforeSend` keeps
  only the path plus `condividi` and `utm_*`. The current plan has no custom
  events and no UTM breakdown, so events go to GA4 only.
- The Android app has no analytics yet (`trackEvent` is a no-op there). Planned:
  Firebase Analytics with an in-app consent screen, before the first Google Play
  upload (update Data Safety accordingly).
- Any new browser storage or tracking must be reflected in `/privacy` and
  `/cookie`.

## Android app

- Application ID `it.rifornio.app`, name “Rifornio”. Nearby and trip ranking,
  custom origin, price map shared with the site.
- Location only on explicit action; if the permission is already granted the map
  centers once on open. No `watchPosition`, no background location, no location
  history.
- Permissions: `INTERNET`, `ACCESS_COARSE_LOCATION`, `ACCESS_FINE_LOCATION` (plus
  `<queries>` for navigation apps).
- Focus is Google Play: do not start iOS release work unless asked. No release
  uploaded yet; do not finalize Data Safety from assumptions.

## Not in scope unless explicitly requested

- social or complex profile features (basic Auth, saved vehicles and account
  panel exist);
- native map SDK in the app;
- search history or favorites;
- push notifications;
- background location;
- new monetization or ad formats;
- unrelated architectural refactors.

## Commands

```
npm run check               # types + lint + tests + whitespace
npm run dev                 # http://localhost:3000
npm run build
npx vitest run <file>
npm run mobile:build | mobile:sync | mobile:open:android
npm run cities:generate     # municipality catalog (read only on Supabase)
npm run youtube:upload -- <video.mp4> [--meta file.json] [--dry-run]
npm run import:mimit:local  # WRITES to production
npm run import:mimit:live   # WRITES to production (MIMIT_LIVE_DRY_RUN=1 only reads)
graphify update .           # refresh the local code map after code changes (Mac only)
```

- `youtube:upload` publishes to the real channel: only when Francesco asks, with
  `--dry-run` first. `youtube:auth` is the one-time OAuth.
- Integration tests run only with env flags: `RUN_SUPABASE_INTEGRATION`,
  `RUN_GOOGLE_ROUTES_INTEGRATION`, `RUN_ROUTE_PROVIDERS_COMPARISON`,
  `RUN_ROUTE_TRIP_INTEGRATION`, `RUN_ROUTE_TRIP_AUDIT`, `RUN_MIMIT_INTEGRATION`,
  `RUN_GENERATE_MUNICIPALITIES`.
- `RUN_FULL_MIMIT_IMPORT`, `RUN_LOCAL_MIMIT_IMPORT` and `RUN_LIVE_MIMIT_IMPORT`
  write to the configured Supabase database: never run them casually or against
  an unknown environment.

## Secrets

Never commit, print or expose: `SUPABASE_SECRET_KEY`, `MAPBOX_ACCESS_TOKEN`,
`GOOGLE_MAPS_API_KEY`, `CRON_SECRET`, `.env.local`, `.env.test`, `.vercel/`,
Android keystores and `keystore.properties`, `~/.config/rifornio/`. Use
`.env.example` to know which variables exist, and update it when adding one.
Public IDs (GA4, ad placements) are not secrets but avoid duplicating them.

## Recurring checks

If one is overdue, tell Francesco; do not update values without the official
source.

| What | How often | Last check | Where |
| --- | --- | --- | --- |
| Operator charging prices | monthly | 2026-12-03 | `checkedOn` in `lib/ev/operatorTariffs.ts` |
| ACI usage cost table | March and September | September 2026 table | `lib/calculation/vehicleUsageCost.ts` |

## Current priorities

1. Android physical device verification for the Google Play account.
2. Make the city price snapshot run also after a successful Mac import (today
   only the Vercel cron takes it, so this matters only on days when the cron
   fails).

Otherwise prefer small reliability, data-quality, documentation and
release-readiness tasks over new product scope.
