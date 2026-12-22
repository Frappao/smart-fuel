import 'server-only'

import { createPunAreaCache, type PunArea } from './areaCache'
import { searchPunEvses } from './punClient'

/**
 * Prezzi dell'energia (€/kWh) che gli operatori hanno comunicato alla PUN,
 * per punto di ricarica. La PUN non li espone nella mappa pubblica (sono
 * pochi: ~2.000 punti su ~82.000 al 3/12/2026) ma accetta un filtro per
 * fascia di prezzo: interrogando fasce sempre più strette si ricava il
 * prezzo di ogni punto, al centesimo (per difetto). È il prezzo "ad hoc",
 * cioè pagando direttamente senza abbonamento.
 *
 * Si calcola per la zona della ricerca: una query sulla zona risponde in
 * circa mezzo secondo, una su tutta Italia in 4-9 secondi. Il risultato
 * resta in memoria un'ora per zona.
 */
const MAX_PRICE = 1.5
const CONCURRENCY = 10

export type PunTariffMap = ReadonlyMap<string, number>

export type TariffBandSearch = (range: { min: number; max: number }) => Promise<string[]>

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length)
  let nextIndex = 0

  async function run() {
    while (nextIndex < items.length) {
      const index = nextIndex
      nextIndex += 1
      results[index] = await worker(items[index])
    }
  }

  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run))
  return results
}

/** Punti con prezzo compreso fra due centesimi, estremi inclusi. */
interface CentBand {
  minCent: number
  maxCent: number
  evseIds: string[]
}

/**
 * Prezzo al centesimo di ogni punto con tariffa: una query per sapere quali
 * punti ne hanno una, poi ogni fascia si divide a metà finché resta un solo
 * centesimo. Si interroga solo la metà bassa: i punti che mancano stanno in
 * quella alta. Così le query dipendono da quanti prezzi diversi ci sono nella
 * zona, non dall'ampiezza delle fasce. La metà bassa finisce a ...99, così
 * non si sovrappone a quella alta.
 */
export async function collectTariffsByBands(searchBand: TariffBandSearch): Promise<Map<string, number>> {
  const tariffs = new Map<string, number>()
  const priced = await searchBand({ min: 0, max: MAX_PRICE })
  let bands: CentBand[] = priced.length > 0
    ? [{ minCent: 0, maxCent: Math.round(MAX_PRICE * 100), evseIds: priced }]
    : []

  while (bands.length > 0) {
    const halves = await mapWithConcurrency(bands, CONCURRENCY, async ({ minCent, maxCent, evseIds }) => {
      const middleCent = Math.floor((minCent + maxCent) / 2)
      const lower = new Set(await searchBand({ min: minCent / 100, max: middleCent / 100 + 0.0099 }))

      return [
        { minCent, maxCent: middleCent, evseIds: evseIds.filter((evseId) => lower.has(evseId)) },
        { minCent: middleCent + 1, maxCent, evseIds: evseIds.filter((evseId) => !lower.has(evseId)) },
      ]
    })

    bands = []
    for (const band of halves.flat()) {
      if (band.evseIds.length === 0) continue
      if (band.minCent < band.maxCent) {
        bands.push(band)
        continue
      }
      for (const evseId of band.evseIds) tariffs.set(evseId, band.minCent / 100)
    }
  }

  return tariffs
}

const cache = createPunAreaCache<PunTariffMap>(
  'PUN tariffs',
  (area) => collectTariffsByBands(async (tariffRange) =>
    (await searchPunEvses({ ...area, tariffRange })).map((evse) => evse.evseId)),
  () => new Map(),
)

/**
 * Prezzi PUN dei punti nella zona. Non fallisce mai: senza prezzi la
 * ricerca funziona lo stesso con il listino o il prezzo dell'utente.
 */
export function getPunTariffsForArea(area: PunArea): Promise<PunTariffMap> {
  return cache.get(area)
}

/** Solo per i test. */
export function resetPunTariffsForTests() {
  cache.clear()
}
