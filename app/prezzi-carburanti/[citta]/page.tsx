import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound, permanentRedirect } from 'next/navigation'
import {
  getMunicipalityBySlug,
  getMunicipalityProvince,
  getNearbyMunicipalities,
  isMunicipalityIndexable,
  resolveMunicipalityAlias,
} from '../../../lib/cities/municipalities'
import { getCityStations } from '../../../lib/stations/getCityStations'
import { RoadSignPrice } from '../../../components/calculation/RoadSignPrice'
import { CityPriceInsights } from '../../../components/cities/CityPriceInsights'
import { NearbyAlternatives } from '../../../components/cities/NearbyAlternatives'
import { ConvenienceBanner, FuelStatCards } from '../../../components/cities/FuelStatCards'
import { PriceDirectoryShell } from '../../../components/cities/PriceDirectoryShell'
import { getCityPriceHistory } from '../../../lib/stations/getCityPriceHistory'
import { getNearbyAlternatives } from '../../../lib/stations/getNearbyAlternatives'
import { MAX_PRICE_AGE_DAYS } from '../../../lib/stations/outdatedPrices'

interface PageProps {
  params: Promise<{ citta: string }>
}

// Niente ISR: con ~5.300 comuni visitati dai crawler ogni rigenerazione scrive
// più copie della pagina e consuma le "ISR Writes" di Vercel (200.000 al mese).
// La cache di 6 ore sta nella CDN, che non le usa: vedi `next.config.ts`.
export const dynamic = 'force-dynamic'

/** Schede impianto mostrate per esteso; le statistiche usano tutti gli impianti. */
const MAX_LISTED_STATIONS = 60

/** communicated_at è l'ora italiana salvata come UTC. */
function outdatedNote(communicatedAt: string | null): string {
  if (!communicatedAt) return 'Prezzo senza data'
  const date = new Date(communicatedAt).toLocaleDateString('it-IT', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
  return `Prezzo fermo al ${date}`
}

function cleanSlugOf(citta: string): string {
  let decoded = citta
  try {
    decoded = decodeURIComponent(citta)
  } catch {
    // slug con codifica non valida: lo trattiamo così com'è
  }
  return decoded.replace(/[\[\]]/g, '').trim().toLowerCase()
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { citta } = await params
  const municipality = getMunicipalityBySlug(cleanSlugOf(citta))
  if (!municipality) return {}

  const province = getMunicipalityProvince(municipality)
  const { name, slug } = municipality
  const stationsLabel =
    municipality.stations === 1 ? 'nel distributore' : `nei ${municipality.stations} distributori`

  return {
    title: `Prezzi benzina e gasolio oggi a ${name}`,
    description: `Prezzi aggiornati di benzina, diesel e GPL ${stationsLabel} di ${name} (${province.code}). Confronta i distributori ed evita di sprecare carburante per raggiungere quello sbagliato.`,
    alternates: {
      canonical: `/prezzi-carburanti/${slug}`,
    },
    // Senza la chiave vale il robots del layout (index, follow).
    ...(isMunicipalityIndexable(municipality) ? {} : { robots: { index: false, follow: true } }),
    openGraph: {
      title: `Prezzi Carburanti a ${name} — Rifornio`,
      description: `Scopri dove fare rifornimento a ${name} considerando prezzo alla pompa e consumi di viaggio.`,
      url: `https://rifornio.it/prezzi-carburanti/${slug}`,
    },
  }
}

export default async function CityFuelPage({ params }: PageProps) {
  const { citta } = await params
  const cleanSlug = cleanSlugOf(citta)

  if (!cleanSlug || cleanSlug.length > 60) {
    notFound()
  }

  const alias = resolveMunicipalityAlias(cleanSlug)
  if (alias) {
    permanentRedirect(`/prezzi-carburanti/${alias}`)
  }

  const municipality = getMunicipalityBySlug(cleanSlug)
  if (!municipality) {
    notFound()
  }

  // Parentesi quadre, maiuscole o codifica URL (es. /prezzi-carburanti/[Saronno]):
  // redirect all'URL canonico /prezzi-carburanti/saronno.
  if (citta !== cleanSlug) {
    permanentRedirect(`/prezzi-carburanti/${cleanSlug}`)
  }

  const cityName = municipality.name
  const province = getMunicipalityProvince(municipality)
  const provincePath = `/prezzi-carburanti/provincia/${province.slug}`
  const regionPath = `/prezzi-carburanti/regione/${province.regionSlug}`
  const currentPath = `/prezzi-carburanti/${municipality.slug}`

  const [cityData, priceHistory] = await Promise.all([
    getCityStations(municipality.city, municipality.province),
    getCityPriceHistory(municipality.city),
  ])
  const alternatives = await getNearbyAlternatives(cityData.stations)
  const nearby = getNearbyMunicipalities(municipality)

  // Prima gli impianti con benzina self, dal prezzo più basso.
  const sortedStations = [...cityData.stations].sort((a, b) => {
    const priceA = a.prices.find((p) => p.fuelType === 'Benzina' && p.isSelf)?.price ?? 999
    const priceB = b.prices.find((p) => p.fuelType === 'Benzina' && p.isSelf)?.price ?? 999
    return priceA - priceB
  })
  const listedStations = sortedStations.slice(0, MAX_LISTED_STATIONS)
  const hasSuspiciousPrices = listedStations.some((s) => s.prices.some((p) => p.suspicious))
  const hasOutdatedPrices = listedStations.some((s) => s.prices.some((p) => p.outdated))

  const stationsJsonLd = {
    '@type': 'ItemList',
    name: `Distributori di carburante a ${cityName}`,
    description: `Elenco distributori e prezzi carburanti a ${cityName} da dati ufficiali MIMIT.`,
    numberOfItems: sortedStations.length,
    itemListElement: sortedStations.slice(0, 15).map((station, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      item: {
        '@type': 'GasStation',
        name: station.name || `${station.brand || 'Distributore'} ${cityName}`,
        address: {
          '@type': 'PostalAddress',
          streetAddress: station.address || undefined,
          addressLocality: cityName,
          addressRegion: province.code,
          addressCountry: 'IT',
        },
        ...(station.latitude && station.longitude
          ? {
              geo: {
                '@type': 'GeoCoordinates',
                latitude: station.latitude,
                longitude: station.longitude,
              },
            }
          : {}),
      },
    })),
  }

  return (
    <PriceDirectoryShell
      currentPath={currentPath}
      jsonLd={[stationsJsonLd]}
      breadcrumbs={[
        { name: 'Home', href: '/' },
        { name: 'Prezzi Carburanti', href: '/prezzi-carburanti' },
        { name: province.region, href: regionPath },
        { name: `Provincia di ${province.name}`, href: provincePath },
        { name: cityName },
      ]}
    >
        <header className="mb-10 space-y-3">
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-300 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
            Dati MIMIT ufficiali
          </div>
          <h1 className="text-3xl font-bold tracking-tight text-zinc-900 sm:text-4xl lg:text-5xl dark:text-zinc-100">
            Prezzi Carburanti a {cityName} ({province.code})
          </h1>
          <p className="max-w-3xl text-base leading-7 text-zinc-600 sm:text-lg dark:text-zinc-300">
            Confronta i prezzi di benzina, gasolio e GPL praticati dai distributori di {cityName}, in{' '}
            <Link href={provincePath} className="font-medium text-emerald-700 underline underline-offset-4 hover:text-emerald-800 dark:text-emerald-400">
              provincia di {province.name}
            </Link>
            . Scopri le medie del comune e calcola quale conviene davvero raggiungere.
          </p>
        </header>

        <FuelStatCards stats={cityData.stats} placeLabel={`a ${cityName}`} />

        <CityPriceInsights cityName={cityName} stats={cityData.stats} history={priceHistory} />

        <NearbyAlternatives cityName={cityName} fuels={alternatives} />

        <ConvenienceBanner placeName={cityName} />

        {/* Elenco Distributori */}
        <section aria-labelledby="stations-list-title" className="mb-12">
          <div className="mb-6 flex flex-wrap items-baseline justify-between gap-2 border-b border-zinc-200 pb-4 dark:border-zinc-800">
            <div>
              <h2 id="stations-list-title" className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
                Distributori a {cityName}
              </h2>
              <p className="text-sm text-zinc-500 dark:text-zinc-400">
                {sortedStations.length === 0
                  ? `Nessun distributore trovato direttamente nel comune di ${cityName}.`
                  : sortedStations.length === 1
                    ? '1 impianto censito nel comune'
                    : sortedStations.length > listedStations.length
                      ? `${sortedStations.length} impianti censiti nel comune: qui i ${listedStations.length} con la benzina self più economica`
                      : `${sortedStations.length} impianti censiti nel comune`}
              </p>
              {hasSuspiciousPrices ? (
                <p className="mt-1 max-w-3xl text-sm text-zinc-500 dark:text-zinc-400">
                  I prezzi con la nota “da verificare” sono molto più bassi degli altri del comune e potrebbero essere errori di comunicazione: non contano per prezzo minimo, media e risparmio.
                </p>
              ) : null}
              {hasOutdatedPrices ? (
                <p className="mt-1 max-w-3xl text-sm text-zinc-500 dark:text-zinc-400">
                  Non contano nemmeno i prezzi fermi da più di {MAX_PRICE_AGE_DAYS} giorni, con la data dell&apos;ultima comunicazione: alla pompa potrebbero essere cambiati.
                </p>
              ) : null}
            </div>
          </div>

          {sortedStations.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-zinc-300 p-8 text-center dark:border-zinc-700">
              <p className="text-base text-zinc-600 dark:text-zinc-300">
                Non sono presenti impianti nel database per questo specifico comune, oppure il database locale è in fase di sincronizzazione.
              </p>
              <div className="mt-4">
                <Link
                  href="/"
                  className="font-medium text-emerald-700 underline underline-offset-4 hover:text-emerald-800 dark:text-emerald-400 dark:hover:text-emerald-300"
                >
                  Usa la geolocalizzazione per trovare gli impianti più vicini
                </Link>
              </div>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {listedStations.map((station) => (
                <article
                  key={station.id}
                  className="flex flex-col justify-between rounded-xl border border-zinc-200 bg-white p-5 shadow-sm transition hover:shadow-md dark:border-zinc-800 dark:bg-zinc-900/60"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <span className="inline-block rounded-md bg-zinc-100 px-2.5 py-1 text-xs font-semibold text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200">
                        {station.brand || 'Pompa Bianca / Indipendente'}
                      </span>
                    </div>
                    <h3 className="mt-2 text-base font-semibold text-zinc-900 dark:text-zinc-100">
                      {station.name || `${station.brand || 'Distributore'} ${cityName}`}
                    </h3>
                    <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                      {station.address || cityName}
                    </p>

                    <div className="mt-4 space-y-2 border-t border-zinc-100 pt-3 dark:border-zinc-800">
                      {station.prices.length === 0 ? (
                        <p className="text-xs text-zinc-400">Nessun prezzo recente comunicato</p>
                      ) : (
                        station.prices.map((p, idx) => (
                          <div key={idx} className="flex items-center justify-between text-xs">
                            <span className="text-zinc-600 dark:text-zinc-300">
                              {p.fuelType} {p.isSelf ? '(Self)' : '(Servito)'}:
                              {p.suspicious ? (
                                <span className="block font-medium text-amber-700 dark:text-amber-400">Prezzo da verificare</span>
                              ) : p.outdated ? (
                                <span className="block font-medium text-amber-700 dark:text-amber-400">{outdatedNote(p.communicatedAt)}</span>
                              ) : null}
                            </span>
                            <span className="font-bold tabular-nums text-zinc-900 dark:text-zinc-100">
                              <RoadSignPrice price={p.price} /> €/L
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                  <div className="mt-5 border-t border-zinc-100 pt-3 dark:border-zinc-800">
                    <a
                      href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                        `${station.brand ?? ''} ${station.address ?? ''} ${cityName}`,
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs font-medium text-zinc-700 transition hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
                    >
                      Indicazioni Stradali
                    </a>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        {/* Comuni vicini e territorio */}
        <section aria-labelledby="nearby-cities-title" className="border-t border-zinc-200 pt-8 dark:border-zinc-800">
          <h2 id="nearby-cities-title" className="text-lg font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
            Prezzi carburanti nei comuni vicini a {cityName}
          </h2>
          <div className="mt-4 flex flex-wrap gap-2">
            {nearby.map(({ municipality: m, distanceKm }) => (
              <Link
                key={m.slug}
                href={`/prezzi-carburanti/${m.slug}`}
                className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 shadow-sm transition hover:border-emerald-600 hover:text-emerald-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-emerald-400 dark:hover:text-emerald-400"
              >
                {m.name} ({m.province}) · {Math.max(1, Math.round(distanceKm))} km
              </Link>
            ))}
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link
              href={provincePath}
              className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200"
            >
              Tutti i comuni della provincia di {province.name} →
            </Link>
            <Link
              href={regionPath}
              className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200"
            >
              Prezzi in {province.region} →
            </Link>
          </div>
          <p className="mt-3 text-xs text-zinc-500 dark:text-zinc-400">
            Distanze in linea d&apos;aria tra i centri dei comuni, solo indicative.
          </p>
        </section>
    </PriceDirectoryShell>
  )
}
