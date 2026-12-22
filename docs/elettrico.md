# Ricarica elettrica (Elettrico)

Dettagli spostati da `AGENTS.md`, che resta il punto di partenza e contiene le
regole da non violare. Se questo file non corrisponde al codice, vale il codice:
aggiornalo nella stessa modifica.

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
  filter (to the cent, rounded down), cached in memory 1 h per area (radius
  rounded up to the km). Bands are halved and only the lower half is queried,
  so the number of calls follows the distinct prices in the area: on
  22/12/2026 Milano 27, Saronno 15, Roma 25 km 36 (56, 46 and 66 with the old
  fixed bands, same prices). A new area costs those calls plus 6 for the power
  bands, 1 search and 1 for the details.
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
