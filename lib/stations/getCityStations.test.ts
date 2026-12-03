import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createSupabaseServerClient } from '../supabase/server'
import { getCityStations } from './getCityStations'

vi.mock('../supabase/server', () => ({
  createSupabaseServerClient: vi.fn(),
}))

function mockStationsQuery(result: { data: unknown[]; error: null | { message: string } }) {
  const builder = {
    ilike: vi.fn(),
    eq: vi.fn(),
    order: vi.fn(),
    limit: vi.fn().mockResolvedValue(result),
  }
  builder.ilike.mockReturnValue(builder)
  builder.eq.mockReturnValue(builder)
  builder.order.mockReturnValue(builder)
  const select = vi.fn().mockReturnValue(builder)

  vi.mocked(createSupabaseServerClient).mockReturnValue({
    from: vi.fn().mockReturnValue({ select }),
  } as unknown as ReturnType<typeof createSupabaseServerClient>)

  return builder
}

describe('getCityStations', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  it('queries stations by city and calculates fuel stats', async () => {
    const query = mockStationsQuery({
      data: [
        {
          id: 1,
          mimit_id: 101,
          name: 'Stazione Saronno Nord',
          brand: 'Q8',
          address: 'Via Milano 10',
          city: 'Saronno',
          province: 'VA',
          latitude: 45.625,
          longitude: 9.034,
          fuel_prices: [
            { fuel_type: 'Benzina', price: 1.789, is_self: true, communicated_at: '2026-10-22' },
            { fuel_type: 'Gasolio', price: 1.689, is_self: true, communicated_at: '2026-10-22' },
          ],
        },
        {
          id: 2,
          mimit_id: 102,
          name: 'Stazione Saronno Centro',
          brand: 'Eni',
          address: 'Corso Italia 5',
          city: 'Saronno',
          province: 'VA',
          latitude: 45.627,
          longitude: 9.038,
          fuel_prices: [
            { fuel_type: 'Benzina', price: 1.829, is_self: true, communicated_at: '2026-10-22' },
            { fuel_type: 'Gasolio', price: 1.719, is_self: true, communicated_at: '2026-10-22' },
            { fuel_type: 'GPL', price: 0.729, is_self: false, communicated_at: '2026-10-22' },
          ],
        },
      ],
      error: null,
    })

    const result = await getCityStations('Saronno', 'VA')

    expect(query.ilike).toHaveBeenCalledWith('city', 'Saronno')
    expect(query.eq).toHaveBeenCalledWith('province', 'VA')
    expect(query.limit).toHaveBeenCalledWith(1000)

    expect(result.cityName).toBe('Saronno')
    expect(result.province).toBe('VA')
    expect(result.stations).toHaveLength(2)
    expect(result.stats.benzinaSelf).toEqual({
      min: 1.789,
      max: 1.829,
      avg: 1.809,
      stationCount: 2,
    })
    expect(result.stats.gasolioSelf).toEqual({
      min: 1.689,
      max: 1.719,
      avg: 1.704,
      stationCount: 2,
    })
    expect(result.stats.gpl).toEqual({
      min: 0.729,
      max: 0.729,
      avg: 0.729,
      stationCount: 1,
    })
  })

  it('handles client errors gracefully without throwing', async () => {
    vi.mocked(createSupabaseServerClient).mockImplementation(() => {
      throw new Error('Missing environment variable')
    })

    const result = await getCityStations('Saronno')
    expect(result.cityName).toBe('Saronno')
    expect(result.stations).toEqual([])
    expect(result.stats).toEqual({})
  })

  it('sanitizes bracketed and encoded inputs like %5Bsaronno%5D and [saronno]', async () => {
    const query = mockStationsQuery({ data: [], error: null })

    await getCityStations('%5Bsaronno%5D')
    expect(query.ilike).toHaveBeenCalledWith('city', 'saronno')
    expect(query.eq).not.toHaveBeenCalled()
  })

  it('escapes LIKE wildcards so the city match stays exact', async () => {
    const query = mockStationsQuery({ data: [], error: null })

    await getCityStations('SAN_TEST%')
    expect(query.ilike).toHaveBeenCalledWith('city', 'SAN\\_TEST\\%')
  })
})
