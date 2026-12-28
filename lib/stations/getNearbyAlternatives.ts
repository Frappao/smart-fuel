import 'server-only'

import { createSupabaseServerClient } from '../supabase/server'
import type { CityStation } from './getCityStations'
import {
  ALTERNATIVES_RADIUS_KM,
  compareAlternatives,
  findReferenceStation,
  oldestAcceptedPrice,
  type AlternativeFuel,
  type FuelAlternatives,
} from './nearbyAlternatives'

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

const FUELS: AlternativeFuel[] = ['Benzina', 'Gasolio']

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
  const outside = ((data ?? []) as CheaperStationRow[]).filter((s) => !townIds.has(s.id))

  return compareAlternatives(
    fuelType,
    reference,
    outside.map(({ distance_meters, fuel_price, ...station }) => ({
      ...station,
      price: Number(fuel_price),
      distanceMeters: distance_meters,
    })),
  )
}

/** Per benzina e gasolio self: dove costa meno intorno al comune e se vale la strada. */
export async function getNearbyAlternatives(stations: CityStation[], now = new Date()): Promise<FuelAlternatives[]> {
  const oldestAccepted = oldestAcceptedPrice(now)
  const results = await Promise.all(FUELS.map((fuel) => loadFuel(stations, fuel, oldestAccepted)))
  return results.filter((result) => result !== null)
}
