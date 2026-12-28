import { describe, expect, it } from 'vitest'
import { getProvinceByCode } from './italianProvinces'
import {
  getMunicipalitiesByProvince,
  getMunicipalityBySlug,
  getNearbyMunicipalities,
  isMunicipalityIndexable,
  MUNICIPALITIES,
  resolveMunicipalityAlias,
} from './municipalities'
import { POPULAR_CITIES } from './popularCities'

describe('municipalities catalog (generated)', () => {
  it('has thousands of municipalities with unique URL-safe slugs and known provinces', () => {
    expect(MUNICIPALITIES.length).toBeGreaterThan(4000)
    const slugs = new Set<string>()
    for (const m of MUNICIPALITIES) {
      expect(m.slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/)
      expect(slugs.has(m.slug)).toBe(false)
      slugs.add(m.slug)
      expect(getProvinceByCode(m.province)).toBeDefined()
      expect(m.stations).toBeGreaterThan(0)
    }
  })

  it('keeps every published city page', () => {
    for (const city of POPULAR_CITIES) {
      expect(getMunicipalityBySlug(city.slug), city.slug).toMatchObject({ name: city.name, province: city.province })
    }
  })

  it('keeps municipalities with a single station out of search engines, never a popular city', () => {
    for (const m of MUNICIPALITIES) expect(isMunicipalityIndexable(m), m.slug).toBe(m.stations > 1)
    for (const city of POPULAR_CITIES) {
      expect(isMunicipalityIndexable(getMunicipalityBySlug(city.slug)!), city.slug).toBe(true)
    }
  })

  it('redirects natural slugs of renamed pages', () => {
    expect(resolveMunicipalityAlias('reggio-nell-emilia')).toBe('reggio-emilia')
    expect(resolveMunicipalityAlias('lucca')).toBeUndefined()
  })

  it('finds nearby municipalities ordered by distance', () => {
    const lucca = getMunicipalityBySlug('lucca')!
    const nearby = getNearbyMunicipalities(lucca, 5)
    expect(nearby).toHaveLength(5)
    expect(nearby.map((n) => n.municipality.slug)).not.toContain('lucca')
    for (let i = 1; i < nearby.length; i += 1) {
      expect(nearby[i].distanceKm).toBeGreaterThanOrEqual(nearby[i - 1].distanceKm)
    }
    expect(nearby[0].distanceKm).toBeLessThan(20)
  })

  it('lists the municipalities of a province alphabetically', () => {
    const names = getMunicipalitiesByProvince('LU').map((m) => m.name)
    expect(names).toContain('Lucca')
    expect([...names].sort((a, b) => a.localeCompare(b, 'it'))).toEqual(names)
  })
})
