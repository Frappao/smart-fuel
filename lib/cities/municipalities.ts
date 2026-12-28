// Elenco dei comuni con distributori, generato da `npm run cities:generate`
// (vedi lib/cities/municipalityCatalog.ts). Fonte delle pagine comune,
// provincia e regione e della sitemap.

import catalog from './municipalities.generated.json'
import { getProvinceByCode, type ItalianProvince } from './italianProvinces'
import type { MunicipalityRecord } from './municipalityCatalog'

export type Municipality = MunicipalityRecord

export const MUNICIPALITIES: Municipality[] = catalog.municipalities as Municipality[]
const ALIASES: Record<string, string> = catalog.aliases as Record<string, string>

const bySlug = new Map(MUNICIPALITIES.map((m) => [m.slug, m]))

export function getMunicipalityBySlug(slug: string): Municipality | undefined {
  return bySlug.get(slug)
}

/** Sotto questa soglia non c'è nulla da confrontare: la pagina resta sul sito ma fuori da Google. */
const MIN_STATIONS_TO_INDEX = 2

/** Vero se la pagina del comune va proposta ai motori di ricerca (sitemap e meta robots). */
export function isMunicipalityIndexable(municipality: Municipality): boolean {
  return municipality.stations >= MIN_STATIONS_TO_INDEX
}

/** Slug canonico per uno slug alternativo (es. "reggio-nell-emilia" → "reggio-emilia"). */
export function resolveMunicipalityAlias(slug: string): string | undefined {
  return ALIASES[slug]
}

export function getMunicipalityProvince(municipality: Municipality): ItalianProvince {
  const province = getProvinceByCode(municipality.province)
  if (!province) throw new Error(`Provincia sconosciuta: ${municipality.province}`)
  return province
}

export function getMunicipalitiesByProvince(code: string): Municipality[] {
  return MUNICIPALITIES.filter((m) => m.province === code).sort((a, b) => a.name.localeCompare(b.name, 'it'))
}

export function getMunicipalitiesByRegion(regionSlug: string): Municipality[] {
  return MUNICIPALITIES.filter((m) => getProvinceByCode(m.province)?.regionSlug === regionSlug)
}

function distanceKm(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const dLat = toRad(bLat - aLat)
  const dLng = toRad(bLng - aLng)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) ** 2
  return 2 * 6371 * Math.asin(Math.sqrt(h))
}

export interface NearbyMunicipality {
  municipality: Municipality
  /** Distanza in linea d'aria tra i centri degli impianti, solo indicativa. */
  distanceKm: number
}

export function getNearbyMunicipalities(municipality: Municipality, limit = 8): NearbyMunicipality[] {
  const { latitude, longitude } = municipality
  if (latitude == null || longitude == null) return []

  return MUNICIPALITIES.filter((m) => m.slug !== municipality.slug && m.latitude != null && m.longitude != null)
    .map((m) => ({
      municipality: m,
      distanceKm: distanceKm(latitude, longitude, m.latitude as number, m.longitude as number),
    }))
    .sort((a, b) => a.distanceKm - b.distanceKm)
    .slice(0, limit)
}
