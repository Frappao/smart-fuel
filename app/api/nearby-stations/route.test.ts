import { beforeEach, describe, expect, it, vi } from 'vitest'

import { getNearbyStations } from '../../../lib/stations/getNearbyStations'
import { GET } from './route'

vi.mock('../../../lib/stations/getNearbyStations', () => ({
  getNearbyStations: vi.fn(),
}))

function createRequest(query: string): Request {
  return new Request(`http://localhost/api/nearby-stations?${query}`)
}

describe('GET /api/nearby-stations', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  it('passes valid coordinates, limits, Gasolio, and Servito to getNearbyStations', async () => {
    vi.mocked(getNearbyStations).mockResolvedValue([])

    const response = await GET(
      createRequest(
        'lat=45.4642&lng=9.19&radius=5000&limit=8&fuelType=Gasolio&isSelf=false',
      ),
    )

    expect(getNearbyStations).toHaveBeenCalledWith(
      45.4642,
      9.19,
      5_000,
      8,
      'Gasolio',
      false,
    )
    expect(response.status).toBe(200)
  })

  it('with refuel amount and consumption, picks candidates by net liters from the whole radius', async () => {
    const make = (id: number, distanceMeters: number, fuelPrice: number) => ({
      id,
      mimitId: id,
      name: null,
      brand: null,
      address: null,
      city: null,
      province: null,
      latitude: 41.87,
      longitude: 12.53,
      distanceMeters,
      fuelPrice,
      communicatedAt: null,
    })
    vi.mocked(getNearbyStations).mockResolvedValue([make(1, 200, 1.889), make(2, 400, 1.879), make(3, 1_500, 1.569)])

    const response = await GET(
      createRequest('lat=41.87&lng=12.53&limit=2&fuelType=Benzina&isSelf=true&refuelAmount=50&consumption=6.5'),
    )
    const body = await response.json()

    expect(getNearbyStations).toHaveBeenCalledWith(41.87, 12.53, 15_000, 1_000, 'Benzina', true)
    expect(body.stations.map((s: { id: number }) => s.id)).toEqual([3, 2])
  })

  it.each([
    'refuelAmount=50',
    'consumption=6.5',
    'refuelAmount=0&consumption=6.5',
    'refuelAmount=50&consumption=abc',
    'refuelAmount=5000&consumption=6.5',
  ])('returns 400 for incomplete or invalid candidate params: %s', async (query) => {
    const response = await GET(createRequest(`lat=41.87&lng=12.53&${query}`))

    expect(response.status).toBe(400)
    expect(getNearbyStations).not.toHaveBeenCalled()
  })

  it('with spread, reads the whole radius and tells whether the answer is complete', async () => {
    const stations = Array.from({ length: 5 }, (_, index) => ({
      id: index + 1,
      mimitId: index + 1,
      name: null,
      brand: null,
      address: null,
      city: null,
      province: null,
      latitude: 41.9 + index * 0.01,
      longitude: 12.5,
      distanceMeters: index * 1_100,
      fuelPrice: 1.8,
      communicatedAt: null,
    }))
    vi.mocked(getNearbyStations).mockResolvedValue(stations)

    const sampled = await (await GET(createRequest('lat=41.9&lng=12.5&radius=8000&limit=3&spread=true'))).json()

    expect(getNearbyStations).toHaveBeenCalledWith(41.9, 12.5, 8_000, 1_000, 'Benzina', true)
    expect(sampled.stations).toHaveLength(3)
    expect(sampled.complete).toBe(false)
    expect(sampled.coveredRadiusMeters).toBe(8_000)

    const complete = await (await GET(createRequest('lat=41.9&lng=12.5&radius=8000&limit=300&spread=true'))).json()

    expect(complete.stations).toHaveLength(5)
    expect(complete.complete).toBe(true)
  })

  it.each([
    'limit=300',
    'limit=301&spread=true',
    'spread=yes',
    'spread=true&refuelAmount=50&consumption=6.5',
  ])('returns 400 for invalid spread usage: %s', async (query) => {
    const response = await GET(createRequest(`lat=41.9&lng=12.5&${query}`))

    expect(response.status).toBe(400)
  })

  it('uses the default radius, limit, fuel type, and Self mode when absent', async () => {
    vi.mocked(getNearbyStations).mockResolvedValue([])

    await GET(createRequest('lat=45.4642&lng=9.19'))

    expect(getNearbyStations).toHaveBeenCalledWith(
      45.4642,
      9.19,
      15_000,
      20,
      'Benzina',
      true,
    )
  })

  it.each([
    ['Benzina', 'true', true],
    ['GPL', 'false', false],
  ] as const)(
    'accepts fuelType=%s with isSelf=%s',
    async (fuelType, isSelfParam, isSelf) => {
      vi.mocked(getNearbyStations).mockResolvedValue([])

      const response = await GET(
        createRequest(
          `lat=45.4642&lng=9.19&fuelType=${fuelType}&isSelf=${isSelfParam}`,
        ),
      )

      expect(response.status).toBe(200)
      expect(getNearbyStations).toHaveBeenCalledWith(
        45.4642,
        9.19,
        15_000,
        20,
        fuelType,
        isSelf,
      )
    },
  )

  it.each([
    ['latitude', 'lat=91&lng=9.19'],
    ['longitude', 'lat=45.4642&lng=181'],
    ['radius', 'lat=45.4642&lng=9.19&radius=0'],
    ['radius above 50 km', 'lat=45.4642&lng=9.19&radius=50001'],
    ['limit', 'lat=45.4642&lng=9.19&limit=101'],
  ])('returns 400 for an invalid %s', async (_label, query) => {
    const response = await GET(createRequest(query))

    expect(response.status).toBe(400)
    await expect(response.json()).resolves.toEqual({
      error: expect.any(String),
    })
    expect(getNearbyStations).not.toHaveBeenCalled()
  })

  it.each(['Diesel', 'unknown'])(
    'returns 400 for unsupported fuelType=%s',
    async (fuelType) => {
      const response = await GET(
        createRequest(`lat=45.4642&lng=9.19&fuelType=${fuelType}`),
      )

      expect(response.status).toBe(400)
      await expect(response.json()).resolves.toEqual({
        error: expect.stringContaining('fuelType'),
      })
      expect(getNearbyStations).not.toHaveBeenCalled()
    },
  )

  it.each(['1', 'yes', ''])(
    'returns 400 for invalid isSelf=%s',
    async (isSelf) => {
      const response = await GET(
        createRequest(`lat=45.4642&lng=9.19&isSelf=${isSelf}`),
      )

      expect(response.status).toBe(400)
      await expect(response.json()).resolves.toEqual({
        error: expect.stringContaining('isSelf must be true or false'),
      })
      expect(getNearbyStations).not.toHaveBeenCalled()
    },
  )

  it('returns a generic 500 response when getNearbyStations fails', async () => {
    vi.mocked(getNearbyStations).mockRejectedValue(
      new Error('Sensitive database error'),
    )

    const response = await GET(createRequest('lat=45.4642&lng=9.19'))

    expect(response.status).toBe(500)
    await expect(response.json()).resolves.toEqual({
      error: 'Unable to retrieve nearby stations.',
    })
  })

  it('returns stations as JSON with status 200', async () => {
    const stations = [
      {
        id: 42,
        mimitId: 12_345,
        name: 'Stazione Centro',
        brand: 'Fuel Smart',
        address: 'Via Roma 1',
        city: 'Milano',
        province: 'MI',
        latitude: 45.4642,
        longitude: 9.19,
        distanceMeters: 1_250.5,
        fuelPrice: 1.829,
        communicatedAt: '2026-08-11T08:30:00+00:00',
      },
    ]
    vi.mocked(getNearbyStations).mockResolvedValue(stations)

    const response = await GET(createRequest('lat=45.4642&lng=9.19'))

    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toEqual({ stations })
  })
})
