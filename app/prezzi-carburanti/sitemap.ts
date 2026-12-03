import type { MetadataRoute } from 'next'
import { MUNICIPALITIES } from '../../lib/cities/municipalities'
import { POPULAR_CITIES } from '../../lib/cities/popularCities'

// Sitemap delle pagine comune (/prezzi-carburanti/sitemap.xml), separata da
// quella generale così Search Console mostra l'indicizzazione dei comuni a parte.
export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date()
  const popularSlugs = new Set(POPULAR_CITIES.map((city) => city.slug))

  return MUNICIPALITIES.map((municipality) => ({
    url: `https://rifornio.it/prezzi-carburanti/${municipality.slug}`,
    lastModified,
    changeFrequency: 'daily',
    priority: popularSlugs.has(municipality.slug) ? 0.8 : 0.6,
  }))
}
