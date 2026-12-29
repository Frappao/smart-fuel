import 'server-only'

import type { SupportedFuelType } from '../fuels/supportedFuelTypes'
import { createSupabaseServerClient } from '../supabase/server'
import { summarizeFuelPrices, type FuelStats } from './fuelStats'
import { createOutdatedPriceCheck } from './outdatedPrices'
import { createSuspiciousPriceCheck } from './suspiciousPrices'

export type { FuelStatSummary } from './fuelStats'

export interface CityStationPrice {
  fuelType: SupportedFuelType | string
  price: number
  isSelf: boolean
  communicatedAt: string | null
  /** Troppo basso rispetto al comune: si mostra con una nota ed è escluso da `stats`. */
  suspicious?: true
  /** Fermo da oltre 8 giorni mentre altri nel comune sono recenti: come sopra. */
  outdated?: true
}

export interface CityStation {
  id: number
  mimitId: number
  name: string | null
  brand: string | null
  address: string | null
  city: string | null
  province: string | null
  latitude: number | null
  longitude: number | null
  prices: CityStationPrice[]
}

export interface CityFuelData {
  cityName: string
  province: string | null
  stations: CityStation[]
  stats: FuelStats
}

interface RawFuelPriceRow {
  fuel_type: string
  price: number | string
  is_self: boolean
  communicated_at: string | null
}

interface RawStationRow {
  id: number
  mimit_id: number
  name: string | null
  brand: string | null
  address: string | null
  city: string | null
  province: string | null
  latitude: number | null
  longitude: number | null
  fuel_prices: RawFuelPriceRow[] | null
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

/** `ilike` senza caratteri jolly: confronto esatto a meno delle maiuscole. */
function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`)
}

/** Impianti letti per comune: Roma, il comune più grande, ne ha circa 950. */
const MAX_CITY_STATIONS = 1000

/**
 * Impianti e statistiche di prezzo di un comune.
 * `cityName` è il nome come nei dati MIMIT (confronto senza maiuscole/minuscole),
 * `province` la sigla: con la provincia la query non mescola comuni omonimi.
 */
export async function getCityStations(
  cityName: string,
  province?: string,
  now = new Date(),
): Promise<CityFuelData> {
  const normalizedCity = safeDecode(cityName).replace(/[\[\]]/g, '').trim()

  try {
    const supabase = createSupabaseServerClient()
    let query = supabase
      .from('stations')
      .select(`
        id,
        mimit_id,
        name,
        brand,
        address,
        city,
        province,
        latitude,
        longitude,
        fuel_prices (
          fuel_type,
          price,
          is_self,
          communicated_at
        )
      `)
      .ilike('city', escapeLikePattern(normalizedCity))

    if (province) query = query.eq('province', province)

    const { data, error } = await query.order('id', { ascending: true }).limit(MAX_CITY_STATIONS)

    if (error) {
      throw new Error(`Failed to load stations for ${normalizedCity}: ${error.message}`)
    }

    const rawStations = (data ?? []) as RawStationRow[]

    const stations: CityStation[] = rawStations.map((s) => {
      const prices: CityStationPrice[] = (s.fuel_prices ?? []).map((p) => ({
        fuelType: p.fuel_type,
        price: Number(p.price),
        isSelf: Boolean(p.is_self),
        communicatedAt: p.communicated_at,
      }))

      return {
        id: s.id,
        mimitId: s.mimit_id,
        name: s.name,
        brand: s.brand,
        address: s.address,
        city: s.city,
        province: s.province,
        latitude: s.latitude,
        longitude: s.longitude,
        prices,
      }
    })

    const isSuspicious = createSuspiciousPriceCheck(normalizedCity, stations)
    for (const station of stations) {
      for (const price of station.prices) {
        if (isSuspicious(price)) price.suspicious = true
      }
    }

    const plausible = stations.map((s) => ({ prices: s.prices.filter((p) => !p.suspicious) }))
    const isOutdated = createOutdatedPriceCheck(plausible, now)
    for (const { prices } of plausible) {
      for (const price of prices) {
        if (isOutdated(price)) price.outdated = true
      }
    }

    const detectedProvince = stations.find((s) => s.province)?.province ?? null

    return {
      cityName: normalizedCity,
      province: detectedProvince,
      stations,
      stats: summarizeFuelPrices(
        plausible.map(({ prices }) => ({ prices: prices.filter((p) => !p.outdated) })),
      ),
    }
  } catch {
    return {
      cityName: normalizedCity,
      province: null,
      stations: [],
      stats: {},
    }
  }
}
