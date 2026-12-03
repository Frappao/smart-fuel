import type { LiveStation } from './mapLiveStations'

/**
 * API del sito ufficiale carburanti.mise.gov.it/ospzSearch. Non documentata:
 * può cambiare senza preavviso (docs/prezzi-live.md). Risponde da reti
 * italiane ma non dai datacenter AWS (database Supabase, funzioni Vercel).
 */
export const MIMIT_LIVE_API_BASE = 'https://carburanti.mise.gov.it/ospzApi'

const REQUEST_TIMEOUT_MS = 30_000
const ATTEMPTS = 2
const PAUSE_BETWEEN_REGIONS_MS = 300
const REQUEST_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (compatible; Rifornio/1.0; +https://rifornio.it)',
  Accept: 'application/json',
}

export interface LiveRegion {
  id: string
  description: string
}

export interface FetchLiveStationsResult {
  stations: LiveStation[]
  regions: number
  /** Regioni non scaricate, con il motivo: non fermano le altre. */
  failedRegions: Array<{ region: string; error: string }>
}

type Fetch = typeof fetch

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** Messaggio con il codice di rete (es. "fetch failed (ENOTFOUND)"). */
function describeError(error: unknown): string {
  if (!(error instanceof Error)) return String(error)
  const code = (error.cause as { code?: unknown } | undefined)?.code
  return typeof code === 'string' ? `${error.message} (${code})` : error.message
}

async function requestJson<T>(fetchImpl: Fetch, path: string, body?: unknown): Promise<T> {
  let lastError: unknown

  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    try {
      const response = await fetchImpl(`${MIMIT_LIVE_API_BASE}${path}`, {
        method: body === undefined ? 'GET' : 'POST',
        cache: 'no-store',
        headers:
          body === undefined ? REQUEST_HEADERS : { ...REQUEST_HEADERS, 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      })

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`)
      }

      return (await response.json()) as T
    } catch (error) {
      lastError = error
      if (attempt < ATTEMPTS) await sleep(1_000)
    }
  }

  throw new Error(`MIMIT live ${path} failed: ${describeError(lastError)}`)
}

export async function fetchLiveRegions(fetchImpl: Fetch = fetch): Promise<LiveRegion[]> {
  const data = await requestJson<{ results?: LiveRegion[] }>(fetchImpl, '/registry/region')
  const regions = data.results ?? []

  if (regions.length === 0) {
    throw new Error('MIMIT live: elenco regioni vuoto')
  }

  return regions
}

/**
 * Tutti i distributori d'Italia con i prezzi correnti: una chiamata
 * `search/area` per regione, una alla volta (circa 12 MB, 20 secondi).
 */
export async function fetchLiveStations(
  fetchImpl: Fetch = fetch,
  pauseMs = PAUSE_BETWEEN_REGIONS_MS,
): Promise<FetchLiveStationsResult> {
  const regions = await fetchLiveRegions(fetchImpl)
  const stations: LiveStation[] = []
  const failedRegions: FetchLiveStationsResult['failedRegions'] = []

  for (const [index, region] of regions.entries()) {
    if (index > 0 && pauseMs > 0) await sleep(pauseMs)

    try {
      const data = await requestJson<{ results?: LiveStation[] }>(fetchImpl, '/search/area', {
        region: Number(region.id),
      })
      stations.push(...(data.results ?? []))
    } catch (error) {
      failedRegions.push({
        region: region.description,
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }

  return { stations, regions: regions.length, failedRegions }
}
