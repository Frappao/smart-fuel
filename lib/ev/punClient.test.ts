import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { getPunEvseDetails, resetPunCredentialsForTests, searchPunEvses, signPunRequest } from './punClient'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function mockCognitoThen(...punResponses: Response[]) {
  const fetchMock = vi.fn()
  fetchMock
    .mockResolvedValueOnce(jsonResponse({ IdentityId: 'eu-south-1:guest' }))
    .mockResolvedValueOnce(
      jsonResponse({
        Credentials: { AccessKeyId: 'AKID', SecretKey: 'SECRET', SessionToken: 'TOKEN', Expiration: Date.now() / 1000 + 3600 },
      }),
    )
  for (const response of punResponses) fetchMock.mockResolvedValueOnce(response)
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('signPunRequest', () => {
  it('produces a deterministic SigV4 header for API Gateway', () => {
    const headers = signPunRequest({
      method: 'POST',
      path: '/v1/chargepoints/group',
      body: '["IT*ABC*1"]',
      credentials: { accessKeyId: 'AKID', secretKey: 'SECRET', sessionToken: 'TOKEN' },
      now: new Date('2026-12-03T10:00:00Z'),
    })

    expect(headers['X-Amz-Date']).toBe('20261203T100000Z')
    expect(headers.Authorization).toMatch(
      /^AWS4-HMAC-SHA256 Credential=AKID\/20261203\/eu-south-1\/execute-api\/aws4_request, SignedHeaders=content-type;host;x-amz-date;x-amz-security-token, Signature=[0-9a-f]{64}$/,
    )
    expect(
      signPunRequest({
        method: 'POST',
        path: '/v1/chargepoints/group',
        body: '["IT*ABC*1"]',
        credentials: { accessKeyId: 'AKID', secretKey: 'SECRET', sessionToken: 'TOKEN' },
        now: new Date('2026-12-03T10:00:00Z'),
      }).Authorization,
    ).toBe(headers.Authorization)
  })
})

describe('PUN client', () => {
  beforeEach(() => {
    resetPunCredentialsForTests()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('searches an area with filters and parses status and coordinates', async () => {
    const fetchMock = mockCognitoThen(
      jsonResponse({
        content: [
          { evse_id: 'IT*A*1', status: 'AVAILABLE', coordinates: { latitude: 41.9, longitude: 12.5 } },
          { evse_id: 'IT*A*2', coordinates: { latitude: 'x', longitude: 12.5 } },
        ],
        last: true,
      }),
    )

    const evses = await searchPunEvses({ latitude: 41.9, longitude: 12.5, rangeKm: 10, minPowerKw: 50, connector: 'CCS2' })

    expect(evses).toEqual([{ evseId: 'IT*A*1', status: 'AVAILABLE', latitude: 41.9, longitude: 12.5 }])
    const [url, init] = fetchMock.mock.calls[2]
    expect(url).toBe('https://api.pun.piattaformaunicanazionale.it/v1/chargepoints/public/map/search')
    expect(JSON.parse(init.body)).toEqual({
      page: 0,
      size: 12_000,
      search_area: { range: 10, latitude: 41.9, longitude: 12.5 },
      max_electric_power: { minPower: 50_000, maxPower: 450_000 },
      connectors_standard: ['CCS2'],
    })
    expect(init.headers.Authorization).toContain('Credential=AKID/')
  })

  it('searches a power band with both ends in watts', async () => {
    const fetchMock = mockCognitoThen(jsonResponse({ content: [], last: true }))

    await searchPunEvses({ latitude: 41.9, longitude: 12.5, rangeKm: 10, minPowerKw: 50, powerRangeKw: { min: 23.001, max: 43.5 } })

    expect(JSON.parse(fetchMock.mock.calls[2][1].body).max_electric_power).toEqual({ minPower: 23_001, maxPower: 43_500 })
  })

  it('treats the PUN 404 as an empty search', async () => {
    mockCognitoThen(jsonResponse({ message: 'No charging points found' }, 404))

    expect(await searchPunEvses({ latitude: 41.9, longitude: 12.5, rangeKm: 1 })).toEqual([])
  })

  it('maps charge point details', async () => {
    mockCognitoThen(
      jsonResponse([
        {
          evse_id: 'IT*A*1',
          status: 'CHARGING',
          businessName: 'Operatore',
          locationId: 'loc',
          location: {
            address: 'Via Roma 1',
            city: 'Roma',
            state: 'Roma',
            postal_code: '00100',
            opening_times: { twentyfourseven: true },
            coordinates: { latitude: 41.9, longitude: 12.5 },
          },
          connectors: [{ standard: 'IEC_62196_T2_COMBO', power_type: 'DC', max_electric_power: 150000 }],
        },
      ]),
    )

    expect(await getPunEvseDetails(['IT*A*1'])).toEqual([
      {
        evseId: 'IT*A*1',
        status: 'CHARGING',
        operator: 'Operatore',
        address: 'Via Roma 1',
        city: 'Roma',
        province: 'Roma',
        postalCode: '00100',
        latitude: 41.9,
        longitude: 12.5,
        locationId: 'loc',
        isOpen24h: true,
        connectors: [{ standard: 'IEC_62196_T2_COMBO', powerType: 'DC', maxPowerKw: 150 }],
      },
    ])
  })
})
