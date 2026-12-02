import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createSupabaseServerClient } from '../supabase/server'
import { downloadMimitCsv } from './downloadMimitCsv'
import { importMimitFuelPrices } from './importMimitFuelPrices'
import { parseFuelPricesCsv } from './parseFuelPricesCsv'
import type { MimitFuelPriceRow } from './types'

vi.mock('../supabase/server', () => ({
  createSupabaseServerClient: vi.fn(),
}))
vi.mock('./downloadMimitCsv', () => ({ downloadMimitCsv: vi.fn() }))
vi.mock('./parseFuelPricesCsv', () => ({ parseFuelPricesCsv: vi.fn() }))

interface MockDatabaseError {
  message: string
}

interface StationLookupRow {
  id: number
  mimit_id: number
}

interface StationPage {
  data: StationLookupRow[] | null
  error: MockDatabaseError | null
}

function makeFuelPrice(
  mimitId: number,
  communicatedAt: string | null = '06/08/2026 13:30:09',
): MimitFuelPriceRow {
  return {
    mimitId,
    fuelType: 'Benzina',
    price: 1.799,
    isSelf: true,
    communicatedAt,
  }
}

function arrangeSupabaseClient({
  stationPages,
  upsertErrors = [],
  keptNewerPerBatch = [],
  cleanupError = null,
}: {
  stationPages: StationPage[]
  upsertErrors?: Array<MockDatabaseError | null>
  keptNewerPerBatch?: number[]
  cleanupError?: MockDatabaseError | null
}) {
  const range = vi.fn()

  for (const page of stationPages) {
    range.mockResolvedValueOnce(page)
  }

  const select = vi.fn(() => ({ range }))
  let batchIndex = 0
  const rpc = vi.fn(
    async (_name: string, { p_rows }: { p_rows: unknown[] }) => {
      const index = batchIndex
      batchIndex += 1
      const error = upsertErrors[index] ?? null

      return error
        ? { data: null, error }
        : {
            data: [
              { written: p_rows.length, kept_newer: keptNewerPerBatch[index] ?? 0 },
            ],
            error: null,
          }
    },
  )

  const cleanupResult = { error: cleanupError }
  const or = vi.fn().mockResolvedValue(cleanupResult)
  // La query di pulizia si può attendere direttamente o dopo .or().
  const lt = vi.fn(() => ({
    or,
    then: (resolve: (value: typeof cleanupResult) => unknown) =>
      resolve(cleanupResult),
  }))
  const deleteRows = vi.fn(() => ({ lt }))
  const from = vi.fn((table: string) => {
    if (table === 'stations') {
      return { select }
    }

    return { delete: deleteRows }
  })

  vi.mocked(createSupabaseServerClient).mockReturnValue({
    from,
    rpc,
  } as unknown as ReturnType<typeof createSupabaseServerClient>)

  return { deleteRows, from, lt, or, range, rpc, select }
}

describe('importMimitFuelPrices', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-08-10T08:30:00.000Z'))
    vi.mocked(downloadMimitCsv).mockResolvedValue('fuel prices csv')
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('paginates all stations, imports matched prices in batches, and skips unmatched prices', async () => {
    const firstPage = Array.from({ length: 1_000 }, (_, index) => ({
      id: index + 10_000,
      mimit_id: index + 1,
    }))
    const secondPage = [{ id: 11_000, mimit_id: 1_001 }]
    const prices = [
      ...Array.from({ length: 501 }, (_, index) => makeFuelPrice(index + 1)),
      makeFuelPrice(999_999),
    ]
    vi.mocked(parseFuelPricesCsv).mockReturnValue(prices)
    const { deleteRows, lt, or, range, rpc } = arrangeSupabaseClient({
      stationPages: [
        { data: firstPage, error: null },
        { data: secondPage, error: null },
      ],
    })

    await expect(importMimitFuelPrices()).resolves.toEqual({
      totalParsed: 502,
      totalImported: 501,
      totalSkipped: 1,
      totalKeptNewer: 0,
    })

    expect(downloadMimitCsv).toHaveBeenCalledWith('fuel_prices')
    expect(parseFuelPricesCsv).toHaveBeenCalledWith('fuel prices csv')
    expect(range).toHaveBeenNthCalledWith(1, 0, 999)
    expect(range).toHaveBeenNthCalledWith(2, 1_000, 1_999)
    expect(rpc).toHaveBeenCalledTimes(2)
    expect(rpc).toHaveBeenNthCalledWith(1, 'upsert_fuel_prices_if_newer', {
      p_rows: expect.any(Array),
    })
    expect(rpc.mock.calls[0][1].p_rows).toHaveLength(500)
    expect(rpc.mock.calls[1][1].p_rows).toHaveLength(1)
    expect(rpc.mock.calls[0][1].p_rows[0]).toEqual(
      expect.objectContaining({
        station_id: 10_000,
        fuel_type: 'Benzina',
        communicated_at: '2026-08-06T13:30:09',
      }),
    )
    expect(lt).toHaveBeenCalledWith(
      'updated_at',
      '2026-08-10T08:30:00.000Z',
    )
    expect(or).toHaveBeenCalledWith(
      'communicated_at.is.null,communicated_at.lte."2026-08-06T13:30:09"',
    )
    expect(rpc.mock.invocationCallOrder[1]).toBeLessThan(
      deleteRows.mock.invocationCallOrder[0],
    )
  })

  it('reports prices kept because the database already has a newer communication', async () => {
    const stations = Array.from({ length: 501 }, (_, index) => ({
      id: index + 1_000,
      mimit_id: index + 1,
    }))
    vi.mocked(parseFuelPricesCsv).mockReturnValue(
      Array.from({ length: 501 }, (_, index) => makeFuelPrice(index + 1)),
    )
    arrangeSupabaseClient({
      stationPages: [{ data: stations, error: null }],
      keptNewerPerBatch: [3, 1],
    })

    await expect(importMimitFuelPrices()).resolves.toEqual(
      expect.objectContaining({ totalImported: 501, totalKeptNewer: 4 }),
    )
  })

  it('spares rows communicated after the newest price in the file', async () => {
    vi.mocked(parseFuelPricesCsv).mockReturnValue([
      makeFuelPrice(1, '05/08/2026 09:00:00'),
      makeFuelPrice(2, '07/08/2026 08:01:20'),
      makeFuelPrice(3, null),
    ])
    const { or } = arrangeSupabaseClient({
      stationPages: [
        {
          data: [
            { id: 10, mimit_id: 1 },
            { id: 20, mimit_id: 2 },
            { id: 30, mimit_id: 3 },
          ],
          error: null,
        },
      ],
    })

    await importMimitFuelPrices()

    expect(or).toHaveBeenCalledWith(
      'communicated_at.is.null,communicated_at.lte."2026-08-07T08:01:20"',
    )
  })

  it('cleans up by updated_at only when the file has no communication dates', async () => {
    vi.mocked(parseFuelPricesCsv).mockReturnValue([makeFuelPrice(1, null)])
    const { lt, or } = arrangeSupabaseClient({
      stationPages: [{ data: [{ id: 10, mimit_id: 1 }], error: null }],
    })

    await importMimitFuelPrices()

    expect(lt).toHaveBeenCalledOnce()
    expect(or).not.toHaveBeenCalled()
  })

  it('propagates a station pagination error before importing or cleaning up', async () => {
    const fullPage = Array.from({ length: 1_000 }, (_, index) => ({
      id: index + 1,
      mimit_id: index + 1,
    }))
    vi.mocked(parseFuelPricesCsv).mockReturnValue([makeFuelPrice(1)])
    const { deleteRows, range, rpc } = arrangeSupabaseClient({
      stationPages: [
        { data: fullPage, error: null },
        { data: null, error: { message: 'page unavailable' } },
      ],
    })

    await expect(importMimitFuelPrices()).rejects.toThrow(
      'MIMIT fuel prices import failed while loading stations page 2: page unavailable',
    )

    expect(range).toHaveBeenCalledTimes(2)
    expect(rpc).not.toHaveBeenCalled()
    expect(deleteRows).not.toHaveBeenCalled()
  })

  it('propagates an upsert error and does not run cleanup', async () => {
    const stations = Array.from({ length: 501 }, (_, index) => ({
      id: index + 1_000,
      mimit_id: index + 1,
    }))
    vi.mocked(parseFuelPricesCsv).mockReturnValue(
      Array.from({ length: 501 }, (_, index) => makeFuelPrice(index + 1)),
    )
    const { deleteRows, rpc } = arrangeSupabaseClient({
      stationPages: [{ data: stations, error: null }],
      upsertErrors: [null, { message: 'write failed' }],
    })

    await expect(importMimitFuelPrices()).rejects.toThrow(
      'MIMIT fuel prices import failed for batch 2: write failed',
    )

    expect(rpc).toHaveBeenCalledTimes(2)
    expect(deleteRows).not.toHaveBeenCalled()
  })

  it('propagates a cleanup error after every price batch succeeds', async () => {
    vi.mocked(parseFuelPricesCsv).mockReturnValue([makeFuelPrice(7)])
    const { deleteRows, rpc } = arrangeSupabaseClient({
      stationPages: [{ data: [{ id: 70, mimit_id: 7 }], error: null }],
      cleanupError: { message: 'cleanup failed' },
    })

    await expect(importMimitFuelPrices()).rejects.toThrow(
      'MIMIT fuel prices cleanup failed: cleanup failed',
    )

    expect(rpc).toHaveBeenCalledOnce()
    expect(deleteRows).toHaveBeenCalledOnce()
  })

  it('aborts and does not delete existing prices when no valid fuel prices match', async () => {
    vi.mocked(parseFuelPricesCsv).mockReturnValue([])
    const { deleteRows, rpc } = arrangeSupabaseClient({
      stationPages: [{ data: [{ id: 70, mimit_id: 7 }], error: null }],
    })

    await expect(importMimitFuelPrices()).rejects.toThrow(
      'MIMIT fuel prices import aborted: no valid fuel prices matched',
    )

    expect(rpc).not.toHaveBeenCalled()
    expect(deleteRows).not.toHaveBeenCalled()
  })
})
