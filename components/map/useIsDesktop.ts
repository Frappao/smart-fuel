'use client'

import { useSyncExternalStore } from 'react'

const desktopQuery = '(min-width: 1024px)'

function subscribeToDesktop(onChange: () => void) {
  if (typeof window.matchMedia !== 'function') return () => {}
  const media = window.matchMedia(desktopQuery)
  media.addEventListener('change', onChange)
  return () => media.removeEventListener('change', onChange)
}

function getIsDesktop(): boolean | null {
  return typeof window.matchMedia === 'function'
    ? window.matchMedia(desktopQuery).matches
    : null
}

/**
 * Layout desktop (lg di Tailwind)? null sul server e finché il browser non
 * risponde: chi usa il valore deve trattare null come "non so ancora".
 */
export function useIsDesktop(): boolean | null {
  return useSyncExternalStore(subscribeToDesktop, getIsDesktop, () => null)
}
