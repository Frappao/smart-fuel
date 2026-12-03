import { describe, expect, it } from 'vitest'

import type { NearbyStation } from '../api/rifornioApiClient'
import { getNetFuelUpperBound, selectCandidatesByNetFuel, selectNearbyCandidates } from './rankNearbyStations'

function station(id: number, distanceMeters: number, fuelPrice: number | null): NearbyStation {
  return {
    id,
    mimitId: id,
    name: null,
    brand: null,
    address: null,
    city: 'ROMA',
    province: 'RM',
    latitude: 41.87,
    longitude: 12.53,
    distanceMeters,
    fuelPrice,
    communicatedAt: null,
  }
}

const params = { refuelAmount: 50, consumptionLitersPer100Km: 6.5 }

describe('getNetFuelUpperBound', () => {
  it('uses the straight-line round trip as the shortest possible road', () => {
    // 50 / 1.6 = 31.25 L, 2 km x 2 x 6.5 / 100 = 0.26 L
    expect(getNetFuelUpperBound({ ...station(1, 2_000, 1.6), fuelPrice: 1.6 }, params)).toBeCloseTo(30.99, 2)
  })
})

describe('selectCandidatesByNetFuel', () => {
  it('keeps a cheaper station that is not among the 20 nearest', () => {
    // Come a Roma: 25 impianti cari entro un chilometro, uno economico a 1,5 km.
    const nearby = Array.from({ length: 25 }, (_, index) => station(index + 1, 100 + index * 35, 1.889))
    const cheap = station(99, 1_500, 1.569)
    const stations = [...nearby, cheap]

    expect(selectNearbyCandidates(stations).map((s) => s.id)).not.toContain(99)

    const candidates = selectCandidatesByNetFuel(stations, params)

    expect(candidates).toHaveLength(20)
    expect(candidates[0].id).toBe(99)
  })

  it('drops stations without a valid price and respects the limit', () => {
    const candidates = selectCandidatesByNetFuel(
      [station(1, 500, null), station(2, 500, 0), station(3, 900, 1.8), station(4, 400, 1.8)],
      { ...params, limit: 1 },
    )

    expect(candidates.map((s) => s.id)).toEqual([4])
  })

  it('prefers the nearer station on equal bounds', () => {
    const candidates = selectCandidatesByNetFuel([station(1, 800, 1.8), station(2, 800, 1.8)], params)

    expect(candidates.map((s) => s.id)).toEqual([1, 2])
    expect(selectCandidatesByNetFuel([station(1, 900, 1.8), station(2, 300, 1.8)], params)[0].id).toBe(2)
  })

  it('lets a far station lose when the trip eats the saving', () => {
    // 1 centesimo in meno non vale 14 km in più (andata e ritorno).
    const candidates = selectCandidatesByNetFuel(
      [station(1, 500, 1.8), station(2, 7_500, 1.79)],
      { ...params, limit: 1 },
    )

    expect(candidates[0].id).toBe(1)
  })
})
