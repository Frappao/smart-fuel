import 'server-only'

import { normalizeCityKey } from '../cities/municipalityCatalog'
import { createSupabaseServerClient } from '../supabase/server'
import { summarizeFuelPrices, type FuelStats } from './fuelStats'
import { createOutdatedPriceCheck, type DatedFuelPrice } from './outdatedPrices'
import { createSuspiciousPriceCheck, isTaxFreeCity } from './suspiciousPrices'

export interface ProvinceFuelSummary {
  stats: FuelStats
  /** Statistiche per comune, chiave = nome MIMIT normalizzato (vedi normalizeCityKey). */
  byCity: Record<string, FuelStats>
  stationCount: number
}

interface RawRow {
  city: string | null
  fuel_prices: Array<{
    fuel_type: string
    price: number | string
    is_self: boolean
    communicated_at: string | null
  }> | null
}

const PAGE_SIZE = 1000
/** Roma, la provincia più grande, ha circa 1.500 impianti. */
const MAX_PAGES = 5

function withoutOutdated(stations: Array<{ prices: DatedFuelPrice[] }>, now: Date) {
  const isOutdated = createOutdatedPriceCheck(stations, now)
  return stations.map(({ prices }) => ({ prices: prices.filter((p) => !isOutdated(p)) }))
}

/**
 * Prezzi correnti di tutti gli impianti di una provincia, aggregati in
 * totale e per comune. In caso di errore restituisce un riepilogo vuoto:
 * la pagina provincia deve funzionare anche senza prezzi.
 */
export async function getProvinceFuelSummary(
  provinceCode: string,
  now = new Date(),
): Promise<ProvinceFuelSummary> {
  const empty: ProvinceFuelSummary = { stats: {}, byCity: {}, stationCount: 0 }

  try {
    const supabase = createSupabaseServerClient()
    const stations: Array<{ city: string; prices: DatedFuelPrice[] }> = []

    for (let page = 0; page < MAX_PAGES; page += 1) {
      const from = page * PAGE_SIZE
      const { data, error } = await supabase
        .from('stations')
        .select('city, fuel_prices!inner(fuel_type, price, is_self, communicated_at)')
        .eq('province', provinceCode)
        .order('id', { ascending: true })
        .range(from, from + PAGE_SIZE - 1)

      if (error) return empty

      const rows = (data ?? []) as RawRow[]
      for (const row of rows) {
        if (!row.city) continue
        stations.push({
          city: normalizeCityKey(row.city),
          prices: (row.fuel_prices ?? []).map((p) => ({
            fuelType: p.fuel_type,
            price: Number(p.price),
            isSelf: Boolean(p.is_self),
            communicatedAt: p.communicated_at,
          })),
        })
      }
      if (rows.length < PAGE_SIZE) break
    }

    const grouped = new Map<string, typeof stations>()
    for (const station of stations) {
      const list = grouped.get(station.city) ?? []
      list.push(station)
      grouped.set(station.city, list)
    }

    const byCity: Record<string, FuelStats> = {}
    const plausible: typeof stations = []
    for (const [city, list] of grouped) {
      const isSuspicious = createSuspiciousPriceCheck(city, list)
      const kept = list.map((s) => ({ city, prices: s.prices.filter((p) => !isSuspicious(p)) }))
      byCity[city] = summarizeFuelPrices(withoutOutdated(kept, now))
      plausible.push(...kept)
    }

    // Nei comuni con uno o due prezzi il confronto locale non è possibile: per i
    // totali lo si ripete con la mediana della provincia.
    const isSuspiciousInProvince = createSuspiciousPriceCheck(provinceCode, plausible)
    const plausibleInProvince = plausible.map(({ city, prices }) => ({
      prices: isTaxFreeCity(city) ? prices : prices.filter((p) => !isSuspiciousInProvince(p)),
    }))
    const stats = summarizeFuelPrices(withoutOutdated(plausibleInProvince, now))

    return { stats, byCity, stationCount: stations.length }
  } catch {
    return empty
  }
}
