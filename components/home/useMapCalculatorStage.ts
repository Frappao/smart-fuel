'use client'

import { useReducedMotion, type Transition, type Variants } from 'motion/react'
import { useCallback, useState } from 'react'

/**
 * Fasi dello schermo "mappa a tutto schermo ↔ calcolatore" (homepage mobile
 * del sito e app Android). "leaving-*" è l'animazione d'uscita: la vista
 * corrente se ne va, poi entra l'altra.
 */
export type StagePhase = 'map' | 'leaving-map' | 'calculator' | 'leaving-calculator'

const enterSpring = { type: 'spring', stiffness: 260, damping: 30, mass: 0.9 } as const
const exitEase = { duration: 0.18, ease: [0.4, 0, 1, 1] } as const

export function useMapCalculatorStage(initialPhase: StagePhase = 'map') {
  const reduceMotion = useReducedMotion()
  const [phase, setPhase] = useState<StagePhase>(initialPhase)
  const mode: 'map' | 'calculator' =
    phase === 'map' || phase === 'leaving-map' ? 'map' : 'calculator'

  const openCalculator = useCallback(() => {
    setPhase((current) => (current === 'map' ? 'leaving-map' : current))
  }, [])

  const openMap = useCallback(() => {
    setPhase((current) => (current === 'calculator' ? 'leaving-calculator' : current))
  }, [])

  /** Animazione della mappa: si allontana uscendo, torna con una molla. */
  const mapMotion: {
    animate: { opacity: number; scale: number }
    transition: Transition
    onAnimationComplete: () => void
  } = {
    animate:
      phase === 'leaving-map'
        ? { opacity: 0, scale: reduceMotion ? 1 : 0.96 }
        : { opacity: 1, scale: 1 },
    transition:
      phase === 'leaving-map' ? (reduceMotion ? { duration: 0 } : exitEase) : enterSpring,
    onAnimationComplete: () => {
      if (phase === 'leaving-map') setPhase('calculator')
    },
  }

  /** Il calcolatore entra dal basso, i figli (itemVariants) a cascata. */
  const calculatorVariants: Variants = reduceMotion
    ? { shown: { opacity: 1, y: 0 }, hidden: { opacity: 0, y: 0, transition: { duration: 0 } } }
    : {
        shown: { opacity: 1, y: 0, transition: { ...enterSpring, staggerChildren: 0.07 } },
        hidden: { opacity: 0, y: 28, transition: exitEase },
      }

  const itemVariants: Variants = reduceMotion
    ? { shown: { opacity: 1, y: 0 }, hidden: { opacity: 1, y: 0 } }
    : {
        shown: { opacity: 1, y: 0, transition: enterSpring },
        hidden: { opacity: 0, y: 20, transition: exitEase },
      }

  const onCalculatorAnimationComplete = (definition: unknown) => {
    if (definition === 'hidden' && phase === 'leaving-calculator') setPhase('map')
  }

  return {
    phase,
    setPhase,
    mode,
    openCalculator,
    openMap,
    mapMotion,
    calculatorVariants,
    itemVariants,
    onCalculatorAnimationComplete,
  }
}
