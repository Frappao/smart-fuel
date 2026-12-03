import { beforeEach, describe, expect, it, vi } from 'vitest'

import { createSupabaseServerClient } from '../../supabase/server'
import { fetchLiveStations } from './fetchLiveStations'
import { importMimitLivePrices } from './importMimitLivePrices'

vi.mock('../../supabase/server', () => ({ createSupabaseServerClient: vi.fn() }))
vi.mock('./fetchLiveStations', () => ({ fetchLiveStations: vi.fn() }))

const NOW = new Date('2026-12-03T09:00:00Z') // 10:00 in Italia

function mockSupabase(latestStored: string | null) {
  const lte = vi.fn()
  const latestQuery = {
    select: vi.fn(() => latestQuery),
    not: vi.fn(() => latestQuery),
    lte: vi.fn((...args: unknown[]) => {
      lte(...args)
      return latestQuery
    }),
    order: vi.fn(() => latestQuery),
    limit: vi.fn(async () => ({
      data: latestStored ? [{ communicated_at: latestStored }] : [],
      error: null,
    })),
  }
  const stationsIn = vi.fn(async (_column: string, ids: number[]) => ({
    // L'impianto 99 non è ancora in anagrafica.
    data: ids.filter((id) => id !== 99).map((id) => ({ id: id * 10, mimit_id: id })),
    error: null,
  }))
  const rpc = vi.fn(async (_name: string, { p_rows }: { p_rows: unknown[] }) => ({
    data: [{ written: p_rows.length, kept_newer: 1 }],
    error: null,
  }))
  const client = {
    from: vi.fn((table: string) =>
      table === 'fuel_prices' ? latestQuery : { select: vi.fn(() => ({ in: stationsIn })) },
    ),
    rpc,
  }

  vi.mocked(createSupabaseServerClient).mockReturnValue(client as never)
  return { lte, stationsIn, rpc }
}

describe('importMimitLivePrices', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('upserts only stations newer than the latest stored price minus the margin', async () => {
    const { lte, stationsIn, rpc } = mockSupabase('2026-12-03T09:30:00+00:00')
    vi.mocked(fetchLiveStations).mockResolvedValue({
      regions: 20,
      failedRegions: [],
      stations: [
        { id: 1, insertDate: '2026-12-03T09:47:19+01:00', fuels: [{ name: 'Benzina', price: 1.874, isSelf: true }] },
        // Prima di 08:30 (09:30 meno 60 minuti): già salvato.
        { id: 2, insertDate: '2026-12-03T08:15:00+01:00', fuels: [{ name: 'Benzina', price: 1.8, isSelf: true }] },
        { id: 99, insertDate: '2026-12-03T09:50:00+01:00', fuels: [{ name: 'GPL', price: 0.7, isSelf: false }] },
      ],
    })

    const result = await importMimitLivePrices(NOW)

    expect(lte).toHaveBeenCalledWith('communicated_at', '2026-12-03T10:00:00Z')
    expect(stationsIn).toHaveBeenCalledWith('mimit_id', [1, 99])
    expect(rpc).toHaveBeenCalledWith('upsert_fuel_prices_if_newer', {
      p_rows: [
        {
          station_id: 10,
          fuel_type: 'Benzina',
          price: 1.874,
          is_self: true,
          communicated_at: '2026-12-03T09:47:19',
          updated_at: NOW.toISOString(),
        },
      ],
    })
    expect(result).toEqual({
      liveStations: 3,
      changedStations: 2,
      pricesWritten: 1,
      pricesKeptNewer: 1,
      pricesSkipped: 1,
      since: '2026-12-03T08:30:00',
      failedRegions: [],
    })
  })

  it('does not call the database when nothing changed', async () => {
    const { rpc } = mockSupabase('2026-12-03T09:59:00+00:00')
    vi.mocked(fetchLiveStations).mockResolvedValue({
      regions: 20,
      failedRegions: [],
      stations: [{ id: 2, insertDate: '2026-12-03T08:15:00+01:00', fuels: [{ name: 'Benzina', price: 1.8, isSelf: true }] }],
    })

    const result = await importMimitLivePrices(NOW)

    expect(rpc).not.toHaveBeenCalled()
    expect(result.pricesWritten).toBe(0)
  })

  it('does not write in dry run', async () => {
    const { rpc } = mockSupabase('2026-12-03T09:30:00+00:00')
    vi.mocked(fetchLiveStations).mockResolvedValue({
      regions: 20,
      failedRegions: [],
      stations: [{ id: 1, insertDate: '2026-12-03T09:47:19+01:00', fuels: [{ name: 'Benzina', price: 1.874, isSelf: true }] }],
    })

    const result = await importMimitLivePrices(NOW, { dryRun: true })

    expect(rpc).not.toHaveBeenCalled()
    expect(result.pricesWritten).toBe(1)
  })

  it('fails when the API returns no station at all', async () => {
    mockSupabase(null)
    vi.mocked(fetchLiveStations).mockResolvedValue({
      regions: 20,
      stations: [],
      failedRegions: [{ region: 'Abruzzo', error: 'MIMIT live /search/area failed: fetch failed' }],
    })

    await expect(importMimitLivePrices(NOW)).rejects.toThrow(
      'MIMIT live: nessun distributore ricevuto (1/20 regioni fallite): MIMIT live /search/area failed: fetch failed',
    )
  })
})
