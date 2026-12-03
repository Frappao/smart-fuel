import { describe, expect, it } from 'vitest'
import { buildMunicipalityCatalog, formatMunicipalityName, normalizeCityKey } from './municipalityCatalog'

describe('formatMunicipalityName', () => {
  it('formats MIMIT upper-case names with Italian particles', () => {
    expect(formatMunicipalityName("SANT'AGATA DE' GOTI")).toBe("Sant'Agata de' Goti")
    expect(formatMunicipalityName("REGGIO NELL'EMILIA")).toBe("Reggio nell'Emilia")
    expect(formatMunicipalityName("L'AQUILA")).toBe("L'Aquila")
    expect(formatMunicipalityName("CANNETO SULL'OGLIO")).toBe("Canneto sull'Oglio")
    expect(formatMunicipalityName('SAN BENEDETTO PO')).toBe('San Benedetto Po')
    expect(formatMunicipalityName('MONTEU DA PO')).toBe('Monteu da Po')
    expect(formatMunicipalityName('ANTEY-SAINT-ANDRÉ')).toBe('Antey-Saint-André')
    expect(formatMunicipalityName('FORLÌ')).toBe('Forlì')
  })

  it('normalizes case and spacing first', () => {
    expect(formatMunicipalityName('San Lazzaro  Di Savena ')).toBe('San Lazzaro di Savena')
    expect(normalizeCityKey(' Morgex ')).toBe('MORGEX')
  })
})

describe('buildMunicipalityCatalog', () => {
  const row = (city: string | null, province: string | null, latitude = 44, longitude = 10) => ({
    city,
    province,
    latitude,
    longitude,
  })

  it('groups stations by municipality and province, skipping malformed rows', () => {
    const { municipalities } = buildMunicipalityCatalog(
      [
        row('LUCCA', 'LU', 43.84, 10.5),
        row('Lucca', 'LU', 43.86, 10.52),
        row('CAPANNORI', 'LU'),
        row('Via Roma 1  00100', 'ROMA'),
        row(null, 'LU'),
      ],
      [],
    )

    expect(municipalities).toEqual([
      expect.objectContaining({ slug: 'capannori', name: 'Capannori', stations: 1 }),
      expect.objectContaining({
        slug: 'lucca',
        city: 'LUCCA',
        province: 'LU',
        stations: 2,
        latitude: 43.85,
        longitude: 10.51,
      }),
    ])
  })

  it('keeps published slugs and names of popular cities and adds aliases', () => {
    const { municipalities, aliases, unmatchedPopular } = buildMunicipalityCatalog(
      [row("REGGIO NELL'EMILIA", 'RE'), row("L'AQUILA", 'AQ')],
      [
        { slug: 'reggio-emilia', name: 'Reggio Emilia', province: 'RE' },
        { slug: 'laquila', name: "L'Aquila", province: 'AQ' },
        { slug: 'atlantide', name: 'Atlantide', province: 'RM' },
      ],
    )

    expect(municipalities.map((m) => [m.slug, m.name, m.city])).toEqual([
      ['laquila', "L'Aquila", "L'AQUILA"],
      ['reggio-emilia', 'Reggio Emilia', "REGGIO NELL'EMILIA"],
    ])
    expect(aliases).toEqual({ 'l-aquila': 'laquila', 'reggio-nell-emilia': 'reggio-emilia' })
    expect(unmatchedPopular).toEqual(['atlantide'])
  })

  it('adds the province code to homonymous slugs without aliasing them', () => {
    const { municipalities, aliases } = buildMunicipalityCatalog(
      [row('PATERNÒ', 'CT'), row('PATERNO', 'PZ')],
      [],
    )

    expect(municipalities.map((m) => m.slug)).toEqual(['paterno-ct', 'paterno-pz'])
    expect(aliases).toEqual({})
  })

  it('ignores coordinates outside Italy', () => {
    const { municipalities } = buildMunicipalityCatalog([row('ROMA', 'RM', 0, 0)], [])
    expect(municipalities[0]).toMatchObject({ latitude: null, longitude: null, stations: 1 })
  })
})
