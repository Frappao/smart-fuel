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

function roundPrice(value: number): number {
  return Math.round(value * 100) / 100
}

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

/**
 * Prezzo al centesimo di ogni punto con tariffa: una query per sapere se
 * ce ne sono, poi fasce da 10 centesimi, poi fasce da 1 centesimo solo dove
 * ci sono punti. Le fasce finiscono a ...99 così non si sovrappongono.
 */
export async function collectTariffsByBands(searchBand: TariffBandSearch): Promise<Map<string, number>> {
  const tariffs = new Map<string, number>()
  const priced = await searchBand({ min: 0, max: MAX_PRICE })

  if (priced.length === 0) return tariffs

  const tenths = Array.from({ length: Math.round(MAX_PRICE * 10) }, (_, index) => roundPrice(index / 10))
  const tenthCounts = await mapWithConcurrency(tenths, CONCURRENCY, async (min) =>
    (await searchBand({ min, max: min + 0.0999 })).length)

  const cents = tenths
    .filter((_, index) => tenthCounts[index] > 0)
    .flatMap((tenth) => Array.from({ length: 10 }, (_, index) => roundPrice(tenth + index / 100)))

  await mapWithConcurrency(cents, CONCURRENCY, async (min) => {
    const evseIds = await searchBand({ min, max: min + 0.0099 })
    for (const evseId of evseIds) tariffs.set(evseId, min)
  })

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
