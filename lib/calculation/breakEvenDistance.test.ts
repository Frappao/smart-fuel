import { describe, expect, it } from 'vitest'
import { breakEvenOneWayKm } from './breakEvenDistance'
import { calculateConvenience } from './calculateConvenience'

const trip = { refuelAmount: 50, consumptionLitersPer100Km: 6.5 }

describe('breakEvenOneWayKm', () => {
  it('is the distance at which the round trip cancels the cheaper price', () => {
    const km = breakEvenOneWayKm({ ...trip, referencePricePerLiter: 1.869, pricePerLiter: 1.769 })
    const { netFuelLiters } = calculateConvenience({ ...trip, pricePerLiter: 1.769, travelDistanceKm: km * 2 })

    expect(km).toBeCloseTo(6.7, 1)
    expect(netFuelLiters).toBeCloseTo(50 / 1.869, 9)
  })

  it('is zero when the other station is not cheaper', () => {
    expect(breakEvenOneWayKm({ ...trip, referencePricePerLiter: 1.8, pricePerLiter: 1.8 })).toBe(0)
    expect(breakEvenOneWayKm({ ...trip, referencePricePerLiter: 1.8, pricePerLiter: 1.9 })).toBe(0)
  })
})
