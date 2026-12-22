import { describe, expect, it, vi } from 'vitest'

import { searchPunEvses } from './punClient'
import { collectTariffsByBands, getPunTariffsForArea } from './punTariffs'

vi.mock('./punClient', () => ({ searchPunEvses: vi.fn() }))

describe('collectTariffsByBands', () => {
  it('narrows price bands to the cent only where charge points are', async () => {
    const prices: Record<string, number> = { a: 0.59, b: 0.595, c: 0.43, d: 0, e: 1.5 }
    const searchBand = vi.fn(async ({ min, max }: { min: number; max: number }) =>
      Object.entries(prices)
        .filter(([, price]) => price >= min && price <= max)
        .map(([id]) => id))

    const tariffs = await collectTariffsByBands(searchBand)

    expect(Object.fromEntries(tariffs)).toEqual({ a: 0.59, b: 0.59, c: 0.43, d: 0, e: 1.5 })
    // Al massimo 8 dimezzamenti per ogni prezzo diverso, più la query iniziale.
    expect(searchBand.mock.calls.length).toBeLessThanOrEqual(1 + 4 * 8)
  })

  it('stops after one query when the area has no published prices', async () => {
    const searchBand = vi.fn(async () => [] as string[])

    expect((await collectTariffsByBands(searchBand)).size).toBe(0)
    expect(searchBand).toHaveBeenCalledTimes(1)
  })

  it('never exceeds one query per cent, however many prices there are', async () => {
    const prices = Array.from({ length: 151 }, (_, cent) => cent / 100)
    const searchBand = vi.fn(async ({ min, max }: { min: number; max: number }) =>
      prices.filter((price) => price >= min && price <= max).map(String))

    const tariffs = await collectTariffsByBands(searchBand)

    expect([...tariffs].every(([id, price]) => Number(id) === price)).toBe(true)
    expect(tariffs.size).toBe(151)
    expect(searchBand).toHaveBeenCalledTimes(151)
  })
})

describe('getPunTariffsForArea', () => {
  it('reuses the cached area when the radius differs by less than a km', async () => {
    vi.mocked(searchPunEvses).mockResolvedValue([])

    await getPunTariffsForArea({ latitude: 45, longitude: 9, rangeKm: 9.1 })
    await getPunTariffsForArea({ latitude: 45, longitude: 9, rangeKm: 9.2 })

    expect(searchPunEvses).toHaveBeenCalledTimes(1)
    expect(searchPunEvses).toHaveBeenCalledWith(expect.objectContaining({ rangeKm: 11 }))
  })
})
