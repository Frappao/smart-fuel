import type { MetadataRoute } from 'next'
import { ITALIAN_PROVINCES, ITALIAN_REGIONS } from '../lib/cities/italianProvinces'
import { MUNICIPALITIES } from '../lib/cities/municipalities'

// Niente lastModified: la data della build direbbe a Google che ogni deploy cambia tutte
// le pagine, e una data inaffidabile viene ignorata.
export default function sitemap(): MetadataRoute.Sitemap {
  const baseRoutes: MetadataRoute.Sitemap = [
    {
      url: 'https://rifornio.it/',
      changeFrequency: 'daily',
      priority: 1.0,
    },
    {
      url: 'https://rifornio.it/prezzi-carburanti',
      changeFrequency: 'daily',
      priority: 0.9,
    },
    {
      url: 'https://rifornio.it/come-funziona',
      changeFrequency: 'monthly',
      priority: 0.8,
    },
    {
      url: 'https://rifornio.it/il-progetto',
      changeFrequency: 'monthly',
      priority: 0.8,
    },
    {
      url: 'https://rifornio.it/guide/distributore-piu-lontano',
      changeFrequency: 'monthly',
      priority: 0.8,
    },
    {
      url: 'https://rifornio.it/guide/consumo-auto-convenienza',
      changeFrequency: 'monthly',
      priority: 0.8,
    },
    {
      url: 'https://rifornio.it/supporto',
      changeFrequency: 'monthly',
      priority: 0.5,
    },
    {
      url: 'https://rifornio.it/privacy',
      changeFrequency: 'yearly',
      priority: 0.3,
    },
    {
      url: 'https://rifornio.it/cookie',
      changeFrequency: 'yearly',
      priority: 0.3,
    },
  ]

  // Hub regione e provincia: portano Google verso le pagine dei singoli comuni,
  // elencate nella sitemap dedicata /prezzi-carburanti/sitemap.xml.
  const regionRoutes: MetadataRoute.Sitemap = ITALIAN_REGIONS.map((region) => ({
    url: `https://rifornio.it/prezzi-carburanti/regione/${region.slug}`,
    changeFrequency: 'weekly',
    priority: 0.7,
  }))

  const provincesWithStations = new Set(MUNICIPALITIES.map((m) => m.province))
  const provinceRoutes: MetadataRoute.Sitemap = ITALIAN_PROVINCES.filter((p) =>
    provincesWithStations.has(p.code),
  ).map((province) => ({
    url: `https://rifornio.it/prezzi-carburanti/provincia/${province.slug}`,
    changeFrequency: 'daily',
    priority: 0.7,
  }))

  return [...baseRoutes, ...regionRoutes, ...provinceRoutes]
}
