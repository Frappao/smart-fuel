import 'server-only'

import { createSupabaseServerClient } from '../supabase/server'
import { downloadMimitCsv } from './downloadMimitCsv'
import { mapFuelPriceToDatabaseRow } from './mapFuelPriceToDatabaseRow'
import { parseFuelPricesCsv } from './parseFuelPricesCsv'

const IMPORT_BATCH_SIZE = 500
const STATIONS_PAGE_SIZE = 1_000

interface StationLookupRow {
  id: number
  mimit_id: number
}

interface UpsertFuelPricesResultRow {
  written: number
  kept_newer: number
}

export interface ImportMimitFuelPricesResult {
  totalParsed: number
  totalImported: number
  totalSkipped: number
  /** Righe in cui è rimasto il prezzo salvato, comunicato dopo quello del file. */
  totalKeptNewer: number
}

/**
 * Comunicazione più recente del file (ora italiana senza fuso, come in
 * communicated_at). Le date ISO nello stesso formato si confrontano come testo.
 */
function latestCommunicatedAt(
  rows: Array<{ communicated_at: string | null }>,
): string | null {
  let latest: string | null = null

  for (const row of rows) {
    if (row.communicated_at !== null && (latest === null || row.communicated_at > latest)) {
      latest = row.communicated_at
    }
  }

  return latest
}

export async function importMimitFuelPrices(): Promise<ImportMimitFuelPricesResult> {
  const importStartedAt = new Date().toISOString()
  const csv = await downloadMimitCsv('fuel_prices')
  const prices = parseFuelPricesCsv(csv)
  const supabase = createSupabaseServerClient()
  const stations: StationLookupRow[] = []

  for (let offset = 0; ; offset += STATIONS_PAGE_SIZE) {
    const pageNumber = Math.floor(offset / STATIONS_PAGE_SIZE) + 1
    const { data, error } = await supabase
      .from('stations')
      .select('id, mimit_id')
      .range(offset, offset + STATIONS_PAGE_SIZE - 1)

    if (error) {
      throw new Error(
        `MIMIT fuel prices import failed while loading stations page ${pageNumber}: ${error.message}`,
      )
    }

    const page = data ?? []
    stations.push(...page)

    if (page.length < STATIONS_PAGE_SIZE) {
      break
    }
  }

  const stationIdsByMimitId = new Map<number, number>(
    stations.map((station) => [station.mimit_id, station.id]),
  )
  const rows = []
  let totalSkipped = 0

  for (const price of prices) {
    const stationId = stationIdsByMimitId.get(price.mimitId)

    if (stationId === undefined) {
      totalSkipped += 1
      continue
    }

    rows.push(mapFuelPriceToDatabaseRow(price, stationId))
  }

  if (rows.length === 0) {
    throw new Error(
      'MIMIT fuel prices import aborted: no valid fuel prices matched',
    )
  }

  let totalImported = 0
  let totalKeptNewer = 0

  for (let offset = 0; offset < rows.length; offset += IMPORT_BATCH_SIZE) {
    const batch = rows.slice(offset, offset + IMPORT_BATCH_SIZE)
    const batchNumber = Math.floor(offset / IMPORT_BATCH_SIZE) + 1
    // Il file è l'estrazione del giorno prima: la funzione non sovrascrive i
    // prezzi comunicati dopo (es. quelli live, docs/prezzi-live.md).
    const { data, error } = await supabase.rpc('upsert_fuel_prices_if_newer', {
      p_rows: batch,
    })

    if (error) {
      throw new Error(
        `MIMIT fuel prices import failed for batch ${batchNumber}: ${error.message}`,
      )
    }

    const result = (data as UpsertFuelPricesResultRow[] | null)?.[0]
    totalImported += result?.written ?? batch.length
    totalKeptNewer += result?.kept_newer ?? 0
  }

  // Cancella le righe che il file non contiene più, ma non quelle comunicate
  // dopo l'estrazione: il file non può ancora conoscerle.
  const fileLatestCommunicatedAt = latestCommunicatedAt(rows)
  const staleRows = supabase
    .from('fuel_prices')
    .delete()
    .lt('updated_at', importStartedAt)
  const { error: cleanupError } = await (fileLatestCommunicatedAt === null
    ? staleRows
    : staleRows.or(
        `communicated_at.is.null,communicated_at.lte."${fileLatestCommunicatedAt}"`,
      ))

  if (cleanupError) {
    throw new Error(
      `MIMIT fuel prices cleanup failed: ${cleanupError.message}`,
    )
  }

  return {
    totalParsed: prices.length,
    totalImported,
    totalSkipped,
    totalKeptNewer,
  }
}
