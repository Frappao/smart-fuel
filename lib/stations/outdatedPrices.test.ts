import { describe, expect, it } from 'vitest'
import { createOutdatedPriceCheck } from './outdatedPrices'

const NOW = new Date('2026-12-29T09:00:00Z')
const price = (fuelType: string, value: number, communicatedAt: string | null, isSelf = true) => ({
  fuelType,
  price: value,
  isSelf,
  communicatedAt,
})

describe('createOutdatedPriceCheck', () => {
  it('flags old or undated prices only where the area has a recent one', () => {
    const oldPetrol = price('Benzina', 1.749, '2026-12-12T10:45:21+00:00')
    const undatedPetrol = price('Benzina', 1.7, null)
    const recentPetrol = price('Benzina', 1.819, '2026-12-24T08:51:45+00:00')
    const oldServed = price('Benzina', 1.749, '2026-12-12T10:45:21+00:00', false)
    const oldLpg = price('GPL', 0.729, '2026-12-01T08:00:00+00:00')
    const isOutdated = createOutdatedPriceCheck(
      [{ prices: [oldPetrol, oldServed, oldLpg] }, { prices: [recentPetrol, undatedPetrol] }],
      NOW,
    )

    expect([oldPetrol, undatedPetrol, recentPetrol, oldServed, oldLpg].map(isOutdated)).toEqual([
      true, true, false, false, false,
    ])
  })
})
