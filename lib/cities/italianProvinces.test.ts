import { describe, expect, it } from 'vitest'
import {
  getProvinceByCode,
  getProvinceBySlug,
  getProvincesByRegion,
  ITALIAN_PROVINCES,
  ITALIAN_REGIONS,
  slugifyPlace,
} from './italianProvinces'

describe('italianProvinces', () => {
  it('lists 107 provinces in 20 regions with unique codes and slugs', () => {
    expect(ITALIAN_PROVINCES).toHaveLength(107)
    expect(ITALIAN_REGIONS).toHaveLength(20)
    expect(new Set(ITALIAN_PROVINCES.map((p) => p.code)).size).toBe(107)
    expect(new Set(ITALIAN_PROVINCES.map((p) => p.slug)).size).toBe(107)
    for (const province of ITALIAN_PROVINCES) expect(province.code).toMatch(/^[A-Z]{2}$/)
  })

  it('slugifies place names for URLs', () => {
    expect(slugifyPlace("Valle d'Aosta")).toBe('valle-d-aosta')
    expect(slugifyPlace('Forlì-Cesena')).toBe('forli-cesena')
    expect(slugifyPlace('Monza e della Brianza')).toBe('monza-e-della-brianza')
  })

  it('looks provinces up by code and slug', () => {
    expect(getProvinceByCode(' lu ')).toMatchObject({ name: 'Lucca', region: 'Toscana', regionSlug: 'toscana' })
    expect(getProvinceBySlug('sud-sardegna')?.code).toBe('SU')
    expect(getProvinceByCode('ROMA')).toBeUndefined()
    expect(getProvincesByRegion('valle-d-aosta').map((p) => p.code)).toEqual(['AO'])
  })
})
