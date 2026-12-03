import { describe, expect, it, vi } from 'vitest'

import { fetchLiveStations, MIMIT_LIVE_API_BASE } from './fetchLiveStations'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

describe('fetchLiveStations', () => {
  it('fetches every region and keeps going when one fails', async () => {
    const fetchMock = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const path = String(url).replace(MIMIT_LIVE_API_BASE, '')

      if (path === '/registry/region') {
        return jsonResponse({
          results: [
            { id: '2', description: 'Abruzzo' },
            { id: '19', description: 'Lombardia' },
          ],
        })
      }

      const { region } = JSON.parse(String(init?.body))
      return region === 19
        ? jsonResponse({ success: false }, 503)
        : jsonResponse({ success: true, results: [{ id: 22075, insertDate: null, fuels: [] }] })
    })

    const result = await fetchLiveStations(fetchMock as typeof fetch, 0)

    expect(result.regions).toBe(2)
    expect(result.stations).toEqual([{ id: 22075, insertDate: null, fuels: [] }])
    expect(result.failedRegions).toEqual([
      { region: 'Lombardia', error: 'MIMIT live /search/area failed: HTTP 503' },
    ])

    const areaCall = fetchMock.mock.calls.find(([url]) => String(url).endsWith('/search/area'))
    expect(areaCall?.[1]).toMatchObject({
      method: 'POST',
      body: JSON.stringify({ region: 2 }),
      headers: expect.objectContaining({ 'Content-Type': 'application/json' }),
    })
    // Due tentativi per la regione che fallisce.
    expect(fetchMock).toHaveBeenCalledTimes(1 + 1 + 2)
  })

  it('fails when the region list cannot be read', async () => {
    const fetchMock = vi.fn(async () => {
      throw new TypeError('fetch failed')
    })

    await expect(fetchLiveStations(fetchMock as typeof fetch, 0)).rejects.toThrow(
      'MIMIT live /registry/region failed: fetch failed',
    )
  })
})
