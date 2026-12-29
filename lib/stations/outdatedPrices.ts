// Prezzi fermi da troppo tempo: il gestore non li ha più comunicati e alla pompa
// possono essere diversi. Vale per le pagine comune e provincia, non per il calcolatore.

import type { FuelPriceLike } from './fuelStats'

/** I gestori comunicano almeno ogni settimana: oltre, il prezzo può essere vecchio. */
export const MAX_PRICE_AGE_DAYS = 8

export interface DatedFuelPrice extends FuelPriceLike {
  communicatedAt: string | null
}

export function oldestAcceptedPrice(now: Date): string {
  return new Date(now.getTime() - MAX_PRICE_AGE_DAYS * 86_400_000).toISOString()
}

export function isRecentPrice(communicatedAt: string | null, oldestAccepted: string): boolean {
  return communicatedAt != null && Date.parse(communicatedAt) >= Date.parse(oldestAccepted)
}

/**
 * Restituisce la funzione che riconosce i prezzi fermi di una zona. Se per un
 * carburante la zona ha solo prezzi vecchi non ne segna nessuno: sono comunque
 * gli unici disponibili. Vanno passati i prezzi già ripuliti da quelli sospetti.
 */
export function createOutdatedPriceCheck(
  stations: Array<{ prices: DatedFuelPrice[] }>,
  now: Date,
): (price: DatedFuelPrice) => boolean {
  const oldestAccepted = oldestAcceptedPrice(now)
  const keyOf = (p: DatedFuelPrice) => `${p.fuelType}|${p.isSelf}`
  const withRecentPrice = new Set<string>()
  for (const { prices } of stations) {
    for (const p of prices) {
      if (p.price > 0 && isRecentPrice(p.communicatedAt, oldestAccepted)) withRecentPrice.add(keyOf(p))
    }
  }

  return (p) => withRecentPrice.has(keyOf(p)) && !isRecentPrice(p.communicatedAt, oldestAccepted)
}
