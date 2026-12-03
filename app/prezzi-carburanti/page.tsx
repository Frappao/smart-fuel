import type { Metadata } from 'next'
import Link from 'next/link'
import { PriceDirectoryShell } from '../../components/cities/PriceDirectoryShell'
import { ITALIAN_REGIONS } from '../../lib/cities/italianProvinces'
import { getMunicipalitiesByRegion, MUNICIPALITIES } from '../../lib/cities/municipalities'
import { POPULAR_CITIES } from '../../lib/cities/popularCities'

export const metadata: Metadata = {
  title: 'Prezzi Benzina, Diesel e GPL in Italia',
  description:
    'Prezzi aggiornati di benzina, diesel e GPL in tutti i comuni italiani con distributori, per regione e provincia. Confronta le medie locali e scopri il distributore più conveniente con Rifornio.',
  alternates: {
    canonical: '/prezzi-carburanti',
  },
  openGraph: {
    title: 'Prezzi Carburanti nelle Città Italiane — Rifornio',
    description:
      'Trova i distributori più economici e calcola il risparmio reale per la tua auto in ogni comune italiano.',
    url: 'https://rifornio.it/prezzi-carburanti',
  },
}

export default function PrezziCarburantiIndexPage() {
  // Group cities by region and sort alphabetically
  const citiesByRegion = POPULAR_CITIES.reduce<Record<string, typeof POPULAR_CITIES>>((acc, city) => {
    const region = city.region || 'Altre'
    if (!acc[region]) acc[region] = []
    acc[region].push(city)
    return acc
  }, {})

  const regions = Object.keys(citiesByRegion).sort((a, b) => a.localeCompare(b))
  for (const region of regions) {
    citiesByRegion[region].sort((a, b) => a.name.localeCompare(b.name))
  }

  const regionsSummary = ITALIAN_REGIONS.map((region) => {
    const municipalities = getMunicipalitiesByRegion(region.slug)
    return { region, municipalityCount: municipalities.length }
  })

  return (
    <PriceDirectoryShell
      currentPath="/prezzi-carburanti"
      breadcrumbs={[
        { name: 'Home', href: '/' },
        { name: 'Prezzi Carburanti' },
      ]}
    >
        <header className="mb-10 space-y-3">
          <h1 className="text-3xl font-bold tracking-tight text-zinc-900 sm:text-4xl lg:text-5xl dark:text-zinc-100">
            Prezzi Carburanti in Italia
          </h1>
          <p className="max-w-3xl text-base leading-7 text-zinc-600 sm:text-lg dark:text-zinc-300">
            Prezzi aggiornati di benzina, gasolio e GPL in {MUNICIPALITIES.length.toLocaleString('it-IT')} comuni italiani. Scegli la regione o la tua città per scoprire quale distributore conviene davvero raggiungere.
          </p>
        </header>

        <section aria-labelledby="regions-title" className="mb-12">
          <h2 id="regions-title" className="mb-4 text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
            Prezzi per regione
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
            {regionsSummary.map(({ region, municipalityCount }) => (
              <Link
                key={region.slug}
                href={`/prezzi-carburanti/regione/${region.slug}`}
                className="flex items-center justify-between rounded-xl border border-zinc-200 bg-white p-4 shadow-sm transition hover:border-emerald-600 hover:shadow-md dark:border-zinc-800 dark:bg-zinc-900/60 dark:hover:border-emerald-400"
              >
                <div>
                  <p className="font-semibold text-zinc-900 dark:text-zinc-100">{region.name}</p>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">{municipalityCount} comuni</p>
                </div>
                <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">Vedi prezzi →</span>
              </Link>
            ))}
          </div>
        </section>

        <h2 className="mb-6 text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">Città principali</h2>
        <div className="space-y-10">
          {regions.map((region) => (
            <section key={region} aria-labelledby={`region-${region}`} className="space-y-4">
              <h3
                id={`region-${region}`}
                className="text-xl font-bold tracking-tight text-zinc-800 dark:text-zinc-200"
              >
                {region}
              </h3>
              <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
                {citiesByRegion[region].map((city) => (
                  <Link
                    key={city.slug}
                    href={`/prezzi-carburanti/${city.slug}`}
                    className="flex items-center justify-between rounded-xl border border-zinc-200 bg-white p-4 shadow-sm transition hover:border-emerald-600 hover:shadow-md dark:border-zinc-800 dark:bg-zinc-900/60 dark:hover:border-emerald-400"
                  >
                    <div>
                      <p className="font-semibold text-zinc-900 dark:text-zinc-100">{city.name}</p>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">Provincia di {city.province}</p>
                    </div>
                    <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                      Vedi prezzi →
                    </span>
                  </Link>
                ))}
              </div>
            </section>
          ))}
        </div>
    </PriceDirectoryShell>
  )
}
