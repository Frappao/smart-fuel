# Pagine locali e SEO

Dettagli spostati da `AGENTS.md`, che resta il punto di partenza e contiene le
regole da non violare. Se questo file non corrisponde al codice, vale il codice:
aggiornalo nella stessa modifica.

- JSON-LD goes through `components/ui/JsonLdScript.tsx` (escapes `<`, `>`,
  `&`), never `JSON.stringify` inside `dangerouslySetInnerHTML`: city pages
  embed MIMIT station names.
- `/prezzi-carburanti` and `/prezzi-carburanti/[citta]` — local SEO pages for
  every municipality with priced stations (~5,300), from the generated catalog
  `lib/cities/municipalities.generated.json` (`npm run cities:generate`, read
  only on Supabase; rerun when MIMIT adds municipalities). Unknown slugs return
  404, alternative slugs (`reggio-nell-emilia`) redirect 308 to the canonical
  one. The 125 cities in `lib/cities/popularCities.ts` keep their published
  slugs and names and are the only ones with the daily price trend from
  `city_fuel_price_daily` (the snapshot passes their MIMIT names).
- `/prezzi-carburanti/provincia/[provincia]` (prices per municipality, from
  `lib/stations/getProvinceFuelSummary.ts`) and
  `/prezzi-carburanti/regione/[regione]` (static) — hubs that link the
  municipality pages. Province codes and regions: `lib/cities/italianProvinces.ts`.
- Municipality and province pages are dynamic (`force-dynamic`) and cached 6 h
  by the Vercel CDN through `Vercel-CDN-Cache-Control` in `next.config.ts`. Do
  not put them back on ISR: every regeneration stores the page four times (HTML,
  RSC and two segments) and crawlers visiting ~5,300 pages used 75% of the
  Hobby plan's 200,000 ISR writes (December 2026; over the limit Vercel pauses
  the project). `htmlLimitedBots: /.*/` keeps title and canonical in `<head>`
  on these dynamic pages.
- Municipalities with a single station (~2,240) are `noindex, follow` and out of
  the sitemap, because there is nothing to compare: `isMunicipalityIndexable` in
  `lib/cities/municipalities.ts` decides both. The pages stay online and linked
  from provinces and nearby municipalities. Reason: after ~5,300 similar pages
  went live on 3 December 2026, Google impressions fell from ~350 to ~25 a day
  between 10 and 14 December, close to a spam and a core update (likely cause,
  not confirmed by Search Console).
- Every municipality page has “Conviene uscire da …?”
  (`components/cities/NearbyAlternatives.tsx`, logic in
  `lib/stations/nearbyAlternatives.ts`): self petrol and diesel stations within
  15 km cheaper than the cheapest one in town, each with the maximum one-way
  road distance at which going there and back still pays
  (`lib/calculation/breakEvenDistance.ts`, same net-liters formula, example 50 €
  and 6.5 L/100 km). The straight line is never used as the travel distance:
  it only proves that a station is *not* worth it when it already exceeds the
  limit. No Mapbox calls. The starting station is the one behind the minimum price
  at the top of the page; if it has no coordinates the fuel is hidden. Left out:
  prices older than 8 days, suspicious ones in town (rule below), outside prices
  more than 12% below the starting one, and outside stations that are suspicious
  in their own town (checked with one more small query only for prices more than
  4% below the starting one). On a database error the section is hidden. The filters run in the database to keep Supabase egress low.
- Suspicious prices (`lib/stations/suspiciousPrices.ts`, applied in
  `getCityStations`): on municipality pages a petrol or diesel price more than
  12% below the median self price of the town stays in the station list with the
  note “Prezzo da verificare” and is left out of minimum, average and savings.
  At least three self prices are needed; LPG (real gaps are wider) and Livigno
  (tax-free) are never flagged. Province pages (`getProvinceFuelSummary`) use the
  same rule per municipality; their totals also drop prices more than 12% below
  the province median, because towns with one or two prices cannot be judged
  locally. Not applied to the daily history in `city_fuel_price_daily` or to the
  calculator ranking.
- Outdated prices (`lib/stations/outdatedPrices.ts`, same places as the
  suspicious ones): a price not communicated for more than 8 days stays in the
  station list with the note “Prezzo fermo al …” and is left out of minimum,
  average and savings, as long as the town (or the province, for its totals) has
  a recent price for the same fuel and service. Otherwise the old prices are kept.
- The sitemaps have no `lastmod`: it was the build time, identical on every page.
  Add it back only with a real per-page date.
- SEO: metadata, canonical URLs, `app/sitemap.ts` (pages, regions,
  provinces), `app/prezzi-carburanti/sitemap.ts` (municipalities), both listed
  in `app/robots.ts`, `app/opengraph-image.tsx`.
