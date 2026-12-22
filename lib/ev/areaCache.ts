import 'server-only'

/**
 * Cache in memoria (un'ora) di dati PUN calcolati per zona: prezzi e fasce
 * di potenza dei punti. Ricerche vicine riusano lo stesso calcolo.
 */
export interface PunArea {
  latitude: number
  longitude: number
  rangeKm: number
}

const CACHE_TTL_MS = 60 * 60_000
const MAX_CACHED_AREAS = 200

function areaKey({ latitude, longitude, rangeKm }: PunArea): string {
  // Circa 2 km di griglia.
  return `${latitude.toFixed(2)},${longitude.toFixed(2)},${rangeKm}`
}

/**
 * `load` riceve la zona sulla griglia di 2 km, con il raggio allargato
 * perché contenga quella richiesta. Se fallisce si usa `fallback` e la zona
 * si ricalcola alla ricerca successiva: la cache non fallisce mai.
 */
export function createPunAreaCache<T>(label: string, load: (area: PunArea) => Promise<T>, fallback: () => T) {
  const cache = new Map<string, { value: Promise<T>; expiresAt: number }>()

  function get(requestedArea: PunArea): Promise<T> {
    // Raggio al km superiore: 10,1 e 10,2 km non devono ripetere le stesse query.
    const area = { ...requestedArea, rangeKm: Math.ceil(requestedArea.rangeKm) }
    const key = areaKey(area)
    const now = Date.now()
    const cached = cache.get(key)

    if (cached && cached.expiresAt > now) return cached.value

    const value = load({
      latitude: Number(area.latitude.toFixed(2)),
      longitude: Number(area.longitude.toFixed(2)),
      rangeKm: area.rangeKm + 1,
    }).catch((error: unknown) => {
      console.error(`${label} unavailable`, error)
      cache.delete(key)
      return fallback()
    })

    if (cache.size >= MAX_CACHED_AREAS) {
      for (const [cachedKey, entry] of cache) {
        if (entry.expiresAt <= now || cache.size >= MAX_CACHED_AREAS) cache.delete(cachedKey)
        if (cache.size < MAX_CACHED_AREAS / 2) break
      }
    }

    cache.set(key, { value, expiresAt: now + CACHE_TTL_MS })
    return value
  }

  return { get, clear: () => cache.clear() }
}
