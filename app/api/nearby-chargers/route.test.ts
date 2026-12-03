import { beforeEach, describe, expect, it, vi } from 'vitest'

import { POWER_BANDS } from '../../../lib/ev/operatorTariffs'
import { getPunEvseDetails, searchPunEvses } from '../../../lib/ev/punClient'
import { getPunPowerBandsForArea } from '../../../lib/ev/punPowerBands'
import { getPunTariffsForArea } from '../../../lib/ev/punTariffs'
import { getMapboxRouteMatrix } from '../../../lib/maps/getMapboxRouteMatrix'
import { GET } from './route'

vi.mock('../../../lib/ev/punClient', () => ({
  PUN_GROUP_MAX_IDS: 100,
  searchPunEvses: vi.fn(),
  getPunEvseDetails: vi.fn(),
}))
vi.mock('../../../lib/ev/punTariffs', () => ({ getPunTariffsForArea: vi.fn() }))
vi.mock('../../../lib/ev/punPowerBands', () => ({ getPunPowerBandsForArea: vi.fn() }))
vi.mock('../../../lib/maps/getMapboxRouteMatrix', () => ({ getMapboxRouteMatrix: vi.fn() }))

function request(query: string): Request {
  return new Request(`http://localhost/api/nearby-chargers?${query}`)
}

describe('GET /api/nearby-chargers', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.mocked(getPunPowerBandsForArea).mockResolvedValue(new Map())
  })

  it('rejects invalid parameters', async () => {
    for (const query of [
      'lat=41.9&lng=12.5&amount=20',
      'lat=41.9&lng=12.5&amount=20&consumption=3',
      'lat=41.9&lng=12.5&amount=20&consumption=17&minPower=40',
      'lat=41.9&lng=12.5&amount=20&consumption=17&connector=Tesla',
      'lat=41.9&lng=12.5&amount=20&consumption=17&price=5',
      'lat=91&lng=12.5&amount=20&consumption=17',
    ]) {
      expect((await GET(request(query))).status).toBe(400)
    }
    expect(searchPunEvses).not.toHaveBeenCalled()
  })

  it('ranks priced stations on the road and attaches live status and details', async () => {
    vi.mocked(searchPunEvses).mockResolvedValue([
      { evseId: 'A*1', status: 'AVAILABLE', latitude: 41.91, longitude: 12.5 },
      { evseId: 'A*2', status: 'CHARGING', latitude: 41.91, longitude: 12.5 },
      { evseId: 'B*1', status: 'AVAILABLE', latitude: 41.95, longitude: 12.5 },
      { evseId: 'C*1', status: 'AVAILABLE', latitude: 41.902, longitude: 12.5 },
    ])
    vi.mocked(getPunTariffsForArea).mockResolvedValue(new Map([['A*1', 0.59], ['B*1', 0.39]]))
    vi.mocked(getMapboxRouteMatrix).mockImplementation(async (_origin, destinations) =>
      destinations.map((_, destinationIndex) => ({ destinationIndex, distanceMeters: 2_000 })))
    vi.mocked(getPunEvseDetails).mockResolvedValue([
      {
        evseId: 'B*1',
        status: 'AVAILABLE',
        operator: 'Operatore B',
        address: 'Via B',
        city: 'Roma',
        province: 'Roma',
        postalCode: null,
        latitude: 41.95,
        longitude: 12.5,
        locationId: null,
        isOpen24h: false,
        connectors: [{ standard: 'IEC_62196_T2_COMBO', powerType: 'DC', maxPowerKw: 60 }],
      },
    ])

    const response = await GET(
      request('lat=41.90321&lng=12.49876&amount=20&consumption=17&minPower=50&connector=CCS2'),
    )
    const body = await response.json()

    expect(response.status).toBe(200)
    expect(searchPunEvses).toHaveBeenCalledWith({
      latitude: 41.9,
      longitude: 12.5,
      rangeKm: 11,
      minPowerKw: 50,
      connector: 'CCS2',
    })
    expect(body.summary).toEqual({
      locationsFound: 3,
      locationsAvailable: 3,
      locationsWithPunPrice: 2,
      locationsWithListPrice: 0,
    })
    // C non ha prezzo e senza prezzo utente non entra in classifica.
    expect(body.results.map((result: { pricePerKWh: number }) => result.pricePerKWh)).toEqual([0.39, 0.59])
    // Ma è a 2 km di strada come le altre, non più vicina della vincitrice: non si mostra.
    expect(body.unpriced).toEqual([])
    expect(getMapboxRouteMatrix).toHaveBeenCalledWith({ latitude: 41.90321, longitude: 12.49876 }, [
      expect.objectContaining({ evseIds: ['B*1'] }),
      expect.objectContaining({ evseIds: ['A*1', 'A*2'] }),
      expect.objectContaining({ evseIds: ['C*1'] }),
    ])
    expect(body.results[0]).toMatchObject({
      priceSource: 'pun',
      availablePoints: 1,
      totalPoints: 1,
      details: { operator: 'Operatore B', maxPowerKw: 60, connectors: ['CCS2'] },
    })
    expect(body.results[1]).toMatchObject({ availablePoints: 1, totalPoints: 2, details: null })
  })

  it('prices stations with the operator list price and shows nearer stations without any price', async () => {
    const hpc = POWER_BANDS.find((band) => band.id === 'from150')
    vi.mocked(searchPunEvses).mockResolvedValue([
      { evseId: 'IT*ENX*E1*1', status: 'AVAILABLE', latitude: 41.92, longitude: 12.5 },
      { evseId: 'IT*AM2*E2*1', status: 'AVAILABLE', latitude: 41.901, longitude: 12.5 },
      { evseId: 'IT*ATE*E3*1', status: 'AVAILABLE', latitude: 41.94, longitude: 12.5 },
    ])
    vi.mocked(getPunTariffsForArea).mockResolvedValue(new Map())
    vi.mocked(getPunPowerBandsForArea).mockResolvedValue(new Map([['IT*ENX*E1*1', hpc!], ['IT*ATE*E3*1', hpc!]]))
    vi.mocked(getMapboxRouteMatrix).mockImplementation(async (_origin, destinations) =>
      destinations.map((destination, destinationIndex) => ({
        destinationIndex,
        distanceMeters: destination.latitude === 41.901 ? 400 : 4_000,
      })))
    vi.mocked(getPunEvseDetails).mockResolvedValue([])

    const body = await (await GET(request('lat=41.9&lng=12.5&amount=20&consumption=17'))).json()

    expect(body.summary).toMatchObject({ locationsWithPunPrice: 0, locationsWithListPrice: 1 })
    expect(body.results).toHaveLength(1)
    expect(body.results[0]).toMatchObject({
      pricePerKWh: 0.82,
      priceSource: 'listino',
      listPrice: 0.82,
      priceList: { name: 'Enel X Way', checkedOn: '2026-12-03' },
    })
    // A2A a 400 m non ha prezzo: si mostra; Atlante è più lontana della vincitrice.
    expect(body.unpriced).toEqual([
      expect.objectContaining({ latitude: 41.901, routeDistanceMeters: 400, availablePoints: 1, details: null }),
    ])
  })

  it('with a user price compares stations without a published tariff', async () => {
    vi.mocked(searchPunEvses).mockResolvedValue([
      { evseId: 'C*1', status: 'AVAILABLE', latitude: 41.902, longitude: 12.5 },
    ])
    vi.mocked(getPunTariffsForArea).mockResolvedValue(new Map())
    vi.mocked(getMapboxRouteMatrix).mockResolvedValue([{ destinationIndex: 0, distanceMeters: 300 }])
    vi.mocked(getPunEvseDetails).mockRejectedValue(new Error('PUN down'))

    const body = await (await GET(request('lat=41.9&lng=12.5&amount=20&consumption=17&price=0,59'.replace(',', '.')))).json()

    expect(body.results).toHaveLength(1)
    expect(body.results[0]).toMatchObject({ pricePerKWh: 0.59, priceSource: 'user', details: null })
  })

  it('returns an empty ranking with the summary when nothing can be compared', async () => {
    vi.mocked(searchPunEvses).mockResolvedValue([
      { evseId: 'C*1', status: 'CHARGING', latitude: 41.902, longitude: 12.5 },
    ])
    vi.mocked(getPunTariffsForArea).mockResolvedValue(new Map())

    const body = await (await GET(request('lat=41.9&lng=12.5&amount=20&consumption=17'))).json()

    expect(body).toEqual({
      results: [],
      unpriced: [],
      summary: { locationsFound: 1, locationsAvailable: 0, locationsWithPunPrice: 0, locationsWithListPrice: 0 },
    })
    expect(getMapboxRouteMatrix).not.toHaveBeenCalled()
  })

  it('without any priced station shows the nearest free ones', async () => {
    vi.mocked(searchPunEvses).mockResolvedValue([
      { evseId: 'C*1', status: 'AVAILABLE', latitude: 41.902, longitude: 12.5 },
      { evseId: 'D*1', status: 'AVAILABLE', latitude: 41.903, longitude: 12.5 },
    ])
    vi.mocked(getPunTariffsForArea).mockResolvedValue(new Map())
    vi.mocked(getMapboxRouteMatrix).mockResolvedValue([
      { destinationIndex: 0, distanceMeters: 900 },
      { destinationIndex: 1, distanceMeters: 500 },
    ])
    vi.mocked(getPunEvseDetails).mockResolvedValue([])

    const body = await (await GET(request('lat=41.9&lng=12.5&amount=20&consumption=17'))).json()

    expect(body.results).toEqual([])
    expect(body.unpriced.map((location: { routeDistanceMeters: number }) => location.routeDistanceMeters)).toEqual([500, 900])
  })

  it('answers 502 when the PUN is unreachable', async () => {
    vi.mocked(searchPunEvses).mockRejectedValue(new Error('timeout'))
    vi.mocked(getPunTariffsForArea).mockResolvedValue(new Map())
    vi.spyOn(console, 'error').mockImplementation(() => {})

    expect((await GET(request('lat=41.9&lng=12.5&amount=20&consumption=17'))).status).toBe(502)
  })
})
