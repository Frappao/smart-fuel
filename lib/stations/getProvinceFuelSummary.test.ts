import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createSupabaseServerClient } from '../supabase/server'
import { getProvinceFuelSummary } from './getProvinceFuelSummary'

vi.mock('../supabase/server', () => ({
  createSupabaseServerClient: vi.fn(),
}))

function mockProvince(dieselByCity: Record<string, number[]>) {
  const data = Object.entries(dieselByCity).flatMap(([city, prices]) =>
    prices.map((price) => ({ city, fuel_prices: [{ fuel_type: 'Gasolio', price, is_self: true }] })),
  )
  const builder = {
    select: vi.fn(),
    eq: vi.fn(),
    order: vi.fn(),
    range: vi.fn().mockResolvedValue({ data, error: null }),
  }
  builder.select.mockReturnValue(builder)
  builder.eq.mockReturnValue(builder)
  builder.order.mockReturnValue(builder)
  vi.mocked(createSupabaseServerClient).mockReturnValue({
    from: vi.fn().mockReturnValue(builder),
  } as unknown as ReturnType<typeof createSupabaseServerClient>)
}

describe('getProvinceFuelSummary', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  it('keeps suspicious prices out of town and province stats', async () => {
    mockProvince({
      'TORRE DEL GRECO': [1.659, 2.059, 2.079, 2.099],
      // Due soli prezzi: il comune non è giudicabile, il totale provinciale sì.
      CALVIZZANO: [1.639, 2.099],
    })

    const { byCity, stats, stationCount } = await getProvinceFuelSummary('NA')

    expect(byCity['TORRE DEL GRECO'].gasolioSelf).toEqual({ min: 2.059, max: 2.099, avg: 2.079, stationCount: 3 })
    expect(byCity.CALVIZZANO.gasolioSelf?.min).toBe(1.639)
    expect(stats.gasolioSelf).toEqual({ min: 2.059, max: 2.099, avg: 2.084, stationCount: 4 })
    expect(stationCount).toBe(6)
  })

  it('keeps tax-free Livigno in the Sondrio totals', async () => {
    mockProvince({ LIVIGNO: [1.243, 1.596, 1.597], SONDRIO: [2.099, 2.109, 2.119, 2.129] })

    const { byCity, stats } = await getProvinceFuelSummary('SO')

    expect(byCity.LIVIGNO.gasolioSelf?.min).toBe(1.243)
    expect(stats.gasolioSelf?.min).toBe(1.243)
    expect(stats.gasolioSelf?.stationCount).toBe(7)
  })
})
