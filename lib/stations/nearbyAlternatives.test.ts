import { describe, expect, it } from 'vitest'
import type { CityStation } from './getCityStations'
import { compareAlternatives, findReferenceStation, type CheaperStation } from './nearbyAlternatives'
import { oldestAcceptedPrice } from './outdatedPrices'

const NOW = new Date('2026-12-28T12:00:00Z')
const OLDEST = oldestAcceptedPrice(NOW)

function cityStation(id: number, price: number, overrides: Partial<CityStation> = {}, communicatedAt = '2026-12-27T08:00:00Z'): CityStation {
  return {
    id,
    mimitId: id,
    name: `Stazione ${id}`,
    brand: null,
    address: null,
    city: 'TOLENTINO',
    province: 'MC',
    latitude: 43.2,
    longitude: 13.3,
    prices: [{ fuelType: 'Benzina', price, isSelf: true, communicatedAt }],
    ...overrides,
  }
}

function cheaper(id: number, price: number, distanceMeters: number, address = `Via ${id}`): CheaperStation {
  return { id, name: `Vicino ${id}`, brand: null, address, city: 'MACERATA', province: 'MC', price, distanceMeters }
}

const reference = { name: 'Partenza', brand: null, price: 1.869, latitude: 43.2, longitude: 13.3 }

describe('findReferenceStation', () => {
  it('takes the cheapest recent self price', () => {
    const stations = [
      cityStation(1, 1.85),
      cityStation(2, 1.83),
      cityStation(3, 1.8, {}, '2026-12-01T08:00:00Z'),
      cityStation(4, 1.83, { latitude: null }),
    ]
    expect(findReferenceStation(stations, 'Benzina', OLDEST)).toMatchObject({ name: 'Stazione 2', price: 1.83 })
    expect(findReferenceStation(stations, 'Gasolio', OLDEST)).toBeUndefined()
  })

  it('gives up when the cheapest station has no position, instead of calling another one the cheapest', () => {
    const stations = [cityStation(1, 1.79, { latitude: null }), cityStation(2, 1.83)]
    expect(findReferenceStation(stations, 'Benzina', OLDEST)).toBeUndefined()
  })

  it('ignores a price already marked as suspicious', () => {
    const typo = cityStation(1, 1.198)
    typo.prices[0].suspicious = true
    const stations = [typo, cityStation(2, 1.85), cityStation(3, 1.87)]
    expect(findReferenceStation(stations, 'Benzina', OLDEST)?.price).toBe(1.85)
  })
})

describe('compareAlternatives', () => {
  it('rules a station out only when the straight line already exceeds the maximum road', () => {
    // 10 centesimi in meno valgono al massimo circa 6,7 km di strada.
    const result = compareAlternatives('Benzina', reference, [cheaper(1, 1.769, 9_000), cheaper(2, 1.769, 4_000)])

    expect(result).toMatchObject({ cheaperCount: 2, worthItCount: 1 })
    expect(result.alternatives.map((s) => [s.id, s.canBeWorthIt])).toEqual([
      [2, true],
      [1, false],
    ])
    expect(result.alternatives[0].maxRoadKm).toBeCloseTo(6.7, 1)
  })

  it('drops duplicates, implausible prices and stations that are not cheaper', () => {
    const result = compareAlternatives('Benzina', reference, [
      cheaper(1, 1.8, 3_000, 'Via Argine'),
      cheaper(2, 1.8, 3_000, 'Via Argine'),
      cheaper(3, 1.2, 3_000),
      cheaper(4, 1.869, 100),
    ])
    expect(result.cheaperCount).toBe(1)
  })

  it('lists at most three stations but counts them all', () => {
    const result = compareAlternatives('Benzina', reference, [1, 2, 3, 4, 5].map((id) => cheaper(id, 1.8, id * 1000)))
    expect(result.cheaperCount).toBe(5)
    expect(result.alternatives.map((s) => s.id)).toEqual([1, 2, 3])
  })
})
