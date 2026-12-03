import { describe, expect, it } from 'vitest'

import type { ChargingLocation } from '../ev/chargingLocations'
import { calculateChargingConvenience } from './calculateChargingConvenience'
import {
  placeUnpricedChargers,
  rankNearbyChargers,
  resolveChargingPrice,
  selectChargerCandidates,
  selectUnpricedChargers,
} from './rankNearbyChargers'

function location(
  id: string,
  distanceMeters: number,
  punPrice: number | null,
  availablePoints = 1,
  listPrice: number | null = null,
): ChargingLocation {
  return {
    id,
    latitude: 41.9,
    longitude: 12.5,
    distanceMeters,
    evseIds: [`${id}*1`],
    totalPoints: 2,
    availablePoints,
    punPrice,
    listPrice,
    listTariffId: listPrice === null ? null : 'enel-x-way',
  }
}

describe('calculateChargingConvenience', () => {
  it('subtracts the energy used to reach the charger', () => {
    expect(
      calculateChargingConvenience({ pricePerKWh: 0.5, chargeAmount: 20, travelDistanceKm: 10, consumptionKWhPer100Km: 18 }),
    ).toEqual({ kWhPurchased: 40, travelEnergyKWh: 1.8, netEnergyKWh: 38.2 })
  })
})

describe('resolveChargingPrice', () => {
  it('uses the lower of the PUN price and the user price', () => {
    expect(resolveChargingPrice({ punPrice: 0.45, listPrice: null }, 0.59)).toEqual({ pricePerKWh: 0.45, priceSource: 'pun' })
    expect(resolveChargingPrice({ punPrice: 0.79, listPrice: null }, 0.59)).toEqual({ pricePerKWh: 0.59, priceSource: 'user' })
    expect(resolveChargingPrice({ punPrice: null, listPrice: null }, 0.59)).toEqual({ pricePerKWh: 0.59, priceSource: 'user' })
    expect(resolveChargingPrice({ punPrice: 0.6, listPrice: null }, null)).toEqual({ pricePerKWh: 0.6, priceSource: 'pun' })
    expect(resolveChargingPrice({ punPrice: null, listPrice: null }, null)).toBeNull()
  })

  it('falls back to the operator list price when the station has no PUN price', () => {
    expect(resolveChargingPrice({ punPrice: null, listPrice: 0.73 }, null)).toEqual({ pricePerKWh: 0.73, priceSource: 'listino' })
    expect(resolveChargingPrice({ punPrice: null, listPrice: 0.73 }, 0.59)).toEqual({ pricePerKWh: 0.59, priceSource: 'user' })
    expect(resolveChargingPrice({ punPrice: null, listPrice: 0.65 }, 0.79)).toEqual({ pricePerKWh: 0.65, priceSource: 'listino' })
    // Punti diversi della stessa stazione: vale il prezzo più basso.
    expect(resolveChargingPrice({ punPrice: 0.54, listPrice: 0.73 }, null)).toEqual({ pricePerKWh: 0.54, priceSource: 'pun' })
    expect(resolveChargingPrice({ punPrice: 0.9, listPrice: 0.73 }, null)).toEqual({ pricePerKWh: 0.73, priceSource: 'listino' })
  })
})

describe('selectChargerCandidates', () => {
  it('keeps priced, available stations ranked by the net-energy upper bound, not by distance', () => {
    const candidates = selectChargerCandidates(
      [
        location('near-expensive', 500, 0.79),
        location('far-cheap', 6_000, 0.39),
        location('no-price', 100, null),
        location('busy', 200, 0.3, 0),
      ],
      { chargeAmount: 20, consumptionKWhPer100Km: 17 },
    )

    expect(candidates.map((candidate) => candidate.id)).toEqual(['far-cheap', 'near-expensive'])
  })

  it('with a user price compares every station and the busy filter can be turned off', () => {
    const candidates = selectChargerCandidates(
      [location('a', 900, null), location('b', 300, null, 0)],
      { chargeAmount: 20, consumptionKWhPer100Km: 17, userPricePerKWh: 0.59, onlyAvailable: false },
    )

    expect(candidates.map((candidate) => candidate.id)).toEqual(['b', 'a'])
    expect(candidates[0]).toMatchObject({ pricePerKWh: 0.59, priceSource: 'user' })
  })
})

describe('unpriced chargers', () => {
  const locations = [
    location('priced', 3_000, 0.5),
    location('listed', 2_000, null, 1, 0.73),
    location('near-busy', 100, null, 0),
    location('near', 400, null),
    location('nearer', 200, null),
    location('far', 5_000, null),
  ]

  it('picks the nearest stations without any price, respecting the free-point filter', () => {
    expect(selectUnpricedChargers(locations, { onlyAvailable: true }, 2).map(({ id }) => id)).toEqual(['nearer', 'near'])
    expect(selectUnpricedChargers(locations, { onlyAvailable: false }, 2).map(({ id }) => id)).toEqual(['near-busy', 'nearer'])
    // Con il prezzo dell'utente ogni stazione ha un prezzo.
    expect(selectUnpricedChargers(locations, { userPricePerKWh: 0.59 }, 3)).toEqual([])
  })

  it('reads their road distance after the candidates and keeps only those nearer than the winner', () => {
    const pool = [location('nearer', 200, null), location('near', 400, null), location('far', 5_000, null)]
    const placed = placeUnpricedChargers({
      locations: pool,
      routes: [
        { destinationIndex: 0, distanceMeters: 9_000 },
        { destinationIndex: 2, distanceMeters: 900 },
        { destinationIndex: 3, distanceMeters: 600 },
        { destinationIndex: 4, distanceMeters: 7_000 },
      ],
      indexOffset: 2,
      maxDistanceMeters: 5_000,
    })

    expect(placed.map(({ location: { id }, routeDistanceMeters }) => [id, routeDistanceMeters])).toEqual([
      ['near', 600],
      ['nearer', 900],
    ])
  })
})

describe('rankNearbyChargers', () => {
  it('matches routes by destinationIndex and ranks by net kWh on the road', () => {
    const candidates = selectChargerCandidates(
      [location('a', 1_000, 0.5), location('b', 1_000, 0.49)],
      { chargeAmount: 20, consumptionKWhPer100Km: 20 },
    )
    // candidates: b (più economica) poi a.
    const ranked = rankNearbyChargers({
      candidates,
      routes: [
        { destinationIndex: 1, distanceMeters: 1_000 },
        { destinationIndex: 0, distanceMeters: 15_000 },
        { destinationIndex: 7, distanceMeters: 10 },
        { foo: 'bar' },
      ],
      chargeAmount: 20,
      consumptionKWhPer100Km: 20,
    })

    expect(ranked.map((result) => result.location.id)).toEqual(['a', 'b'])
    expect(ranked[0].netEnergyKWh).toBeCloseTo(40 - 0.4)
    expect(ranked[1].travelEnergyKWh).toBeCloseTo(6)
  })
})
