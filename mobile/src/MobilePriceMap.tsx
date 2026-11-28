import { useState } from 'react'

import {
  PriceExploreMap,
  type PricedStation,
} from '../../components/map/PriceExploreMap'
import type { FuelSelection } from '../../components/map/ResultsMapContext'
import { RIFORNIO_API_BASE_URL } from './config'
import {
  getMobileCurrentPosition,
  hasMobileLocationPermission,
} from './location/getMobileCurrentPosition'
import { openStationNavigation } from './navigation/openStationNavigation'
import { useMobileNavigationApp } from './navigation/useMobileNavigationApp'

const navigationErrorMessage = 'Non riesco ad aprire il navigatore. Riprova.'

/**
 * Mappa dei prezzi dell'app, come sul sito: tutti i distributori dell'area
 * con lo stesso cartellino neutro. La posizione si chiede solo al tocco su
 * "La mia posizione"; se il permesso c'è già, la mappa si apre sulla tua
 * zona. Riempie il contenitore (lo stage a tutto schermo).
 */
export default function MobilePriceMap({
  fuelSelection,
  onOpenCalculator,
  bottomInset = 0,
}: {
  fuelSelection: FuelSelection
  onOpenCalculator: () => void
  bottomInset?: number
}) {
  const navigation = useMobileNavigationApp()
  const [navigationError, setNavigationError] = useState<string | null>(null)

  function renderStationActions(station: PricedStation) {
    return (
      <>
        <button
          type="button"
          className="price-map__action"
          onClick={() => {
            setNavigationError(null)
            openStationNavigation(station, navigation.app).catch(() =>
              setNavigationError(navigationErrorMessage),
            )
          }}
        >
          Apri nel navigatore
        </button>
        <button
          type="button"
          className="price-map__action price-map__action--primary"
          onClick={onOpenCalculator}
        >
          Calcola convenienza
        </button>
      </>
    )
  }

  return (
    <div className="mobile-stage__map">
      <PriceExploreMap
        fuelSelection={fuelSelection}
        apiBaseUrl={RIFORNIO_API_BASE_URL}
        locate={getMobileCurrentPosition}
        hasLocationPermission={hasMobileLocationPermission}
        renderStationActions={renderStationActions}
        bottomInset={bottomInset}
      />
      {navigationError ? (
        <p className="mobile-stage__toast" role="alert">
          {navigationError}
        </p>
      ) : null}
    </div>
  )
}
