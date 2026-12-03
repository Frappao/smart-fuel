import { describe, expect, it } from 'vitest'
import { calculateStat, summarizeFuelPrices } from './fuelStats'

describe('fuelStats', () => {
  it('calculates min, max, rounded average and count', () => {
    expect(calculateStat([1.8, 1.7, 1.75])).toEqual({ min: 1.7, max: 1.8, avg: 1.75, stationCount: 3 })
    expect(calculateStat([])).toBeUndefined()
  })

  it('summarizes self petrol, self diesel and LPG (self and served), ignoring zero prices', () => {
    const stats = summarizeFuelPrices([
      {
        prices: [
          { fuelType: 'Benzina', price: 1.8, isSelf: true },
          { fuelType: 'Benzina', price: 1.95, isSelf: false },
          { fuelType: 'Gasolio', price: 0, isSelf: true },
          { fuelType: 'GPL', price: 0.7, isSelf: false },
        ],
      },
      { prices: [{ fuelType: 'Gasolio', price: 1.7, isSelf: true }] },
    ])

    expect(stats.benzinaSelf).toEqual({ min: 1.8, max: 1.8, avg: 1.8, stationCount: 1 })
    expect(stats.gasolioSelf).toEqual({ min: 1.7, max: 1.7, avg: 1.7, stationCount: 1 })
    expect(stats.gpl).toEqual({ min: 0.7, max: 0.7, avg: 0.7, stationCount: 1 })
  })
})
