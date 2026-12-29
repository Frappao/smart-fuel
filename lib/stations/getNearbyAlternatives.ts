import 'server-only'

import { createSupabaseServerClient } from '../supabase/server'
import type { CityStation } from './getCityStations'
import {
  ALTERNATIVES_RADIUS_KM,
  compareAlternatives,
  findReferenceStation,
  type AlternativeFuel,
  type FuelAlternatives,
} from './nearbyAlternatives'
import { oldestAcceptedPrice } from './outdatedPrices'
import { createSuspiciousPriceCheck } from './suspiciousPrices'

interface CheaperStationRow {
  id: number
  name: string | null
  brand: string | null
  address: string | null
  city: string | null
  province: string | null
  distance_meters: number
  fuel_price: number | string
}

interface TownPriceRow {
  city: string
  province: string | null
  fuel_prices: Array<{ price: number | string }>
}

const FUELS: AlternativeFuel[] = ['Benzina', 'Gasolio']

/**
 * Un prezzo sospetto sta oltre il 12% sotto la mediana del suo comune: rispetto al
 * più economico di un comune vicino il distacco è minore, ma di norma supera il 4%.
 * Solo sotto questa soglia si leggono anche gli altri prezzi del comune.
 */
const DOUBTFUL_PRICE_RATIO = 0.96

const townKey = (s: { city: string | null; province: string | null }) => `${s.city}|${s.province}`

/**
 * Id dei distributori che nella pagina del loro comune sono "da verificare".
 * Null se la lettura fallisce.
 */
async function findSuspiciousIds(
  candidates: Array<{ id: number; city: string | null; province: string | null; price: number }>,
  fuelType: AlternativeFuel,
): Promise<Set<number> | null> {
  const cities = [...new Set(candidates.flatMap((s) => (s.city ? [s.city] : [])))]
  if (cities.length === 0) return new Set()

  const { data, error } = await createSupabaseServerClient()
    .from('stations')
    .select('city, province, fuel_prices!inner(price)')
    .in('city', cities)
    .eq('fuel_prices.fuel_type', fuelType)
    .eq('fuel_prices.is_self', true)

  if (error) {
    console.error(`Nearby alternatives price check failed: ${error.message}`)
    return null
  }

  const towns = new Map<string, Array<{ prices: Array<{ fuelType: string; price: number; isSelf: boolean }> }>>()
  for (const row of (data ?? []) as TownPriceRow[]) {
    const town = towns.get(townKey(row)) ?? []
    town.push({ prices: row.fuel_prices.map((p) => ({ fuelType, price: Number(p.price), isSelf: true })) })
    towns.set(townKey(row), town)
  }

  return new Set(
    candidates
      .filter((s) => createSuspiciousPriceCheck(s.city ?? '', towns.get(townKey(s)) ?? [])({ fuelType, price: s.price, isSelf: true }))
      .map((s) => s.id),
  )
}

async function loadFuel(
  stations: CityStation[],
  fuelType: AlternativeFuel,
  oldestAccepted: string,
): Promise<FuelAlternatives | null> {
  const reference = findReferenceStation(stations, fuelType, oldestAccepted)
  if (!reference) return null

  // I filtri girano nel database: arrivano solo i distributori più economici,
  // pochi e con poche colonne, perché i crawler aprono migliaia di pagine.
  const { data, error } = await createSupabaseServerClient()
    .rpc('nearby_stations', {
      user_lat: reference.latitude,
      user_lng: reference.longitude,
      radius_meters: ALTERNATIVES_RADIUS_KM * 1000,
      result_limit: 1000,
      requested_fuel_type: fuelType,
      requested_is_self: true,
    })
    .select('id,name,brand,address,city,province,distance_meters,fuel_price')
    .lt('fuel_price', reference.price)
    .gte('communicated_at', oldestAccepted)

  // Senza dati la sezione non compare: mai scrivere "nessuno costa meno" per un errore.
  if (error) {
    console.error(`Nearby alternatives lookup failed: ${error.message}`)
    return null
  }

  // Quelli del comune restano fuori: più economici del riferimento possono
  // essere solo i prezzi che findReferenceStation ha già scartato.
  const townIds = new Set(stations.map((s) => s.id))
  const outside = ((data ?? []) as CheaperStationRow[])
    .filter((s) => !townIds.has(s.id))
    .map(({ distance_meters, fuel_price, ...station }) => ({
      ...station,
      price: Number(fuel_price),
      distanceMeters: distance_meters,
    }))

  // Non si consiglia un distributore che la pagina del suo comune segna "da verificare".
  const suspiciousIds = await findSuspiciousIds(
    outside.filter((s) => s.price < reference.price * DOUBTFUL_PRICE_RATIO),
    fuelType,
  )
  if (!suspiciousIds) return null

  return compareAlternatives(fuelType, reference, outside.filter((s) => !suspiciousIds.has(s.id)))
}

/** Per benzina e gasolio self: dove costa meno intorno al comune e se vale la strada. */
export async function getNearbyAlternatives(stations: CityStation[], now = new Date()): Promise<FuelAlternatives[]> {
  const oldestAccepted = oldestAcceptedPrice(now)
  const results = await Promise.all(FUELS.map((fuel) => loadFuel(stations, fuel, oldestAccepted)))
  return results.filter((result) => result !== null)
}
