import { describe, expect, it, vi } from 'vitest'

import { collectTariffsByBands } from './punTariffs'

vi.mock('./punClient', () => ({ searchPunEvses: vi.fn() }))

describe('collectTariffsByBands', () => {
  it('narrows price bands to the cent only where charge points are', async () => {
    const prices: Record<string, number> = { a: 0.59, b: 0.595, c: 0.43 }
    const searchBand = vi.fn(async ({ min, max }: { min: number; max: number }) =>
      Object.entries(prices)
        .filter(([, price]) => price >= min && price <= max)
        .map(([id]) => id))

    const tariffs = await collectTariffsByBands(searchBand)

    expect(Object.fromEntries(tariffs)).toEqual({ a: 0.59, b: 0.59, c: 0.43 })
    // 1 query totale + 15 fasce da 10 cent + 20 fasce da 1 cent (0,4x e 0,5x).
    expect(searchBand).toHaveBeenCalledTimes(36)
  })

  it('stops after one query when the area has no published prices', async () => {
    const searchBand = vi.fn(async () => [] as string[])

    expect((await collectTariffsByBands(searchBand)).size).toBe(0)
    expect(searchBand).toHaveBeenCalledTimes(1)
  })
})
