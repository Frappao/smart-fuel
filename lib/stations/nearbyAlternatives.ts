// Distributori più economici fuori dal comune: fino a quanta strada conviene
// raggiungerli. Niente distanze stradali inventate: la linea d'aria serve solo
// a scartare con certezza, perché la strada non è mai più corta.

import { breakEvenOneWayKm } from '../calculation/breakEvenDistance'
import type { CityStation } from './getCityStations'
import { isRecentPrice } from './outdatedPrices'

export const ALTERNATIVES_RADIUS_KM = 15
/** Rifornimento e consumo dell'esempio mostrato nelle pagine comune. */
export const EXAMPLE_REFUEL_EUROS = 50
export const EXAMPLE_CONSUMPTION_L_PER_100_KM = 6.5

/**
 * Fuori dal comune, un prezzo oltre il 12% sotto quello di partenza è quasi sempre un errore di
 * digitazione del gestore (gasolio a 1,198 con la media a 2,1): non ci mandiamo nessuno.
 */
const MIN_PLAUSIBLE_PRICE_RATIO = 0.88
const MAX_LISTED_ALTERNATIVES = 3

export type AlternativeFuel = 'Benzina' | 'Gasolio'

export interface ReferenceStation {
  name: string | null
  brand: string | null
  price: number
  latitude: number
  longitude: number
}

export interface CheaperStation {
  id: number
  name: string | null
  brand: string | null
  address: string | null
  city: string | null
  province: string | null
  price: number
  distanceMeters: number
}

export interface NearbyAlternative extends CheaperStation {
  /** Linea d'aria dal distributore di partenza. */
  straightLineKm: number
  /** Strada massima, solo andata, entro cui conviene. */
  maxRoadKm: number
  /** Falso quando già la linea d'aria supera la strada massima. */
  canBeWorthIt: boolean
}

export interface FuelAlternatives {
  fuelType: AlternativeFuel
  reference: ReferenceStation
  cheaperCount: number
  worthItCount: number
  /** Le migliori, da quella con più margine di strada. */
  alternatives: NearbyAlternative[]
}

/**
 * Il self più economico del comune con prezzo recente, lo stesso del prezzo minimo
 * in testa alla pagina. I prezzi sospetti li segna già getCityStations. Se il più
 * economico non ha una posizione non si parte da un altro: la pagina si contraddirebbe.
 */
export function findReferenceStation(
  stations: CityStation[],
  fuelType: AlternativeFuel,
  oldestAccepted: string,
): ReferenceStation | undefined {
  let best: (Pick<CityStation, 'name' | 'brand' | 'latitude' | 'longitude'> & { price: number }) | undefined
  for (const { name, brand, latitude, longitude, prices } of stations) {
    for (const p of prices) {
      if (p.fuelType !== fuelType || !p.isSelf || p.suspicious || !(p.price > 0)) continue
      if (!isRecentPrice(p.communicatedAt, oldestAccepted)) continue
      // A parità di prezzo va bene quello di cui si conosce la posizione.
      const samePriceButLocated = p.price === best?.price && best.latitude == null && latitude != null
      if (!best || p.price < best.price || samePriceButLocated) best = { name, brand, price: p.price, latitude, longitude }
    }
  }
  if (best?.latitude == null || best.longitude == null) return undefined
  return { ...best, latitude: best.latitude, longitude: best.longitude }
}

export function compareAlternatives(
  fuelType: AlternativeFuel,
  reference: ReferenceStation,
  stations: CheaperStation[],
): FuelAlternatives {
  // Nei dati MIMIT lo stesso impianto può comparire due volte con codici diversi.
  const seen = new Set<string>()
  const evaluated = stations
    .filter((s) => s.price < reference.price && s.price >= reference.price * MIN_PLAUSIBLE_PRICE_RATIO)
    .filter((s) => {
      const key = `${s.address}|${s.price}|${Math.round(s.distanceMeters)}`
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    .map((station): NearbyAlternative => {
      const maxRoadKm = breakEvenOneWayKm({
        referencePricePerLiter: reference.price,
        pricePerLiter: station.price,
        refuelAmount: EXAMPLE_REFUEL_EUROS,
        consumptionLitersPer100Km: EXAMPLE_CONSUMPTION_L_PER_100_KM,
      })
      const straightLineKm = station.distanceMeters / 1000
      return { ...station, straightLineKm, maxRoadKm, canBeWorthIt: straightLineKm < maxRoadKm }
    })
    .sort((a, b) => b.maxRoadKm - b.straightLineKm - (a.maxRoadKm - a.straightLineKm))

  return {
    fuelType,
    reference,
    cheaperCount: evaluated.length,
    worthItCount: evaluated.filter((s) => s.canBeWorthIt).length,
    alternatives: evaluated.slice(0, MAX_LISTED_ALTERNATIVES),
  }
}
