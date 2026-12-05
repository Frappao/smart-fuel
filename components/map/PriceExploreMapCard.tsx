'use client'

import { getCurrentPosition } from '../../lib/location/getCurrentPosition'
import { buildStationNavigationUrl } from '../../lib/navigation/navigationApps'
import { useHomeStage } from '../home/homeStageContext'
import { useNavigationApp } from '../navigation/useNavigationApp'
import { PriceExploreMap, type PricedStation } from './PriceExploreMap'
import { CALCULATOR_ANCHOR_ID } from './priceMapAnchors'
import { useResultsMap } from './ResultsMapContext'
import { useIsDesktop } from './useIsDesktop'

// All'apertura il sito chiede subito la posizione, salvo permesso già negato:
// in quel caso niente errore a ogni visita, resta "La mia posizione".
export async function shouldLocateBrowserOnOpen(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !('geolocation' in navigator)) return false
  if (!navigator.permissions) return true
  try {
    const permission = await navigator.permissions.query({ name: 'geolocation' })
    return permission.state !== 'denied'
  } catch {
    return true
  }
}

function WebStationActions({ station }: { station: PricedStation }) {
  const navigationApp = useNavigationApp()
  const navigationUrl = buildStationNavigationUrl(navigationApp, station)
  // Su mobile il calcolatore è al posto della mappa: lo apre lo stage.
  const homeStage = useHomeStage()

  return (
    <>
      {navigationUrl ? (
        <a
          href={navigationUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="price-map__action"
        >
          Apri nel navigatore
        </a>
      ) : null}
      {homeStage ? (
        <button
          type="button"
          onClick={homeStage.openCalculator}
          className="price-map__action price-map__action--primary"
        >
          Calcola convenienza
        </button>
      ) : (
        <a
          href={`#${CALCULATOR_ANCHOR_ID}`}
          className="price-map__action price-map__action--primary"
        >
          Calcola convenienza
        </a>
      )}
    </>
  )
}

function renderWebStationActions(station: PricedStation) {
  return <WebStationActions station={station} />
}

/** Mappa prezzi del sito: posizione dal browser, carburante dal form. */
export function WebPriceExploreMap({ bottomInset }: { bottomInset?: number }) {
  const resultsMap = useResultsMap()
  const fuelSelection = resultsMap?.fuelSelection ?? { fuelType: 'Benzina', isSelf: true }

  return (
    <PriceExploreMap
      fuelSelection={fuelSelection}
      locate={getCurrentPosition}
      shouldLocateOnOpen={shouldLocateBrowserOnOpen}
      renderStationActions={renderWebStationActions}
      bottomInset={bottomInset}
    />
  )
}

/**
 * Riquadro "Prezzi dei distributori" nella colonna destra della homepage su
 * desktop. Il guscio è sempre nel markup (niente salti di layout); la mappa
 * parte solo se lo schermo è davvero desktop. Su mobile la mappa vive a
 * tutto schermo in HomeMobileStage.
 */
export function PriceExploreMapCard() {
  const isDesktop = useIsDesktop()

  return (
    <section
      aria-labelledby="price-map-title-desktop"
      className="hidden min-w-0 flex-col gap-3 rounded-3xl border border-zinc-800/80 bg-zinc-900/50 p-4 shadow-2xl lg:sticky lg:top-24 lg:flex lg:h-[min(calc(100dvh-8rem),780px)]"
    >
      <div className="flex items-baseline justify-between gap-3 px-0.5">
        <h2
          id="price-map-title-desktop"
          className="text-lg font-semibold tracking-tight text-zinc-100"
        >
          Prezzi dei distributori
        </h2>
        <p className="text-xs text-zinc-400">Dati MIMIT</p>
      </div>
      <div className="min-h-0 flex-1 overflow-hidden rounded-2xl border border-zinc-800">
        {isDesktop ? <WebPriceExploreMap /> : <div className="h-full w-full bg-zinc-900" />}
      </div>
      <p className="px-0.5 text-xs leading-5 text-zinc-400">
        Il prezzo più basso non è sempre il più conveniente: calcola per sapere
        dove ti restano più litri, contando la strada per arrivarci.
      </p>
    </section>
  )
}
