import { afterEach, describe, expect, it, vi } from 'vitest'
import { createSupabaseServerClient } from '../supabase/server'
import type { CityStation } from './getCityStations'
import { getNearbyAlternatives } from './getNearbyAlternatives'

vi.mock('../supabase/server', () => ({ createSupabaseServerClient: vi.fn() }))

const NOW = new Date('2026-12-28T12:00:00Z')
const station: CityStation = {
  id: 1,
  mimitId: 1,
  name: 'Partenza',
  brand: null,
  address: null,
  city: 'TOLENTINO',
  province: 'MC',
  latitude: 43.2,
  longitude: 13.3,
  prices: [{ fuelType: 'Benzina', price: 1.869, isSelf: true, communicatedAt: '2026-12-27T08:00:00Z' }],
}

function arrange(response: { data: unknown; error: { message: string } | null }) {
  const gte = vi.fn().mockResolvedValue(response)
  const lt = vi.fn(() => ({ gte }))
  const rpc = vi.fn(() => ({ select: () => ({ lt }) }))
  vi.mocked(createSupabaseServerClient).mockReturnValue({ rpc } as unknown as ReturnType<typeof createSupabaseServerClient>)
  return { rpc, lt, gte }
}

describe('getNearbyAlternatives', () => {
  afterEach(() => vi.restoreAllMocks())

  it('asks only for recent, cheaper stations around the cheapest one in town', async () => {
    const { rpc, lt, gte } = arrange({
      data: [{ id: 2, name: 'Vicino', brand: null, address: 'Via 2', city: 'MACERATA', province: 'MC', distance_meters: 4000, fuel_price: '1.769' }],
      error: null,
    })

    const [benzina, ...others] = await getNearbyAlternatives([station], NOW)

    expect(others).toEqual([])
    expect(rpc).toHaveBeenCalledTimes(1)
    expect(rpc).toHaveBeenCalledWith('nearby_stations', expect.objectContaining({
      user_lat: 43.2,
      user_lng: 13.3,
      radius_meters: 15_000,
      requested_fuel_type: 'Benzina',
      requested_is_self: true,
    }))
    expect(lt).toHaveBeenCalledWith('fuel_price', 1.869)
    expect(gte).toHaveBeenCalledWith('communicated_at', '2026-12-20T12:00:00.000Z')
    expect(benzina.alternatives[0]).toMatchObject({ id: 2, price: 1.769, canBeWorthIt: true })
  })

  it('never lists a station of the town itself', async () => {
    arrange({
      data: [{ id: 1, name: 'Partenza', brand: null, address: null, city: 'TOLENTINO', province: 'MC', distance_meters: 900, fuel_price: '1.700' }],
      error: null,
    })
    expect((await getNearbyAlternatives([station], NOW))[0].cheaperCount).toBe(0)
  })

  it('returns nothing on a database error instead of claiming nobody is cheaper', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    arrange({ data: null, error: { message: 'timeout' } })
    expect(await getNearbyAlternatives([station], NOW)).toEqual([])
  })
})
