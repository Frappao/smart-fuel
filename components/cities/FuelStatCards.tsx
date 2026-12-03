import Link from 'next/link'
import { RoadSignPrice } from '../calculation/RoadSignPrice'
import type { FuelStatSummary, FuelStats } from '../../lib/stations/fuelStats'

interface FuelStatCardsProps {
  stats: FuelStats
  /** Complemento di luogo per la media, es. "a Lucca" o "in provincia di Lucca". */
  placeLabel: string
}

const CARDS: Array<{ key: keyof FuelStats; title: string; empty: string }> = [
  { key: 'benzinaSelf', title: 'Benzina (Self)', empty: 'Prezzo non disponibile oggi' },
  { key: 'gasolioSelf', title: 'Gasolio / Diesel (Self)', empty: 'Prezzo non disponibile oggi' },
  { key: 'gpl', title: 'GPL', empty: 'Nessun impianto GPL segnalato' },
]

function StatCard({ title, stat, empty, placeLabel, wide }: {
  title: string
  stat?: FuelStatSummary
  empty: string
  placeLabel: string
  wide: boolean
}) {
  return (
    <div
      className={`rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900/50${
        wide ? ' sm:col-span-2 lg:col-span-1' : ''
      }`}
    >
      <p className="text-xs font-semibold tracking-wider text-emerald-700 uppercase dark:text-emerald-400">{title}</p>
      {stat ? (
        <div className="mt-3">
          <div className="flex items-baseline gap-2 tabular-nums">
            <span className="text-3xl font-extrabold text-zinc-900 dark:text-zinc-100">
              <RoadSignPrice price={stat.min} /> €
            </span>
            <span className="text-xs text-zinc-400">prezzo minimo</span>
          </div>
          <p className="mt-2 text-sm text-zinc-600 tabular-nums dark:text-zinc-400">
            Media {placeLabel}:{' '}
            <strong className="text-zinc-800 dark:text-zinc-200">
              <RoadSignPrice price={stat.avg} /> €/L
            </strong>
          </p>
        </div>
      ) : (
        <p className="mt-3 text-sm text-zinc-400">{empty}</p>
      )}
    </div>
  )
}

/** Prezzo minimo e medio di benzina self, gasolio self e GPL. */
export function FuelStatCards({ stats, placeLabel }: FuelStatCardsProps) {
  return (
    <section aria-label="Statistiche prezzi" className="mb-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {CARDS.map((card, index) => (
        <StatCard
          key={card.key}
          title={card.title}
          stat={stats[card.key]}
          empty={card.empty}
          placeLabel={placeLabel}
          wide={index === CARDS.length - 1}
        />
      ))}
    </section>
  )
}

/** Richiamo al calcolatore: il prezzo più basso non è sempre il più conveniente. */
export function ConvenienceBanner({ placeName }: { placeName: string }) {
  return (
    <section
      aria-label="Convenienza reale"
      className="mb-10 rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50 to-white p-6 shadow-sm dark:border-emerald-800/80 dark:from-emerald-950/40 dark:to-zinc-900"
    >
      <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="max-w-2xl space-y-2">
          <h2 className="text-xl font-bold tracking-tight text-emerald-950 sm:text-2xl dark:text-emerald-100">
            Il prezzo più basso alla pompa conviene davvero?
          </h2>
          <p className="text-sm leading-6 text-emerald-900 dark:text-emerald-200">
            Se per risparmiare 2 centesimi al litro devi percorrere 5 km in più attraverso {placeName}, il carburante consumato durante il tragitto può azzerare il guadagno. <strong>Rifornio calcola i litri netti effettivi</strong> considerando la distanza stradale e i consumi della tua auto.
          </p>
        </div>
        <Link
          href="/"
          className="inline-flex min-h-12 shrink-0 items-center justify-center rounded-xl bg-emerald-600 px-6 py-3 text-base font-semibold text-white shadow-md transition-colors hover:bg-emerald-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 dark:bg-emerald-500 dark:text-zinc-950 dark:hover:bg-emerald-400"
        >
          Calcola la convenienza reale
        </Link>
      </div>
    </section>
  )
}
