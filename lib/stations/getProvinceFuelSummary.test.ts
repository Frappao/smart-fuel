import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createSupabaseServerClient } from '../supabase/server'
import { getProvinceFuelSummary } from './getProvinceFuelSummary'

vi.mock('../supabase/server', () => ({
  createSupabaseServerClient: vi.fn(),
}))

const NOW = new Date('2026-12-29T09:00:00Z')
const RECENT = '2026-12-28T08:00:00+00:00'

function mockProvince(dieselByCity: Record<string, number[]>, dates: Record<number, string> = {}) {
  const data = Object.entries(dieselByCity).flatMap(([city, prices]) =>
    prices.map((price) => ({ city, fuel_prices: [{ fuel_type: 'Gasolio', price, is_self: true, communicated_at: dates[price] ?? RECENT }] })),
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

    const { byCity, stats, stationCount } = await getProvinceFuelSummary('NA', NOW)

    expect(byCity['TORRE DEL GRECO'].gasolioSelf).toEqual({ min: 2.059, max: 2.099, avg: 2.079, stationCount: 3 })
    expect(byCity.CALVIZZANO.gasolioSelf?.min).toBe(1.639)
    expect(stats.gasolioSelf).toEqual({ min: 2.059, max: 2.099, avg: 2.084, stationCount: 4 })
    expect(stationCount).toBe(6)
  })

  it('keeps outdated prices out, unless a town has nothing else', async () => {
    const old = '2026-12-12T10:45:21+00:00'
    mockProvince({ 'TORRE DEL GRECO': [1.999, 2.059, 2.079], ERCOLANO: [1.989] }, { 1.999: old, 1.989: old })

    const { byCity, stats } = await getProvinceFuelSummary('NA', NOW)

    expect(byCity['TORRE DEL GRECO'].gasolioSelf?.min).toBe(2.059)
    expect(byCity.ERCOLANO.gasolioSelf?.min).toBe(1.989)
    expect(stats.gasolioSelf).toMatchObject({ min: 2.059, stationCount: 2 })
  })

  it('keeps tax-free Livigno in the Sondrio totals', async () => {
    mockProvince({ LIVIGNO: [1.243, 1.596, 1.597], SONDRIO: [2.099, 2.109, 2.119, 2.129] })

    const { byCity, stats } = await getProvinceFuelSummary('SO', NOW)

    expect(byCity.LIVIGNO.gasolioSelf?.min).toBe(1.243)
    expect(stats.gasolioSelf?.min).toBe(1.243)
    expect(stats.gasolioSelf?.stationCount).toBe(7)
  })
})
