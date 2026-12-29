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

type Response = { data: unknown; error: { message: string } | null }

function arrange(response: Response, townPrices: Response = { data: [], error: null }) {
  const gte = vi.fn().mockResolvedValue(response)
  const lt = vi.fn(() => ({ gte }))
  const rpc = vi.fn(() => ({ select: () => ({ lt }) }))
  const eqSelf = vi.fn().mockResolvedValue(townPrices)
  const inCities = vi.fn(() => ({ eq: () => ({ eq: eqSelf }) }))
  const from = vi.fn(() => ({ select: () => ({ in: inCities }) }))
  vi.mocked(createSupabaseServerClient).mockReturnValue({ rpc, from } as unknown as ReturnType<typeof createSupabaseServerClient>)
  return { rpc, lt, gte, from, inCities }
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

  it('drops a station whose price is suspicious in its own town', async () => {
    const torre: CityStation = {
      ...station,
      city: 'TORRE DEL GRECO',
      prices: [{ fuelType: 'Gasolio', price: 2.059, isSelf: true, communicatedAt: '2026-12-27T08:00:00Z' }],
    }
    const row = { brand: null, province: 'NA', distance_meters: 5000 }
    const { inCities } = arrange(
      {
        data: [
          { ...row, id: 2, name: 'Mi.Sa.', address: 'Via 2', city: 'SCAFATI', fuel_price: '1.814' },
          { ...row, id: 3, name: 'Vicino', address: 'Via 3', city: 'ERCOLANO', fuel_price: '2.039' },
        ],
        error: null,
      },
      {
        data: [1.814, 2.049, 2.079, 2.099].map((price) => ({ city: 'SCAFATI', province: 'NA', fuel_prices: [{ price }] })),
        error: null,
      },
    )

    const [gasolio] = await getNearbyAlternatives([torre], NOW)

    expect(inCities).toHaveBeenCalledWith('city', ['SCAFATI'])
    expect(gasolio.alternatives.map((s) => s.id)).toEqual([3])
  })

  it('does not read other town prices when the gap is small', async () => {
    const { from } = arrange({
      data: [{ id: 2, name: 'Vicino', brand: null, address: 'Via 2', city: 'MACERATA', province: 'MC', distance_meters: 4000, fuel_price: '1.849' }],
      error: null,
    })
    expect((await getNearbyAlternatives([station], NOW))[0].cheaperCount).toBe(1)
    expect(from).not.toHaveBeenCalled()
  })

  it('returns nothing on a database error instead of claiming nobody is cheaper', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    arrange({ data: null, error: { message: 'timeout' } })
    expect(await getNearbyAlternatives([station], NOW)).toEqual([])
  })
})
