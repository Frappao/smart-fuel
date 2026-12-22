import { describe, expect, it } from 'vitest'

import type { NearbyStation } from '../api/rifornioApiClient'
import {
  findFartherStationNotWorthIt,
  getNetFuelUpperBound,
  rankNearbyStations,
  selectCandidatesByNetFuel,
  selectNearbyCandidates,
  type PricedNearbyStation,
} from './rankNearbyStations'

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
    // 50 / 1,6 = 31,25 L, 4 km × 6,5 / 100 = 0,26 L, 4 km × 0,0847 €/km / 1,6 = 0,21 L
    expect(getNetFuelUpperBound({ ...station(1, 2_000, 1.6), fuelPrice: 1.6 }, params)).toBeCloseTo(30.778, 3)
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

describe('findFartherStationNotWorthIt', () => {
  const rank = (routes: Array<[number, number]>, candidates: NearbyStation[]) =>
    rankNearbyStations({
      candidates: candidates as PricedNearbyStation[],
      routes: routes.map(([destinationIndex, distanceMeters]) => ({ destinationIndex, distanceMeters })),
      refuelAmount: 100,
      consumptionLitersPer100Km: 5.6,
    })

  it('explains the real Saronno case: 0,05 L of fuel for 46 km more is not worth it', () => {
    const results = rank(
      [
        [0, 23_350],
        [1, 500],
      ],
      [station(1, 23_350, 1.809), station(2, 500, 1.899)],
    )

    expect(results.map((result) => result.station.id)).toEqual([2, 1])
    const notWorthIt = findFartherStationNotWorthIt(results)
    expect(notWorthIt?.result.station.id).toBe(1)
    expect(notWorthIt?.extraRoundTripKm).toBeCloseTo(45.7, 1)
    expect(notWorthIt?.fuelGainLiters).toBeCloseTo(0.06, 2)
    expect(notWorthIt?.extraUsageCostEuros).toBeCloseTo(3.87, 2)
  })

  it('returns null when the winner also has the most fuel', () => {
    const results = rank(
      [
        [0, 500],
        [1, 3_000],
      ],
      [station(1, 500, 1.7), station(2, 3_000, 1.8)],
    )

    expect(results[0].station.id).toBe(1)
    expect(findFartherStationNotWorthIt(results)).toBeNull()
  })
})
