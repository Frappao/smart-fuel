import type { MetadataRoute } from 'next'
import { ITALIAN_PROVINCES, ITALIAN_REGIONS } from '../lib/cities/italianProvinces'
import { MUNICIPALITIES } from '../lib/cities/municipalities'

export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date()

  const baseRoutes: MetadataRoute.Sitemap = [
    {
      url: 'https://rifornio.it/',
      lastModified,
      changeFrequency: 'daily',
      priority: 1.0,
    },
    {
      url: 'https://rifornio.it/prezzi-carburanti',
      lastModified,
      changeFrequency: 'daily',
      priority: 0.9,
    },
    {
      url: 'https://rifornio.it/come-funziona',
      lastModified,
      changeFrequency: 'monthly',
      priority: 0.8,
    },
    {
      url: 'https://rifornio.it/il-progetto',
      lastModified,
      changeFrequency: 'monthly',
      priority: 0.8,
    },
    {
      url: 'https://rifornio.it/guide/distributore-piu-lontano',
      lastModified,
      changeFrequency: 'monthly',
      priority: 0.8,
    },
    {
      url: 'https://rifornio.it/guide/consumo-auto-convenienza',
      lastModified,
      changeFrequency: 'monthly',
      priority: 0.8,
    },
    {
      url: 'https://rifornio.it/supporto',
      lastModified,
      changeFrequency: 'monthly',
      priority: 0.5,
    },
    {
      url: 'https://rifornio.it/privacy',
      lastModified,
      changeFrequency: 'yearly',
      priority: 0.3,
    },
    {
      url: 'https://rifornio.it/cookie',
      lastModified,
      changeFrequency: 'yearly',
      priority: 0.3,
    },
  ]

  // Hub regione e provincia: portano Google verso le pagine dei singoli comuni,
  // elencate nella sitemap dedicata /prezzi-carburanti/sitemap.xml.
  const regionRoutes: MetadataRoute.Sitemap = ITALIAN_REGIONS.map((region) => ({
    url: `https://rifornio.it/prezzi-carburanti/regione/${region.slug}`,
    lastModified,
    changeFrequency: 'weekly',
    priority: 0.7,
  }))

  const provincesWithStations = new Set(MUNICIPALITIES.map((m) => m.province))
  const provinceRoutes: MetadataRoute.Sitemap = ITALIAN_PROVINCES.filter((p) =>
    provincesWithStations.has(p.code),
  ).map((province) => ({
    url: `https://rifornio.it/prezzi-carburanti/provincia/${province.slug}`,
    lastModified,
    changeFrequency: 'daily',
    priority: 0.7,
  }))

  return [...baseRoutes, ...regionRoutes, ...provinceRoutes]
}
