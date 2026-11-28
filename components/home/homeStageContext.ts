'use client'

import { createContext, useContext } from 'react'

/**
 * Homepage su mobile: mappa a tutto schermo oppure calcolatore. Chi sta
 * dentro (per esempio la scheda di un distributore sulla mappa) può aprire
 * il calcolatore con la stessa animazione del bottone principale.
 */
export interface HomeStageValue {
  openCalculator: () => void
}

export const HomeStageContext = createContext<HomeStageValue | null>(null)

export function useHomeStage(): HomeStageValue | null {
  return useContext(HomeStageContext)
}
