// Caricamento di MapLibre GL da CDN e tipi minimi usati da Rifornio.
// La libreria non è una dipendenza npm: lo script arriva solo quando serve
// una mappa, così il bundle della pagina resta leggero.

export interface MapLibreLngLat {
  lng: number
  lat: number
}

export interface MapLibreBoundsLike {
  extend: (lngLat: [number, number]) => void
}

export interface MapLibreViewBounds {
  getNorthEast: () => MapLibreLngLat
  getSouthWest: () => MapLibreLngLat
  contains: (lngLat: [number, number]) => boolean
}

export interface MapLibreMarkerLike {
  setLngLat: (lngLat: [number, number]) => MapLibreMarkerLike
  addTo: (map: MapLibreMapLike) => MapLibreMarkerLike
  remove: () => void
  getElement: () => HTMLElement
}

export interface MapLibrePadding {
  top: number
  bottom: number
  left: number
  right: number
}

export interface MapLibreGeoJsonSourceLike {
  setData: (data: unknown) => void
}

export interface MapLibreMapLike {
  addControl: (control: unknown, position?: string) => void
  fitBounds: (
    bounds: MapLibreBoundsLike,
    options?: {
      padding?: number | MapLibrePadding
      maxZoom?: number
      duration?: number
    },
  ) => void
  addSource: (id: string, source: unknown) => void
  getSource: (id: string) => MapLibreGeoJsonSourceLike | undefined
  addLayer: (layer: unknown) => void
  getLayer: (id: string) => unknown
  removeLayer: (id: string) => void
  removeSource: (id: string) => void
  flyTo: (options: {
    center: [number, number]
    zoom?: number
    duration?: number
  }) => void
  easeTo: (options: {
    center?: [number, number]
    zoom?: number
    offset?: [number, number]
    duration?: number
  }) => void
  getCenter: () => MapLibreLngLat
  getZoom: () => number
  isMoving: () => boolean
  getStyle: () => { layers?: { id: string; type: string; layout?: Record<string, unknown> }[] } | undefined
  setLayoutProperty: (layerId: string, name: string, value: unknown) => void
  getBounds: () => MapLibreViewBounds
  on: (event: string, callback: () => void) => void
  remove: () => void
  resize: () => void
}

export interface MapLibreGlobal {
  Map: new (options: {
    container: HTMLElement
    style: string
    center: [number, number]
    zoom: number
    attributionControl?: boolean | { compact?: boolean }
    cooperativeGestures?: boolean
    locale?: Record<string, string>
  }) => MapLibreMapLike
  NavigationControl: new (options?: {
    showCompass?: boolean
  }) => unknown
  Marker: new (options?: {
    element?: HTMLElement
    anchor?: string
  }) => MapLibreMarkerLike
  LngLatBounds: new () => MapLibreBoundsLike
}

declare global {
  interface Window {
    maplibregl?: MapLibreGlobal
  }
}

// Versione esatta con hash SRI: se unpkg servisse un file diverso, il browser
// lo rifiuta e la mappa non si carica invece di eseguire codice altrui.
// 5.24.1 corregge CVE-2026-85061 (XSS nelle attribuzioni, GHSA-jrc7-96c5-q579).
// Aggiornando la versione ricalcola gli hash:
//   curl -sSL <url> | openssl dgst -sha384 -binary | openssl base64 -A
const MAPLIBRE_VERSION = '5.24.1'
const MAPLIBRE_CSS_URL = `https://unpkg.com/maplibre-gl@${MAPLIBRE_VERSION}/dist/maplibre-gl.css`
const MAPLIBRE_CSS_INTEGRITY =
  'sha384-uTttxo/aOKbdE5RlD/SPzSDoDmNvGlUYPjONi2MN/b7c9HPSvW07OIuyP7uL6jxK'
const MAPLIBRE_JS_URL = `https://unpkg.com/maplibre-gl@${MAPLIBRE_VERSION}/dist/maplibre-gl.js`
const MAPLIBRE_JS_INTEGRITY =
  'sha384-nXMl9YiLoSG5KBPTFgvxVuIqQQcqIvo0bFrvoEaGJC6r7IibIzF1S36Zbf/sKBtL'
export const OPENFREEMAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty'

// Testi dell'interfaccia MapLibre in italiano (di default sono in inglese).
export const MAPLIBRE_LOCALE_IT: Record<string, string> = {
  'AttributionControl.ToggleAttribution': 'Mostra o nascondi attribuzioni',
  'AttributionControl.MapFeedback': 'Segnala un problema della mappa',
  'CooperativeGesturesHandler.WindowsHelpText':
    'Usa Ctrl + rotellina per ingrandire la mappa',
  'CooperativeGesturesHandler.MacHelpText':
    'Usa ⌘ + rotellina per ingrandire la mappa',
  'CooperativeGesturesHandler.MobileHelpText':
    'Usa due dita per spostare la mappa',
  'Map.Title': 'Mappa',
  'Marker.Title': 'Indicatore sulla mappa',
  'NavigationControl.ResetBearing': 'Ripristina orientamento a nord',
  'NavigationControl.ZoomIn': 'Ingrandisci',
  'NavigationControl.ZoomOut': 'Riduci',
  'Popup.Close': 'Chiudi',
}

let mapLibreLoaderPromise: Promise<MapLibreGlobal | null> | null = null

export function loadMapLibre(): Promise<MapLibreGlobal | null> {
  if (typeof window === 'undefined') {
    return Promise.resolve(null)
  }

  if (window.maplibregl) {
    return Promise.resolve(window.maplibregl)
  }

  if (mapLibreLoaderPromise) {
    return mapLibreLoaderPromise
  }

  mapLibreLoaderPromise = new Promise((resolve) => {
    if (!document.querySelector(`link[href="${MAPLIBRE_CSS_URL}"]`)) {
      const link = document.createElement('link')
      link.rel = 'stylesheet'
      link.href = MAPLIBRE_CSS_URL
      link.integrity = MAPLIBRE_CSS_INTEGRITY
      link.crossOrigin = 'anonymous'
      document.head.appendChild(link)
    }

    const existingScript = document.querySelector<HTMLScriptElement>(
      `script[src="${MAPLIBRE_JS_URL}"]`,
    )
    if (existingScript) {
      existingScript.addEventListener('load', () =>
        resolve(window.maplibregl ?? null),
      )
      existingScript.addEventListener('error', () => resolve(null))
      return
    }

    const script = document.createElement('script')
    script.src = MAPLIBRE_JS_URL
    script.integrity = MAPLIBRE_JS_INTEGRITY
    script.crossOrigin = 'anonymous'
    script.async = true
    script.onload = () => resolve(window.maplibregl ?? null)
    script.onerror = () => resolve(null)
    document.head.appendChild(script)
  })

  return mapLibreLoaderPromise
}

/**
 * Lo stile OpenFreeMap mostra i nomi in inglese ("Turin", "Italy"): dove la
 * mappa ha il nome italiano usiamo quello, altrimenti il nome locale.
 * Tocca solo le etichette che mostrano un nome (non numeri civici o sigle
 * delle strade). Da chiamare dopo l'evento "load".
 */
export function applyItalianLabels(map: MapLibreMapLike) {
  try {
    for (const layer of map.getStyle()?.layers ?? []) {
      const textField = layer.layout?.['text-field']
      if (layer.type !== 'symbol' || !textField) continue
      if (!JSON.stringify(textField).includes('name')) continue
      map.setLayoutProperty(layer.id, 'text-field', [
        'coalesce',
        ['get', 'name:it'],
        ['get', 'name'],
      ])
    }
  } catch {
    // Etichette originali se lo stile non è come previsto.
  }
}

/**
 * Elemento da consegnare a `new Marker({ element })`.
 *
 * MapLibre posiziona il marker scrivendo `transform: translate(...)` proprio
 * su questo elemento a ogni movimento della mappa. Scale, transizioni e
 * z-index visivi vanno quindi sul figlio: se finiscono sull'elemento del
 * marker, MapLibre li sovrascrive oppure (con una `transition` sul
 * transform) il cartello insegue la mappa in ritardo invece di restare
 * agganciato al distributore.
 */
export function createMarkerHost(content: HTMLElement): HTMLDivElement {
  const host = document.createElement('div')
  host.className = 'rifornio-marker-host'
  host.appendChild(content)
  return host
}

function rectsOverlap(first: DOMRect, second: DOMRect, gap = 2): boolean {
  return !(
    first.right + gap <= second.left ||
    second.right + gap <= first.left ||
    first.bottom + gap <= second.top ||
    second.bottom + gap <= first.top
  )
}

/**
 * Riduce a forma compatta (`data-compact`) i cartelli che si sovrappongono a
 * uno già piazzato. `orderedElements` va dal più importante al meno: chi
 * viene prima resta leggibile.
 */
export function applyMarkerCollisions(orderedElements: HTMLElement[]) {
  for (const element of orderedElements) {
    element.removeAttribute('data-compact')
  }

  const placed: DOMRect[] = []

  for (const element of orderedElements) {
    const rect = element.getBoundingClientRect()
    if (rect.width === 0 && rect.height === 0) continue

    if (placed.some((other) => rectsOverlap(rect, other))) {
      element.setAttribute('data-compact', 'true')
      placed.push(element.getBoundingClientRect())
    } else {
      placed.push(rect)
    }
  }
}
