import { motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'

import RefuelForm, {
  type RefuelCalculationInput,
} from '../../components/calculation/RefuelForm'
import {
  fetchNearbyStations,
  fetchRouteMatrix,
  RifornioApiError,
} from '../../lib/api/rifornioApiClient'
import {
  getStationDisplayName,
  rankNearbyStations,
  selectNearbyCandidates,
  type RankedStationResult,
} from '../../lib/calculation/rankNearbyStations'
import { useMapCalculatorStage } from '../../components/home/useMapCalculatorStage'
import { useResultsMap } from '../../components/map/ResultsMapContext'
import { SUPPORTED_FUEL_TYPE_LABELS } from '../../lib/fuels/supportedFuelTypes'
import { RIFORNIO_API_BASE_URL } from './config'
import { getMobileCurrentPosition } from './location/getMobileCurrentPosition'
import MobileFooter from './MobileFooter'
import MobilePriceMap from './MobilePriceMap'
import MobileSearchMode from './MobileSearchMode'
import MobileTripCalculator from './MobileTripCalculator'
import MobileNavigationAppPicker from './navigation/MobileNavigationAppPicker'
import { openStationNavigation } from './navigation/openStationNavigation'
import { useMobileNavigationApp } from './navigation/useMobileNavigationApp'

const priceFormatter = new Intl.NumberFormat('it-IT', {
  minimumFractionDigits: 3,
  maximumFractionDigits: 3,
})

const distanceFormatter = new Intl.NumberFormat('it-IT', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
})

const litersFormatter = new Intl.NumberFormat('it-IT', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

const tooManyRequestsMessage =
  'Hai effettuato troppe richieste in poco tempo. Attendi un minuto e riprova.'
const nearbyErrorMessage =
  'Non riesco a cercare i distributori in questo momento. Riprova tra poco.'
const routeErrorMessage =
  'Non riesco a calcolare le distanze stradali in questo momento. Riprova tra poco.'
const noValidRoutesMessage =
  'Ho trovato dei distributori, ma non posso confrontarli perché le distanze stradali non sono disponibili.'
const navigationErrorMessage =
  'Non riesco ad aprire il navigatore. Riprova.'

// Quanto il pannello in basso copre la mappa (bordo arrotondato).
const SHEET_OVERLAP_PX = 28

function getNoCandidatesMessage({
  fuelType,
  isSelf,
}: RefuelCalculationInput): string {
  const serviceMode = isSelf ? 'Self' : 'Servito'

  return `Non ho trovato distributori vicini con ${SUPPORTED_FUEL_TYPE_LABELS[fuelType]} ${serviceMode} disponibile.`
}

function getRequestErrorMessage(error: unknown, fallback: string): string {
  return error instanceof RifornioApiError && error.status === 429
    ? tooManyRequestsMessage
    : fallback
}

interface MobileStationResultProps {
  result: RankedStationResult
  index: number
  winnerAdvantageLiters: number | null
  onOpenNavigation: (latitude: number, longitude: number) => void
}

function MobileStationResult({
  result,
  index,
  winnerAdvantageLiters,
  onOpenNavigation,
}: MobileStationResultProps) {
  const isWinner = index === 0
  const roundTripDistanceKm = (result.routeDistanceMeters / 1_000) * 2

  return (
    <li className={isWinner ? 'result-card winner-card' : 'result-card'}>
      {isWinner ? (
        <p className="winner-label">Ti conviene questo distributore</p>
      ) : null}
      <h3>
        {index + 1}. {getStationDisplayName(result.station)}
      </h3>
      <dl className="result-values">
        <div>
          <dt>Prezzo</dt>
          <dd>{priceFormatter.format(result.station.fuelPrice)} €/L</dd>
        </div>
        <div>
          <dt>Distanza stradale stimata A/R</dt>
          <dd>{distanceFormatter.format(roundTripDistanceKm)} km</dd>
        </div>
        <div>
          <dt>Litri acquistati</dt>
          <dd>{litersFormatter.format(result.litersPurchased)} L</dd>
        </div>
        <div>
          <dt>Carburante stimato per il viaggio</dt>
          <dd>{litersFormatter.format(result.travelFuelLiters)} L</dd>
        </div>
        <div>
          <dt>Usura auto (gomme e manutenzione, ACI)</dt>
          <dd>{litersFormatter.format(result.usageCostLiters)} L</dd>
        </div>
        <div className="net-fuel-value">
          <dt>Litri netti</dt>
          <dd>{litersFormatter.format(result.netFuelLiters)} L</dd>
        </div>
      </dl>
      {isWinner && winnerAdvantageLiters !== null ? (
        <p className="winner-advantage">
          Hai circa {litersFormatter.format(winnerAdvantageLiters)} L netti in
          più rispetto al secondo classificato.
        </p>
      ) : null}
      <button
        className="navigation-button"
        type="button"
        onClick={() =>
          onOpenNavigation(result.station.latitude, result.station.longitude)
        }
      >
        Apri nel navigatore
      </button>
    </li>
  )
}

export default function MobileCalculator() {
  const [searchMode, setSearchMode] = useState<'nearby' | 'trip'>('nearby')
  const calculationInFlight = useRef(false)
  const [results, setResults] = useState<RankedStationResult[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [emptyState, setEmptyState] = useState<string | null>(null)
  const [navigationError, setNavigationError] = useState<string | null>(null)
  const navigation = useMobileNavigationApp()
  // Carburante e servizio del form (RefuelForm li pubblica nel contesto).
  const fuelSelection = useResultsMap()?.fuelSelection ?? {
    fuelType: 'Benzina',
    isSelf: true,
  }
  // Si apre sulla mappa a tutto schermo; il bottone porta il calcolatore.
  const stage = useMapCalculatorStage()

  // Ogni vista parte dall'alto.
  useEffect(() => {
    if (stage.phase === 'map' || stage.phase === 'calculator') {
      window.scrollTo({ top: 0 })
    }
  }, [stage.phase])

  const winnerAdvantageLiters =
    results.length >= 2
      ? results[0].netFuelLiters - results[1].netFuelLiters
      : null

  if (searchMode === 'trip') {
    return <MobileTripCalculator onSelectNearby={() => setSearchMode('nearby')} />
  }

  async function handleOpenNavigation(latitude: number, longitude: number) {
    setNavigationError(null)

    try {
      await openStationNavigation({ latitude, longitude }, navigation.app)
    } catch {
      setNavigationError(navigationErrorMessage)
    }
  }

  async function handleCalculate(values: RefuelCalculationInput) {
    if (calculationInFlight.current) return
    calculationInFlight.current = true
    setResults([])
    setError(null)
    setEmptyState(null)
    setNavigationError(null)
    setIsLoading(true)

    try {
      const currentPosition = await getMobileCurrentPosition()
      let nearbyResponse

      try {
        nearbyResponse = await fetchNearbyStations(
          {
            latitude: currentPosition.latitude,
            longitude: currentPosition.longitude,
            radius: 15_000,
            limit: 20,
            fuelType: values.fuelType,
            isSelf: values.isSelf,
            // Candidati scelti per litri netti massimi, non i 20 più vicini.
            refuelAmount: values.refuelAmount,
            consumptionLitersPer100Km: values.consumptionLitersPer100Km,
          },
          RIFORNIO_API_BASE_URL,
        )
      } catch (requestError) {
        throw new Error(
          getRequestErrorMessage(requestError, nearbyErrorMessage),
        )
      }

      const candidates = selectNearbyCandidates(nearbyResponse.stations)

      if (candidates.length === 0) {
        setEmptyState(getNoCandidatesMessage(values))
        return
      }

      let routeResponse

      try {
        routeResponse = await fetchRouteMatrix(
          {
            origin: {
              latitude: currentPosition.latitude,
              longitude: currentPosition.longitude,
            },
            destinations: candidates.map(({ latitude, longitude }) => ({
              latitude,
              longitude,
            })),
          },
          RIFORNIO_API_BASE_URL,
        )
      } catch (requestError) {
        throw new Error(getRequestErrorMessage(requestError, routeErrorMessage))
      }

      const rankedResults = rankNearbyStations({
        candidates,
        routes: routeResponse.routes,
        refuelAmount: values.refuelAmount,
        consumptionLitersPer100Km: values.consumptionLitersPer100Km,
      })

      if (rankedResults.length === 0) {
        setEmptyState(noValidRoutesMessage)
        return
      }

      setResults(rankedResults)
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : 'Non è stato possibile calcolare la convenienza.',
      )
    } finally {
      calculationInFlight.current = false
      setIsLoading(false)
    }
  }

  return (
    <main className={stage.mode === 'map' ? 'mobile-shell mobile-shell--map' : 'mobile-shell'}>
      <motion.section
        aria-label="Mappa dei prezzi dei distributori"
        className="mobile-stage"
        hidden={stage.mode !== 'map'}
        initial={false}
        {...stage.mapMotion}
      >
        <MobilePriceMap
          fuelSelection={fuelSelection}
          onOpenCalculator={stage.openCalculator}
          bottomInset={SHEET_OVERLAP_PX}
        />
        <div className="mobile-stage__sheet" style={{ marginTop: -SHEET_OVERLAP_PX }}>
          <span aria-hidden="true" className="mobile-stage__handle" />
          <p className="mobile-stage__title">Fai rifornimento dove conviene davvero.</p>
          <p className="mobile-stage__text">
            Qui vedi i prezzi. Per sapere dove ti restano più litri conta anche
            la strada: calcolalo in pochi secondi.
          </p>
          <button
            type="button"
            className="mobile-stage__cta"
            onClick={stage.openCalculator}
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4.5 17a8.5 8.5 0 1 1 15 0" />
              <path d="m12 13 4-4.5" />
              <circle cx="12" cy="13" r="1.4" fill="currentColor" stroke="none" />
            </svg>
            Calcola dove conviene
          </button>
        </div>
      </motion.section>

      <motion.div
        className="mobile-stage__calculator"
        hidden={stage.mode !== 'calculator'}
        variants={stage.calculatorVariants}
        initial={false}
        animate={stage.phase === 'calculator' ? 'shown' : 'hidden'}
        onAnimationComplete={stage.onCalculatorAnimationComplete}
      >
        <motion.div variants={stage.itemVariants}>
          <button type="button" className="mobile-stage__back" onClick={stage.openMap}>
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 4 3 6.5v13L9 17l6 2.5 6-2.5V4l-6 2.5z" />
              <path d="M9 4v13M15 6.5v13" />
            </svg>
            Mappa prezzi
          </button>
        </motion.div>
        <motion.header variants={stage.itemVariants} className="mobile-header">
          <p className="eyebrow">Rifornio Mobile</p>
          <h1>Trova il rifornimento più conveniente</h1>
          <p>
            Confronta prezzo, distanza stradale e consumo della tua auto.
          </p>
        </motion.header>
        <motion.div variants={stage.itemVariants}>
          <MobileSearchMode mode="nearby" onChange={setSearchMode} />
        </motion.div>

        <motion.section
          variants={stage.itemVariants}
          className="calculator-form"
          aria-label="Dati del rifornimento"
        >
          <RefuelForm onCalculate={handleCalculate} isLoading={isLoading} />
        </motion.section>

      {isLoading ? (
        <p className="status-message" aria-live="polite">
          Sto cercando i distributori più convenienti...
        </p>
      ) : null}
      {error ? (
        <p className="status-message error-message" role="alert">
          {error}
        </p>
      ) : null}
      {navigationError ? (
        <p className="status-message error-message" role="alert">
          {navigationError}
        </p>
      ) : null}
      {!isLoading && !error && emptyState ? (
        <p className="status-message">{emptyState}</p>
      ) : null}

      {results.length > 0 ? (
        <section className="results-section" aria-label="Classifica distributori">
          <h2>Risultati</h2>
          <MobileNavigationAppPicker
            app={navigation.app}
            apps={navigation.apps}
            onChange={navigation.setApp}
          />
          <ol className="results-list">
            {results.map((result, index) => (
              <MobileStationResult
                index={index}
                key={result.station.id}
                result={result}
                winnerAdvantageLiters={winnerAdvantageLiters}
                onOpenNavigation={handleOpenNavigation}
              />
            ))}
          </ol>
        </section>
      ) : null}
      </motion.div>
      <MobileFooter />
    </main>
  )
}
