import 'server-only'

import { createSupabaseServerClient } from '../../supabase/server'
import {
  shiftWallClock,
  storedCommunicatedAtToWallClock,
  toItalianWallClock,
} from '../italianWallClock'
import { fetchLiveStations } from './fetchLiveStations'
import { mapLiveStations } from './mapLiveStations'

const UPSERT_BATCH_SIZE = 500
const STATION_LOOKUP_CHUNK = 300
/**
 * Margine sull'ultima comunicazione già salvata: un distributore può comparire
 * nell'API qualche minuto dopo aver comunicato. Il controllo vero sulla data
 * lo fa upsert_fuel_prices_if_newer, riga per riga.
 */
const SINCE_MARGIN_MINUTES = 60

export interface ImportMimitLivePricesResult {
  /** Distributori letti dall'API. */
  liveStations: number
  /** Distributori che hanno comunicato dopo l'ultimo prezzo salvato (meno il margine). */
  changedStations: number
  /** Righe inviate al database (in prova a vuoto: quelle che verrebbero inviate). */
  pricesWritten: number
  /** Righe in cui è rimasto il prezzo salvato, già più recente. */
  pricesKeptNewer: number
  /** Righe di distributori non ancora in anagrafica: li aggiunge l'import giornaliero. */
  pricesSkipped: number
  since: string | null
  failedRegions: Array<{ region: string; error: string }>
}

interface UpsertResultRow {
  written: number
  kept_newer: number
}

type SupabaseClient = ReturnType<typeof createSupabaseServerClient>

/** Ultima comunicazione salvata, escluse date future errate. */
async function getLatestStoredCommunication(supabase: SupabaseClient, now: Date): Promise<string | null> {
  const { data, error } = await supabase
    .from('fuel_prices')
    .select('communicated_at')
    .not('communicated_at', 'is', null)
    // communicated_at è l'ora italiana salvata come UTC: si confronta con
    // l'ora italiana di adesso scritta allo stesso modo.
    .lte('communicated_at', `${toItalianWallClock(now)}Z`)
    .order('communicated_at', { ascending: false })
    .limit(1)

  if (error) {
    throw new Error(`MIMIT live: lettura ultima comunicazione fallita: ${error.message}`)
  }

  const latest = data?.[0]?.communicated_at
  return latest ? storedCommunicatedAtToWallClock(latest) : null
}

async function getStationIds(supabase: SupabaseClient, mimitIds: number[]): Promise<Map<number, number>> {
  const ids = new Map<number, number>()

  for (let offset = 0; offset < mimitIds.length; offset += STATION_LOOKUP_CHUNK) {
    const chunk = mimitIds.slice(offset, offset + STATION_LOOKUP_CHUNK)
    const { data, error } = await supabase.from('stations').select('id, mimit_id').in('mimit_id', chunk)

    if (error) {
      throw new Error(`MIMIT live: lettura impianti fallita: ${error.message}`)
    }

    for (const row of (data ?? []) as Array<{ id: number; mimit_id: number }>) {
      ids.set(row.mimit_id, row.id)
    }
  }

  return ids
}

/**
 * Prezzi correnti dall'API live del MIMIT (docs/prezzi-live.md). Affianca
 * l'import giornaliero del CSV, che resta la base: aggiorna solo i prezzi
 * comunicati dopo l'ultimo salvato e non cancella niente.
 */
export async function importMimitLivePrices(
  now: Date = new Date(),
  { dryRun = false }: { dryRun?: boolean } = {},
): Promise<ImportMimitLivePricesResult> {
  const supabase = createSupabaseServerClient()
  const latestStored = await getLatestStoredCommunication(supabase, now)
  const since = latestStored ? shiftWallClock(latestStored, -SINCE_MARGIN_MINUTES) : null
  const live = await fetchLiveStations()

  if (live.stations.length === 0) {
    throw new Error(
      `MIMIT live: nessun distributore ricevuto (${live.failedRegions.length}/${live.regions} regioni fallite)` +
        (live.failedRegions[0] ? `: ${live.failedRegions[0].error}` : ''),
    )
  }

  const mapped = mapLiveStations(live.stations, { since, now })
  const stationIds = await getStationIds(supabase, [...new Set(mapped.rows.map((row) => row.mimitId))])
  const updatedAt = now.toISOString()
  const rows = []
  let pricesSkipped = 0

  for (const row of mapped.rows) {
    const stationId = stationIds.get(row.mimitId)

    if (stationId === undefined) {
      pricesSkipped += 1
      continue
    }

    rows.push({
      station_id: stationId,
      fuel_type: row.fuelType,
      price: row.price,
      is_self: row.isSelf,
      communicated_at: row.communicatedAt,
      updated_at: updatedAt,
    })
  }

  let pricesWritten = 0
  let pricesKeptNewer = 0

  // Prova a vuoto: legge API e database ma non scrive.
  for (let offset = 0; !dryRun && offset < rows.length; offset += UPSERT_BATCH_SIZE) {
    const batch = rows.slice(offset, offset + UPSERT_BATCH_SIZE)
    const { data, error } = await supabase.rpc('upsert_fuel_prices_if_newer', { p_rows: batch })

    if (error) {
      throw new Error(`MIMIT live: salvataggio prezzi fallito: ${error.message}`)
    }

    const result = (data as UpsertResultRow[] | null)?.[0]
    pricesWritten += result?.written ?? batch.length
    pricesKeptNewer += result?.kept_newer ?? 0
  }

  return {
    liveStations: live.stations.length,
    changedStations: mapped.stations,
    pricesWritten: dryRun ? rows.length : pricesWritten,
    pricesKeptNewer,
    pricesSkipped,
    since,
    failedRegions: live.failedRegions,
  }
}
