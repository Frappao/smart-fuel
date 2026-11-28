'use client'

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react'

import type { SupportedFuelType } from '../../lib/fuels/supportedFuelTypes'

/** Contenitore a tutta larghezza della homepage per la vista risultati "vicino a me". */
export const NEARBY_RESULTS_SLOT_ID = 'nearby-results-slot'

export interface MapCoordinates {
  latitude: number
  longitude: number
}

export interface MapStationItem {
  id: number
  rank: number
  displayName: string
  brand: string | null
  address: string | null
  city: string | null
  latitude: number
  longitude: number
  fuelPrice: number
  netFuelLiters: number
  travelDistanceKm: number
  travelFuelLiters: number
  navigationHref: string | null
  navigationLabel: string
  distanceSummary: string
}

export interface ResultsMapData {
  mode: 'nearby' | 'trip'
  fuelType: string
  isSelf: boolean
  origin: MapCoordinates | null
  destination?: MapCoordinates | null
  stations: MapStationItem[]
}

/** Carburante e servizio scelti nel form: la mappa prezzi li segue. */
export interface FuelSelection {
  fuelType: SupportedFuelType
  isSelf: boolean
}

interface ResultsMapContextValue {
  mapData: ResultsMapData | null
  setMapData: (data: ResultsMapData | null) => void
  selectedStationId: number | null
  setSelectedStationId: (stationId: number | null) => void
  fuelSelection: FuelSelection
  setFuelSelection: (selection: FuelSelection) => void
}

const ResultsMapContext = createContext<ResultsMapContextValue | null>(null)

export function useResultsMap() {
  return useContext(ResultsMapContext)
}

export function ResultsMapProvider({ children }: { children: ReactNode }) {
  const [mapData, setMapDataState] = useState<ResultsMapData | null>(null)
  const [selectedStationId, setSelectedStationId] = useState<number | null>(
    null,
  )

  const [fuelSelection, setFuelSelectionState] = useState<FuelSelection>({
    fuelType: 'Benzina',
    isSelf: true,
  })

  const setFuelSelection = useCallback((next: FuelSelection) => {
    setFuelSelectionState((current) =>
      current.fuelType === next.fuelType && current.isSelf === next.isSelf
        ? current
        : next,
    )
  }, [])

  const setMapData = useCallback((nextData: ResultsMapData | null) => {
    setMapDataState(nextData)
    setSelectedStationId(nextData?.stations[0]?.id ?? null)
  }, [])

  const value = useMemo<ResultsMapContextValue>(
    () => ({
      mapData,
      setMapData,
      selectedStationId,
      setSelectedStationId,
      fuelSelection,
      setFuelSelection,
    }),
    [mapData, setMapData, selectedStationId, fuelSelection, setFuelSelection],
  )

  return (
    <ResultsMapContext.Provider value={value}>
      {children}
    </ResultsMapContext.Provider>
  )
}
