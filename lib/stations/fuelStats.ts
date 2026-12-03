// Statistiche di prezzo condivise da pagine comune e provincia.
// Serie allineate allo storico città (city_fuel_price_daily):
// Benzina self, Gasolio self, GPL (self e servito).

export interface FuelStatSummary {
  min: number
  avg: number
  max: number
  stationCount: number
}

export interface FuelStats {
  benzinaSelf?: FuelStatSummary
  gasolioSelf?: FuelStatSummary
  gpl?: FuelStatSummary
}

export interface FuelPriceLike {
  fuelType: string
  price: number
  isSelf: boolean
}

export function calculateStat(prices: number[]): FuelStatSummary | undefined {
  if (prices.length === 0) return undefined
  let min = Infinity
  let max = -Infinity
  let sum = 0
  for (const price of prices) {
    if (price < min) min = price
    if (price > max) max = price
    sum += price
  }
  const avg = Math.round((sum / prices.length) * 1000) / 1000
  return { min, max, avg, stationCount: prices.length }
}

export function summarizeFuelPrices(stations: Array<{ prices: FuelPriceLike[] }>): FuelStats {
  const benzinaPrices: number[] = []
  const gasolioPrices: number[] = []
  const gplPrices: number[] = []

  for (const station of stations) {
    for (const price of station.prices) {
      if (!(price.price > 0)) continue
      if (price.fuelType === 'Benzina' && price.isSelf) {
        benzinaPrices.push(price.price)
      } else if (price.fuelType === 'Gasolio' && price.isSelf) {
        gasolioPrices.push(price.price)
      } else if (price.fuelType === 'GPL') {
        gplPrices.push(price.price)
      }
    }
  }

  return {
    benzinaSelf: calculateStat(benzinaPrices),
    gasolioSelf: calculateStat(gasolioPrices),
    gpl: calculateStat(gplPrices),
  }
}
