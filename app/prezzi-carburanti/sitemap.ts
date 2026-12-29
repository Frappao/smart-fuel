import type { MetadataRoute } from 'next'
import { isMunicipalityIndexable, MUNICIPALITIES } from '../../lib/cities/municipalities'
import { POPULAR_CITIES } from '../../lib/cities/popularCities'

// Sitemap delle pagine comune (/prezzi-carburanti/sitemap.xml), separata da
// quella generale così Search Console mostra l'indicizzazione dei comuni a parte.
// Restano fuori i comuni con un solo distributore, che hanno anche il noindex.
// Niente lastModified: la data della build direbbe a Google che ogni deploy cambia tutte
// le pagine, e una data inaffidabile viene ignorata.
export default function sitemap(): MetadataRoute.Sitemap {
  const popularSlugs = new Set(POPULAR_CITIES.map((city) => city.slug))

  return MUNICIPALITIES.filter(isMunicipalityIndexable).map((municipality) => ({
    url: `https://rifornio.it/prezzi-carburanti/${municipality.slug}`,
    changeFrequency: 'daily',
    priority: popularSlugs.has(municipality.slug) ? 0.8 : 0.6,
  }))
}
