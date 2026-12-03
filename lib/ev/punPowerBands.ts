import 'server-only'

import { createPunAreaCache, type PunArea } from './areaCache'
import { POWER_BANDS, type PowerBand } from './operatorTariffs'
import { searchPunEvses } from './punClient'

/**
 * Fascia di potenza di ogni punto nella zona, per applicare il listino
 * dell'operatore. La ricerca PUN restituisce solo codice, posizione e stato:
 * la potenza si ricava con una query per fascia (filtro potenza, estremi
 * inclusi). Sei query da circa mezzo secondo, in parallelo, poi un'ora in
 * memoria per zona.
 */
export type PowerBandMap = ReadonlyMap<string, PowerBand>

async function loadPowerBands(area: PunArea): Promise<PowerBandMap> {
  const results = await Promise.all(
    POWER_BANDS.map(async (band) => ({
      band,
      evses: await searchPunEvses({ ...area, powerRangeKw: { min: band.minKw, max: band.maxKw } }),
    })),
  )
  const bands = new Map<string, PowerBand>()

  for (const { band, evses } of results) {
    for (const evse of evses) bands.set(evse.evseId, band)
  }

  return bands
}

const cache = createPunAreaCache<PowerBandMap>('PUN power bands', loadPowerBands, () => new Map())

/** Non fallisce mai: senza fasce si usano solo prezzo PUN e prezzo dell'utente. */
export function getPunPowerBandsForArea(area: PunArea): Promise<PowerBandMap> {
  return cache.get(area)
}

/** Solo per i test. */
export function resetPunPowerBandsForTests() {
  cache.clear()
}
