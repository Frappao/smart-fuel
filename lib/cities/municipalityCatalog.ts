// Costruzione dell'elenco dei comuni con distributori (pagine /prezzi-carburanti/[citta]).
// Logica pura, usata dallo script `npm run cities:generate` che legge l'anagrafica
// impianti da Supabase e scrive lib/cities/municipalities.generated.json.

import { getProvinceByCode, slugifyPlace } from './italianProvinces'

export interface MunicipalityRecord {
  /** Slug URL canonico, es. "lucca" o "reggio-emilia". */
  slug: string
  /** Nome mostrato in pagina, es. "Sant'Agata de' Goti". */
  name: string
  /** Nome comune come nei dati MIMIT (maiuscolo, spazi normalizzati): chiave per le query. */
  city: string
  /** Sigla provincia MIMIT, es. "LU". */
  province: string
  latitude: number | null
  longitude: number | null
  /** Impianti con almeno un prezzo al momento della generazione. */
  stations: number
}

export interface MunicipalityCatalog {
  municipalities: MunicipalityRecord[]
  /** Slug alternativi → slug canonico (redirect permanente). */
  aliases: Record<string, string>
}

export interface CatalogStationRow {
  city: string | null
  province: string | null
  latitude: number | null
  longitude: number | null
}

export interface CatalogPopularCity {
  slug: string
  name: string
  province: string
}

/**
 * Nomi MIMIT che non coincidono con il nome comune usato nelle pagine città
 * esistenti (slug già pubblicati, da non cambiare).
 */
const POPULAR_DB_NAMES: Record<string, string> = {
  'reggio-emilia': "REGGIO NELL'EMILIA",
  'reggio-calabria': 'REGGIO DI CALABRIA',
}

const LOWERCASE_WORDS = new Set([
  'a', 'ad', 'al', 'allo', 'alla', 'ai', 'agli', 'alle',
  'con', 'da', 'dal', 'dallo', 'dalla', 'dai', 'dagli', 'dalle',
  'de', 'di', 'del', 'dello', 'della', 'dei', 'degli', 'delle',
  'e', 'ed', 'in', 'nel', 'nello', 'nella', 'nei', 'negli', 'nelle',
  'sul', 'sullo', 'sulla', 'sui', 'sugli', 'sulle', 'sotto', 'sopra',
])

/** Particelle prima dell'apostrofo da tenere minuscole (d'Asti, nell'Emilia, de' Goti). */
const LOWERCASE_ELISIONS = new Set(['d', 'de', 'dell', 'dall', 'nell', 'sull', 'all', 'l', 'ne', 'coll'])

export function normalizeCityKey(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toUpperCase()
}

function capitalize(word: string): string {
  return word.charAt(0).toLocaleUpperCase('it') + word.slice(1)
}

function formatWord(word: string, isFirst: boolean): string {
  // Parole composte con trattino o barra (Duino-Aurisina, Antey-Saint-André).
  if (/[-/]/.test(word)) {
    return word
      .split(/([-/])/)
      .map((part, index) => (part === '-' || part === '/' ? part : formatWord(part, isFirst && index === 0)))
      .join('')
  }

  const apostrophe = word.search(/['’]/)
  if (apostrophe !== -1) {
    const prefix = word.slice(0, apostrophe)
    const rest = word.slice(apostrophe + 1)
    const formattedPrefix =
      !isFirst && LOWERCASE_ELISIONS.has(prefix) ? prefix : capitalize(prefix)
    return `${formattedPrefix}'${rest ? capitalize(rest) : ''}`
  }

  if (!isFirst && LOWERCASE_WORDS.has(word)) return word
  return capitalize(word)
}

/** "SANT'AGATA DE' GOTI" → "Sant'Agata de' Goti", "REGGIO NELL'EMILIA" → "Reggio nell'Emilia". */
export function formatMunicipalityName(raw: string): string {
  return normalizeCityKey(raw)
    .toLocaleLowerCase('it')
    .split(' ')
    .map((word, index) => formatWord(word, index === 0))
    .join(' ')
}

function isInItaly(latitude: number | null, longitude: number | null): boolean {
  return (
    typeof latitude === 'number' &&
    typeof longitude === 'number' &&
    latitude > 35 &&
    latitude < 48 &&
    longitude > 6 &&
    longitude < 19
  )
}

function round(value: number, digits: number): number {
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}

export function buildMunicipalityCatalog(
  rows: CatalogStationRow[],
  popularCities: CatalogPopularCity[],
): MunicipalityCatalog & { unmatchedPopular: string[] } {
  interface Group {
    city: string
    province: string
    stations: number
    latSum: number
    lngSum: number
    coordCount: number
  }

  const groups = new Map<string, Group>()

  for (const row of rows) {
    if (!row.city || !row.province) continue
    const province = getProvinceByCode(row.province)?.code
    if (!province) continue // righe MIMIT malformate (comune nella colonna provincia)
    const city = normalizeCityKey(row.city)
    if (!city) continue

    const key = `${city}|${province}`
    const group = groups.get(key) ?? { city, province, stations: 0, latSum: 0, lngSum: 0, coordCount: 0 }
    group.stations += 1
    if (isInItaly(row.latitude, row.longitude)) {
      group.latSum += row.latitude as number
      group.lngSum += row.longitude as number
      group.coordCount += 1
    }
    groups.set(key, group)
  }

  // Le città con pagina già pubblicata tengono il loro slug e nome.
  const popularByKey = new Map<string, CatalogPopularCity>()
  const unmatchedPopular: string[] = []
  for (const popular of popularCities) {
    const dbName = POPULAR_DB_NAMES[popular.slug] ?? normalizeCityKey(popular.name)
    const exact = `${normalizeCityKey(dbName)}|${popular.province}`
    let key = groups.has(exact) ? exact : undefined
    if (!key) {
      const wanted = slugifyPlace(dbName)
      key = Array.from(groups.keys()).find((k) => {
        const group = groups.get(k)!
        return group.province === popular.province && slugifyPlace(group.city) === wanted
      })
    }
    if (key) popularByKey.set(key, popular)
    else unmatchedPopular.push(popular.slug)
  }

  const draft = Array.from(groups.entries()).map(([key, group]) => {
    const popular = popularByKey.get(key)
    const naturalSlug = slugifyPlace(group.city)
    return {
      naturalSlug,
      record: {
        slug: popular?.slug ?? naturalSlug,
        name: popular?.name ?? formatMunicipalityName(group.city),
        city: group.city,
        province: group.province,
        latitude: group.coordCount ? round(group.latSum / group.coordCount, 4) : null,
        longitude: group.coordCount ? round(group.lngSum / group.coordCount, 4) : null,
        stations: group.stations,
      } satisfies MunicipalityRecord,
      isPopular: Boolean(popular),
    }
  })

  // Omonimi in province diverse: slug con la sigla provincia (es. "samone-tn").
  const slugCounts = new Map<string, number>()
  for (const item of draft) slugCounts.set(item.record.slug, (slugCounts.get(item.record.slug) ?? 0) + 1)
  for (const item of draft) {
    if (!item.isPopular && (slugCounts.get(item.record.slug) ?? 0) > 1) {
      item.record.slug = `${item.record.slug}-${item.record.province.toLowerCase()}`
    }
  }

  const municipalities = draft
    .map((item) => item.record)
    .sort((a, b) => a.slug.localeCompare(b.slug))

  const canonicalSlugs = new Set(municipalities.map((m) => m.slug))
  const naturalCounts = new Map<string, number>()
  for (const item of draft) naturalCounts.set(item.naturalSlug, (naturalCounts.get(item.naturalSlug) ?? 0) + 1)
  const aliases: Record<string, string> = {}
  for (const item of draft) {
    if (
      item.naturalSlug &&
      item.naturalSlug !== item.record.slug &&
      naturalCounts.get(item.naturalSlug) === 1 &&
      !canonicalSlugs.has(item.naturalSlug)
    ) {
      aliases[item.naturalSlug] = item.record.slug
    }
  }

  return { municipalities, aliases, unmatchedPopular }
}
