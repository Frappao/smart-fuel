import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ConvenienceBanner, FuelStatCards } from '../../../../components/cities/FuelStatCards'
import { PriceDirectoryShell } from '../../../../components/cities/PriceDirectoryShell'
import { getProvinceBySlug, getProvincesByRegion } from '../../../../lib/cities/italianProvinces'
import { getMunicipalitiesByProvince, type Municipality } from '../../../../lib/cities/municipalities'
import type { FuelStatSummary, FuelStats } from '../../../../lib/stations/fuelStats'
import { getProvinceFuelSummary } from '../../../../lib/stations/getProvinceFuelSummary'
import { MAX_PRICE_AGE_DAYS } from '../../../../lib/stations/outdatedPrices'

interface PageProps {
  params: Promise<{ provincia: string }>
}

// Come le pagine comune: niente ISR, cache di 6 ore nella CDN (`next.config.ts`).
export const dynamic = 'force-dynamic'

/** Comuni con meno impianti sono esclusi dalle classifiche per media: una sola pompa non fa media. */
const MIN_STATIONS_FOR_RANKING = 3

const priceFormatter = new Intl.NumberFormat('it-IT', { minimumFractionDigits: 3, maximumFractionDigits: 3 })

function formatAvg(stat: FuelStatSummary | undefined): string {
  return stat ? `${priceFormatter.format(stat.avg)} €` : '—'
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { provincia } = await params
  const province = getProvinceBySlug(provincia)
  if (!province) return {}

  const municipalities = getMunicipalitiesByProvince(province.code)
  const path = `/prezzi-carburanti/provincia/${province.slug}`

  return {
    title: `Prezzi benzina e gasolio in provincia di ${province.name}`,
    description: `Prezzi medi e minimi di benzina, diesel e GPL nei ${municipalities.length} comuni della provincia di ${province.name} (${province.code}), da dati ufficiali MIMIT. Scopri dove conviene davvero fare rifornimento.`,
    alternates: { canonical: path },
    openGraph: {
      title: `Prezzi Carburanti in provincia di ${province.name} — Rifornio`,
      description: `Confronta i prezzi dei carburanti nei comuni della provincia di ${province.name}.`,
      url: `https://rifornio.it${path}`,
    },
  }
}

function CheapestList({ title, rows, series }: {
  title: string
  rows: Array<{ municipality: Municipality; stats: FuelStats }>
  series: 'benzinaSelf' | 'gasolioSelf'
}) {
  const ranked = rows
    .filter((row) => row.stats[series] && row.municipality.stations >= MIN_STATIONS_FOR_RANKING)
    .sort((a, b) => (a.stats[series]?.avg ?? 0) - (b.stats[series]?.avg ?? 0))
    .slice(0, 5)

  if (ranked.length < 2) return null

  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900/50">
      <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{title}</h3>
      <ol className="mt-3 space-y-2 text-sm">
        {ranked.map(({ municipality, stats }) => (
          <li key={municipality.slug} className="flex items-center justify-between gap-3">
            <Link
              href={`/prezzi-carburanti/${municipality.slug}`}
              className="font-medium text-emerald-700 hover:underline dark:text-emerald-400"
            >
              {municipality.name}
            </Link>
            <span className="tabular-nums text-zinc-700 dark:text-zinc-300">{formatAvg(stats[series])}</span>
          </li>
        ))}
      </ol>
    </div>
  )
}

export default async function ProvinceFuelPage({ params }: PageProps) {
  const { provincia } = await params
  const province = getProvinceBySlug(provincia)
  if (!province) notFound()

  const municipalities = getMunicipalitiesByProvince(province.code)
  const summary = await getProvinceFuelSummary(province.code)
  const rows = municipalities.map((municipality) => ({
    municipality,
    stats: summary.byCity[municipality.city] ?? {},
  }))
  const totalStations = summary.stationCount || municipalities.reduce((sum, m) => sum + m.stations, 0)
  const otherProvinces = getProvincesByRegion(province.regionSlug).filter((p) => p.code !== province.code)
  const regionPath = `/prezzi-carburanti/regione/${province.regionSlug}`
  const currentPath = `/prezzi-carburanti/provincia/${province.slug}`

  const municipalitiesJsonLd = {
    '@type': 'ItemList',
    name: `Comuni della provincia di ${province.name} con distributori di carburante`,
    numberOfItems: municipalities.length,
    itemListElement: municipalities.map((m, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: m.name,
      url: `https://rifornio.it/prezzi-carburanti/${m.slug}`,
    })),
  }

  return (
    <PriceDirectoryShell
      currentPath={currentPath}
      jsonLd={[municipalitiesJsonLd]}
      breadcrumbs={[
        { name: 'Home', href: '/' },
        { name: 'Prezzi Carburanti', href: '/prezzi-carburanti' },
        { name: province.region, href: regionPath },
        { name: `Provincia di ${province.name}` },
      ]}
    >
      <header className="mb-10 space-y-3">
        <div className="inline-flex items-center gap-2 rounded-full border border-emerald-300 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
          Dati MIMIT ufficiali
        </div>
        <h1 className="text-3xl font-bold tracking-tight text-zinc-900 sm:text-4xl lg:text-5xl dark:text-zinc-100">
          Prezzi Carburanti in provincia di {province.name} ({province.code})
        </h1>
        <p className="max-w-3xl text-base leading-7 text-zinc-600 sm:text-lg dark:text-zinc-300">
          {totalStations} distributori con prezzi in {municipalities.length}{' '}
          {municipalities.length === 1 ? 'comune' : 'comuni'} della provincia di {province.name}, in {province.region}.
          Confronta le medie di benzina, gasolio e GPL comune per comune e calcola quale distributore conviene davvero raggiungere.
        </p>
      </header>

      <FuelStatCards stats={summary.stats} placeLabel={`in provincia di ${province.name}`} />

      <section aria-labelledby="cheapest-title" className="mb-10">
        <h2 id="cheapest-title" className="mb-4 text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
          Dove costa meno in media
        </h2>
        <div className="grid gap-4 md:grid-cols-2">
          <CheapestList title="Benzina self: comuni con la media più bassa" rows={rows} series="benzinaSelf" />
          <CheapestList title="Gasolio self: comuni con la media più bassa" rows={rows} series="gasolioSelf" />
        </div>
        <p className="mt-3 text-xs text-zinc-500 dark:text-zinc-400">
          Medie dei prezzi self comunicati al MIMIT, solo comuni con almeno {MIN_STATIONS_FOR_RANKING} impianti.
          Il prezzo più basso conviene solo se il viaggio per arrivarci non si mangia il risparmio.
        </p>
      </section>

      <ConvenienceBanner placeName={`la provincia di ${province.name}`} />

      <section aria-labelledby="municipalities-title" className="mb-12">
        <h2 id="municipalities-title" className="mb-4 text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
          Prezzi medi nei comuni della provincia di {province.name}
        </h2>
        <div className="overflow-x-auto rounded-2xl border border-zinc-200 bg-white shadow-sm dark:border-zinc-800 dark:bg-zinc-900/50">
          <table className="w-full min-w-[36rem] text-left text-sm">
            <thead className="border-b border-zinc-200 text-xs tracking-wider text-zinc-500 uppercase dark:border-zinc-800 dark:text-zinc-400">
              <tr>
                <th scope="col" className="px-4 py-3 font-semibold">Comune</th>
                <th scope="col" className="px-4 py-3 text-right font-semibold">Impianti</th>
                <th scope="col" className="px-4 py-3 text-right font-semibold">Benzina self</th>
                <th scope="col" className="px-4 py-3 text-right font-semibold">Gasolio self</th>
                <th scope="col" className="px-4 py-3 text-right font-semibold">GPL</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {rows.map(({ municipality, stats }) => (
                <tr key={municipality.slug}>
                  <th scope="row" className="px-4 py-2.5 font-medium">
                    <Link
                      href={`/prezzi-carburanti/${municipality.slug}`}
                      className="text-emerald-700 hover:underline dark:text-emerald-400"
                    >
                      {municipality.name}
                    </Link>
                  </th>
                  <td className="px-4 py-2.5 text-right tabular-nums text-zinc-600 dark:text-zinc-400">
                    {municipality.stations}
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{formatAvg(stats.benzinaSelf)}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{formatAvg(stats.gasolioSelf)}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{formatAvg(stats.gpl)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-zinc-500 dark:text-zinc-400">
          Prezzi medi al litro. Medie e prezzo minimo non contano i prezzi molto più bassi degli altri della zona, che potrebbero essere errori di comunicazione, né quelli fermi da più di {MAX_PRICE_AGE_DAYS} giorni quando ce ne sono di più recenti.
        </p>
      </section>

      {otherProvinces.length > 0 && (
        <section aria-labelledby="other-provinces-title" className="border-t border-zinc-200 pt-8 dark:border-zinc-800">
          <h2 id="other-provinces-title" className="text-lg font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
            Altre province in {province.region}
          </h2>
          <div className="mt-4 flex flex-wrap gap-2">
            {otherProvinces.map((p) => (
              <Link
                key={p.code}
                href={`/prezzi-carburanti/provincia/${p.slug}`}
                className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 shadow-sm transition hover:border-emerald-600 hover:text-emerald-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-emerald-400 dark:hover:text-emerald-400"
              >
                {p.name} ({p.code})
              </Link>
            ))}
            <Link
              href={regionPath}
              className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200"
            >
              Tutta la regione {province.region} →
            </Link>
          </div>
        </section>
      )}
    </PriceDirectoryShell>
  )
}
