import { describe, expect, it } from 'vitest'
import { MUNICIPALITIES } from '../../lib/cities/municipalities'
import { POPULAR_CITIES } from '../../lib/cities/popularCities'
import sitemap from './sitemap'

describe('municipality sitemap', () => {
  it('lists only municipalities with at least two stations', () => {
    const urls = new Set(sitemap().map((entry) => entry.url))
    for (const m of MUNICIPALITIES) {
      expect(urls.has(`https://rifornio.it/prezzi-carburanti/${m.slug}`), m.slug).toBe(m.stations > 1)
    }
  })

  it('does not pass the build time off as the last change of every page', () => {
    expect(sitemap().every((entry) => entry.lastModified === undefined)).toBe(true)
  })

  it('keeps every popular city', () => {
    const urls = new Set(sitemap().map((entry) => entry.url))
    for (const city of POPULAR_CITIES) {
      expect(urls.has(`https://rifornio.it/prezzi-carburanti/${city.slug}`), city.slug).toBe(true)
    }
  })
})
