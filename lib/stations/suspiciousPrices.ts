// Prezzi di benzina e gasolio troppo bassi rispetto al resto della zona: quasi
// sempre errori di digitazione del gestore (gasolio a 1,198 con gli altri a 2,1).
// Vale solo per le pagine comune e provincia: il calcolatore non usa questo filtro.

import type { FuelPriceLike } from './fuelStats'

/** Sotto l'88% della mediana della zona il prezzo è da verificare. */
const MIN_PLAUSIBLE_PRICE_RATIO = 0.88
/** Con due soli prezzi non si può dire quale dei due sia sbagliato. */
const MIN_PRICES_TO_COMPARE = 3
/** Il GPL resta fuori: tra un impianto e l'altro differenze oltre il 12% sono normali. */
const CHECKED_FUELS = ['Benzina', 'Gasolio']
/** Zona extradoganale: i prezzi molto bassi sono veri. */
const TAX_FREE_CITIES = new Set(['LIVIGNO'])

export function isTaxFreeCity(cityName: string): boolean {
  return TAX_FREE_CITIES.has(cityName.trim().toUpperCase())
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

/**
 * Restituisce la funzione che riconosce i prezzi sospetti di una zona: un comune
 * oppure una provincia intera (`placeName` serve solo a esentare Livigno).
 * Il confronto è sempre con i self; la stessa soglia vale per il servito, che
 * di norma costa di più: se ci finisce sotto è sospetto a maggior ragione.
 */
export function createSuspiciousPriceCheck(
  placeName: string,
  stations: Array<{ prices: FuelPriceLike[] }>,
): (price: FuelPriceLike) => boolean {
  if (isTaxFreeCity(placeName)) return () => false

  const prices = stations.flatMap((station) => station.prices)
  const lowestPlausible = new Map<string, number>()
  for (const fuelType of CHECKED_FUELS) {
    const selfPrices = prices
      .filter((p) => p.fuelType === fuelType && p.isSelf && p.price > 0)
      .map((p) => p.price)
    if (selfPrices.length < MIN_PRICES_TO_COMPARE) continue
    lowestPlausible.set(fuelType, median(selfPrices) * MIN_PLAUSIBLE_PRICE_RATIO)
  }

  return ({ fuelType, price }) => price > 0 && price < (lowestPlausible.get(fuelType) ?? 0)
}
