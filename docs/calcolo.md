# Calcolo e candidati

Dettagli spostati da `AGENTS.md`, che resta il punto di partenza e contiene le
regole da non violare. Se questo file non corrisponde al codice, vale il codice:
aggiornalo nella stessa modifica.

## Usage cost

- `usageCostEurosPerKm` (`lib/calculation/vehicleUsageCost.ts`): tyres +
  maintenance/repairs from the ACI “costo medio di percorrenza” table
  (petrol 17 CVF, September 2026: 0.0165 + 0.0682 = 0.0847 €/km),
  depreciation and fuel excluded. Added on 5/12/2026 after a real case in
  Saronno: without it a station 46 km farther (A/R) won for 0.05 L (≈ 0.10 €).
  Re-check at each new ACI table (March and September). When a farther
  station would have won on fuel alone, the web result explains why it is
  not recommended (`findFartherStationNotWorthIt`). Not applied yet to the
  electric ranking (no comparable sourced value for EVs).

## Nearby candidates

- Nearby candidates (Mapbox Matrix takes 20): never the 20 nearest. The client
  sends `refuelAmount` and `consumption` to `/api/nearby-stations`, which reads
  every priced station in the 15 km radius (up to 1,000) and keeps the 20 with
  the highest upper bound of net liters (straight-line round trip, a road is
  never shorter): `selectCandidatesByNetFuel`. In Rome the 20 nearest sit
  within ~1 km and the real winner was often left out (≈3.5 L lost on 50 €,
  simulated on 25 points, 3/12/2026).

## Route search

- `POST /api/trip-stations` accepts at most 1,000 € and 50 L/100 km, like
  `/api/nearby-stations`: absurd values only multiplied the Mapbox calls.
- Every station that could still beat the verified winner gets a real Mapbox
  route through it, at most 10 per search (`MAX_VERIFIED_STATIONS`), in Matrix
  ranking order; the others keep their Matrix distance. Small amounts on long
  trips reach 10 with normal cars, so do not lower the cap without comparing
  the winners.
- Mapbox cost of one search: at most 11 Directions plus 40 Matrix elements
  (20 candidates × 2 legs).
