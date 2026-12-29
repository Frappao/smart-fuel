# Mappa prezzi e homepage

Dettagli spostati da `AGENTS.md`, che resta il punto di partenza e contiene le
regole da non violare. Se questo file non corrisponde al codice, vale il codice:
aggiornalo nella stessa modifica.

## Website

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
  without `spread` still work (nearest stations). When no station is in view
  the map looks up the nearest ones within 20 km (`limit=20`, no `spread`):
  right after centering on the user's position it zooms out by itself until up
  to 6 of them fit, otherwise it offers “Mostra i più vicini”
  (`getViewToShowNearby`; on narrow screens it also moves halfway to the
  nearest one), so it never suggests an area is empty when the
  calculator (15 km) finds a station just outside the edge. It never highlights the cheapest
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
  MapLibre is loaded from unpkg at a pinned version (5.24.1, fixes
  CVE-2026-85061) with SRI hashes: when bumping it, recompute both hashes
  (command in the file) or the browser refuses the files.

## Android app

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
