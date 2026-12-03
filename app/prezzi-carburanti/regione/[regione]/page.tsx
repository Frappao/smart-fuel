import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ConvenienceBanner } from '../../../../components/cities/FuelStatCards'
import { PriceDirectoryShell } from '../../../../components/cities/PriceDirectoryShell'
import { getProvincesByRegion, getRegionBySlug, ITALIAN_REGIONS } from '../../../../lib/cities/italianProvinces'
import { getMunicipalitiesByProvince, getMunicipalitiesByRegion } from '../../../../lib/cities/municipalities'

interface PageProps {
  params: Promise<{ regione: string }>
}

// Pagina statica: usa solo l'elenco comuni generato, nessuna query.
export const dynamicParams = false

export async function generateStaticParams() {
  return ITALIAN_REGIONS.map((region) => ({ regione: region.slug }))
}

/** Comuni con più impianti mostrati come accesso rapido. */
const TOP_MUNICIPALITIES = 24

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { regione } = await params
  const region = getRegionBySlug(regione)
  if (!region) return {}

  const path = `/prezzi-carburanti/regione/${region.slug}`
  const municipalities = getMunicipalitiesByRegion(region.slug)

  return {
    title: `Prezzi benzina e gasolio in ${region.name}`,
    description: `Prezzi di benzina, diesel e GPL in ${region.name}: ${municipalities.length} comuni con distributori, divisi per provincia. Dati ufficiali MIMIT e calcolo della convenienza reale.`,
    alternates: { canonical: path },
    openGraph: {
      title: `Prezzi Carburanti in ${region.name} — Rifornio`,
      description: `Scegli la provincia o il comune per vedere i prezzi dei carburanti in ${region.name}.`,
      url: `https://rifornio.it${path}`,
    },
  }
}

export default async function RegionFuelPage({ params }: PageProps) {
  const { regione } = await params
  const region = getRegionBySlug(regione)
  if (!region) notFound()

  const provinces = getProvincesByRegion(region.slug).map((province) => {
    const municipalities = getMunicipalitiesByProvince(province.code)
    return {
      province,
      municipalityCount: municipalities.length,
      stationCount: municipalities.reduce((sum, m) => sum + m.stations, 0),
    }
  })
  const regionMunicipalities = getMunicipalitiesByRegion(region.slug)
  const topMunicipalities = [...regionMunicipalities]
    .sort((a, b) => b.stations - a.stations || a.name.localeCompare(b.name, 'it'))
    .slice(0, TOP_MUNICIPALITIES)
  const totalStations = provinces.reduce((sum, p) => sum + p.stationCount, 0)
  const currentPath = `/prezzi-carburanti/regione/${region.slug}`

  return (
    <PriceDirectoryShell
      currentPath={currentPath}
      breadcrumbs={[
        { name: 'Home', href: '/' },
        { name: 'Prezzi Carburanti', href: '/prezzi-carburanti' },
        { name: region.name },
      ]}
    >
      <header className="mb-10 space-y-3">
        <h1 className="text-3xl font-bold tracking-tight text-zinc-900 sm:text-4xl lg:text-5xl dark:text-zinc-100">
          Prezzi Carburanti in {region.name}
        </h1>
        <p className="max-w-3xl text-base leading-7 text-zinc-600 sm:text-lg dark:text-zinc-300">
          {totalStations} distributori con prezzi in {regionMunicipalities.length} comuni di {region.name}. Scegli la
          provincia per confrontare le medie comune per comune, oppure apri direttamente il tuo comune.
        </p>
      </header>

      <section aria-labelledby="provinces-title" className="mb-10">
        <h2 id="provinces-title" className="mb-4 text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
          Province
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
          {provinces.map(({ province, municipalityCount, stationCount }) => (
            <Link
              key={province.code}
              href={`/prezzi-carburanti/provincia/${province.slug}`}
              className="flex items-center justify-between rounded-xl border border-zinc-200 bg-white p-4 shadow-sm transition hover:border-emerald-600 hover:shadow-md dark:border-zinc-800 dark:bg-zinc-900/60 dark:hover:border-emerald-400"
            >
              <div>
                <p className="font-semibold text-zinc-900 dark:text-zinc-100">
                  {province.name} ({province.code})
                </p>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  {municipalityCount} comuni · {stationCount} distributori
                </p>
              </div>
              <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">Vedi prezzi →</span>
            </Link>
          ))}
        </div>
      </section>

      <section aria-labelledby="top-municipalities-title" className="mb-10">
        <h2 id="top-municipalities-title" className="mb-4 text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
          Comuni con più distributori
        </h2>
        <div className="flex flex-wrap gap-2">
          {topMunicipalities.map((m) => (
            <Link
              key={m.slug}
              href={`/prezzi-carburanti/${m.slug}`}
              className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-sm font-medium text-zinc-700 shadow-sm transition hover:border-emerald-600 hover:text-emerald-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-emerald-400 dark:hover:text-emerald-400"
            >
              {m.name} ({m.province})
            </Link>
          ))}
        </div>
      </section>

      <ConvenienceBanner placeName={region.name} />

      <section aria-labelledby="other-regions-title" className="border-t border-zinc-200 pt-8 dark:border-zinc-800">
        <h2 id="other-regions-title" className="text-lg font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
          Altre regioni
        </h2>
        <div className="mt-4 flex flex-wrap gap-2">
          {ITALIAN_REGIONS.filter((r) => r.slug !== region.slug).map((r) => (
            <Link
              key={r.slug}
              href={`/prezzi-carburanti/regione/${r.slug}`}
              className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 shadow-sm transition hover:border-emerald-600 hover:text-emerald-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-emerald-400 dark:hover:text-emerald-400"
            >
              {r.name}
            </Link>
          ))}
        </div>
      </section>
    </PriceDirectoryShell>
  )
}
