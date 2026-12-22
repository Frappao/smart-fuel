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
  slugs and names, are prerendered at build and are the only ones with the
  daily price trend from `city_fuel_price_daily` (the snapshot passes their
  MIMIT names); the others render on first visit (ISR, 6 h).
- `/prezzi-carburanti/provincia/[provincia]` (prices per municipality, from
  `lib/stations/getProvinceFuelSummary.ts`) and
  `/prezzi-carburanti/regione/[regione]` (static) — hubs that link the
  municipality pages. Province codes and regions: `lib/cities/italianProvinces.ts`.
- SEO: metadata, canonical URLs, `app/sitemap.ts` (pages, regions,
  provinces), `app/prezzi-carburanti/sitemap.ts` (municipalities), both listed
  in `app/robots.ts`, `app/opengraph-image.tsx`.
