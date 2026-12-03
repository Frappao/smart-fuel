import { toItalianWallClock } from '../italianWallClock'

/** Distributore come lo restituisce `POST /ospzApi/search/area`. */
export interface LiveStation {
  /** Coincide con stations.mimit_id. */
  id: number
  insertDate: string | null
  fuels: Array<{
    name: string
    price: number
    isSelf: boolean
  }> | null
}

export interface LivePriceRow {
  mimitId: number
  fuelType: string
  price: number
  isSelf: boolean
  /** Ora italiana senza fuso, come communicated_at. */
  communicatedAt: string
}

export interface MapLiveStationsOptions {
  /** Tiene solo i distributori che hanno comunicato dopo questo orario (ora italiana). */
  since: string | null
  now?: Date
}

export interface MapLiveStationsResult {
  rows: LivePriceRow[]
  /** Distributori con almeno un prezzo nuovo. */
  stations: number
}

/** Date oltre questo margine nel futuro sono errate: vincerebbero per sempre. */
const MAX_FUTURE_MINUTES = 15

/**
 * Righe prezzo da salvare, solo per i distributori che hanno comunicato dopo
 * `since`. L'API dà una data per distributore (un gestore che comunica
 * rimanda tutti i prezzi), con il fuso: diventa l'ora italiana senza fuso
 * usata dal CSV. Scarta prezzi non validi con le stesse regole del parser CSV.
 */
export function mapLiveStations(
  liveStations: LiveStation[],
  { since, now = new Date() }: MapLiveStationsOptions,
): MapLiveStationsResult {
  const latestAllowed = toItalianWallClock(new Date(now.getTime() + MAX_FUTURE_MINUTES * 60_000))
  const byKey = new Map<string, LivePriceRow>()
  const changedStations = new Set<number>()

  for (const station of liveStations) {
    const time = station.insertDate ? Date.parse(station.insertDate) : Number.NaN

    if (!Number.isInteger(station.id) || station.id <= 0 || !Number.isFinite(time)) {
      continue
    }

    const communicatedAt = toItalianWallClock(new Date(time))

    if ((since !== null && communicatedAt <= since) || communicatedAt > latestAllowed) {
      continue
    }

    for (const fuel of station.fuels ?? []) {
      const fuelType = fuel.name?.trim() ?? ''
      const price = Number(fuel.price)

      if (fuelType === '' || !Number.isFinite(price) || price <= 0) {
        continue
      }

      const isSelf = fuel.isSelf === true
      // Come nel CSV, a parità di chiave vince l'ultima riga.
      byKey.set(`${station.id}|${fuelType}|${isSelf}`, {
        mimitId: station.id,
        fuelType,
        price,
        isSelf,
        communicatedAt,
      })
      changedStations.add(station.id)
    }
  }

  return { rows: Array.from(byKey.values()), stations: changedStations.size }
}
