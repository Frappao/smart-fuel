'use client'

import { motion } from 'motion/react'
import {
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react'

import { WebPriceExploreMap } from '../map/PriceExploreMapCard'
import { useIsDesktop } from '../map/useIsDesktop'
import { HomeStageContext } from './homeStageContext'
import { useMapCalculatorStage } from './useMapCalculatorStage'

// Quanto il pannello in basso copre la mappa (bordo arrotondato).
const SHEET_OVERLAP_PX = 28

function subscribeToNothing() {
  return () => {}
}

function getIsSharedLink(): boolean {
  return new URLSearchParams(window.location.search).get('condividi') === '1'
}

function MapIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 4 3 6.5v13L9 17l6 2.5 6-2.5V4l-6 2.5z" />
      <path d="M9 4v13M15 6.5v13" />
    </svg>
  )
}

function GaugeIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4.5 17a8.5 8.5 0 1 1 15 0" />
      <path d="m12 13 4-4.5" />
      <circle cx="12" cy="13" r="1.4" fill="currentColor" stroke="none" />
    </svg>
  )
}

/**
 * Homepage su mobile: prima la mappa dei prezzi a tutto schermo con un
 * pannello in basso e il bottone per il calcolo; il bottone porta il
 * calcolatore al posto della mappa. Su desktop non cambia nulla: titolo e
 * calcolatore restano nella colonna sinistra, la mappa in quella destra.
 */
export default function HomeMobileStage({
  sheet,
  hero,
  calculator,
}: {
  /** Testi del pannello sotto la mappa (titolo, data prezzi). */
  sheet: ReactNode
  hero: ReactNode
  calculator: ReactNode
}) {
  const isDesktop = useIsDesktop()
  const {
    phase,
    setPhase,
    mode,
    openCalculator,
    openMap,
    mapMotion,
    calculatorVariants,
    itemVariants,
    onCalculatorAnimationComplete,
  } = useMapCalculatorStage()

  // Chi arriva da un link condiviso vuole il consiglio e il calcolatore.
  const isSharedLink = useSyncExternalStore(subscribeToNothing, getIsSharedLink, () => false)
  const [hasAppliedSharedLink, setHasAppliedSharedLink] = useState(false)
  if (isSharedLink && !hasAppliedSharedLink) {
    setHasAppliedSharedLink(true)
    setPhase('calculator')
  }

  // Ogni vista parte dall'alto. Il risultato del calcolo resta nascosto
  // mentre guardi la mappa (vedi globals.css).
  useEffect(() => {
    document.documentElement.dataset.homeMode = mode
    if (phase === 'map' || phase === 'calculator') window.scrollTo({ top: 0 })
    return () => {
      delete document.documentElement.dataset.homeMode
    }
  }, [mode, phase])

  const stageContext = useMemo(() => ({ openCalculator }), [openCalculator])

  // Su desktop (e prima di saperlo) il calcolatore è sempre visibile.
  const calculatorState =
    isDesktop !== false || phase === 'calculator' ? 'shown' : 'hidden'

  return (
    <HomeStageContext.Provider value={stageContext}>
      <motion.section
        aria-label="Mappa dei prezzi dei distributori"
        className={`-mx-4 -mt-5 flex h-[calc(100svh-6rem)] min-h-[520px] origin-top flex-col sm:-mx-6 sm:-mt-10 md:h-[calc(100svh-5rem)] lg:hidden ${
          mode === 'map' ? '' : 'hidden'
        }`}
        initial={false}
        {...mapMotion}
      >
        <div className="relative min-h-0 flex-1 bg-zinc-900">
          {isDesktop === false ? <WebPriceExploreMap bottomInset={SHEET_OVERLAP_PX} /> : null}
        </div>

        <div
          className="home-sheet-in relative z-10 rounded-t-[28px] border-t border-zinc-800/80 bg-zinc-950 px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-[0_-12px_32px_rgba(0,0,0,0.45)]"
          style={{ marginTop: -SHEET_OVERLAP_PX }}
        >
          <span aria-hidden="true" className="mx-auto mb-4 block h-1 w-10 rounded-full bg-zinc-700" />
          {sheet}
          <button
            type="button"
            onClick={openCalculator}
            className="mt-4 flex min-h-14 w-full items-center justify-center gap-2.5 rounded-2xl bg-emerald-500 px-5 text-base font-bold text-zinc-950 shadow-lg shadow-emerald-500/25 transition-transform duration-150 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300"
          >
            <GaugeIcon />
            Calcola dove conviene
          </button>
        </div>
      </motion.section>

      <motion.div
        className={`w-full flex-col gap-5 sm:gap-8 lg:flex ${mode === 'calculator' ? 'flex' : 'hidden'}`}
        variants={calculatorVariants}
        initial={false}
        animate={calculatorState}
        onAnimationComplete={onCalculatorAnimationComplete}
      >
        <motion.div variants={itemVariants} className="lg:hidden">
          <button
            type="button"
            onClick={openMap}
            className="inline-flex min-h-10 items-center gap-2 rounded-full border border-zinc-800 bg-zinc-900 px-4 text-sm font-semibold text-zinc-200 transition hover:border-zinc-700 hover:text-white active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
          >
            <MapIcon />
            Mappa prezzi
          </button>
        </motion.div>
        <motion.div variants={itemVariants}>{hero}</motion.div>
        <motion.div variants={itemVariants} className="flex min-w-0 flex-col gap-5 sm:gap-8">
          {calculator}
        </motion.div>
      </motion.div>
    </HomeStageContext.Provider>
  )
}
