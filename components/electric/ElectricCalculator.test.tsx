// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { fetchNearbyChargers } from '../../lib/api/rifornioApiClient'
import { getCurrentPosition } from '../../lib/location/getCurrentPosition'
import ElectricCalculator from './ElectricCalculator'

vi.mock('../../lib/api/rifornioApiClient', () => ({
  fetchNearbyChargers: vi.fn(),
  fetchGeocodingResults: vi.fn(),
}))
vi.mock('../../lib/location/getCurrentPosition', () => ({ getCurrentPosition: vi.fn() }))

const winner = {
  id: '41.91000,12.50000',
  latitude: 41.91,
  longitude: 12.5,
  totalPoints: 4,
  availablePoints: 3,
  pricePerKWh: 0.49,
  priceSource: 'pun' as const,
  punPrice: 0.49,
  listPrice: null,
  priceList: null,
  routeDistanceMeters: 1_500,
  kWhPurchased: 40.8,
  travelEnergyKWh: 0.5,
  netEnergyKWh: 40.3,
  details: {
    operator: 'ENEL X WAY ITALIA SRL',
    address: 'Via Roma 1',
    city: 'Roma',
    province: 'Roma',
    isOpen24h: true,
    maxPowerKw: 150,
    connectors: ['CCS2', 'Tipo 2'],
    hasDcCharging: true,
  },
}

describe('ElectricCalculator', () => {
  beforeEach(() => {
    window.localStorage.clear()
    vi.mocked(getCurrentPosition).mockResolvedValue({ latitude: 41.9, longitude: 12.5, accuracy: 10 })
  })

  afterEach(() => {
    cleanup()
    vi.resetAllMocks()
  })

  it('validates consumption before searching', () => {
    render(<ElectricCalculator />)

    fireEvent.click(screen.getByRole('button', { name: 'Trova la colonnina che conviene' }))

    expect(screen.getByRole('alert').textContent).toContain('kWh/100 km')
    expect(fetchNearbyChargers).not.toHaveBeenCalled()
  })

  it('searches with the form values and shows the winner with live availability', async () => {
    vi.mocked(fetchNearbyChargers).mockResolvedValue({
      results: [winner],
      unpriced: [],
      summary: { locationsFound: 12, locationsAvailable: 9, locationsWithPunPrice: 2, locationsWithListPrice: 0 },
    })
    render(<ElectricCalculator />)

    fireEvent.change(screen.getByLabelText('Consumo medio in kWh/100 km'), { target: { value: '17' } })
    fireEvent.change(screen.getByLabelText(/Quanto paghi tu al kWh/), { target: { value: '0,59' } })
    fireEvent.click(screen.getByRole('radio', { name: 'Da 50 kW' }))
    fireEvent.click(screen.getByRole('radio', { name: 'CCS2' }))
    fireEvent.click(screen.getByRole('button', { name: 'Trova la colonnina che conviene' }))

    expect(await screen.findByText('Conviene qui')).toBeTruthy()
    expect(fetchNearbyChargers).toHaveBeenCalledWith({
      latitude: 41.9,
      longitude: 12.5,
      chargeAmount: 20,
      consumptionKWhPer100Km: 17,
      userPricePerKWh: 0.59,
      minPowerKw: 50,
      connector: 'CCS2',
      onlyAvailable: true,
    })
    expect(screen.getByText('Enel X Way Italia')).toBeTruthy()
    expect(screen.getByText('3 liberi su 4')).toBeTruthy()
    expect(screen.getByText(/fino a 150 kW · CCS2, Tipo 2/)).toBeTruthy()
  })

  it('explains where a list price comes from and shows nearer stations without a price', async () => {
    vi.mocked(fetchNearbyChargers).mockResolvedValue({
      results: [
        {
          ...winner,
          pricePerKWh: 0.73,
          priceSource: 'listino',
          punPrice: null,
          listPrice: 0.73,
          priceList: {
            name: 'Enel X Way',
            productName: 'Pay Per Use Basic (app Enel On Your Way)',
            sourceUrl: 'https://www.enel.it/it-it/mobilita-elettrica/tariffe-abbonamenti',
            checkedOn: '2026-12-03',
            note: null,
          },
        },
      ],
      unpriced: [
        {
          id: '41.90100,12.50000',
          latitude: 41.901,
          longitude: 12.5,
          totalPoints: 2,
          availablePoints: 2,
          routeDistanceMeters: 400,
          details: { ...winner.details, operator: 'A2A E.MOBILITY S.R.L.', address: 'Via Milano 3' },
        },
      ],
      summary: { locationsFound: 12, locationsAvailable: 9, locationsWithPunPrice: 0, locationsWithListPrice: 4 },
    })
    render(<ElectricCalculator />)

    fireEvent.change(screen.getByLabelText('Consumo medio in kWh/100 km'), { target: { value: '17' } })
    fireEvent.click(screen.getByRole('button', { name: 'Trova la colonnina che conviene' }))

    expect(await screen.findByText(/Prezzo di listino senza abbonamento di Enel X Way/)).toBeTruthy()
    expect(screen.getByText(/controllato il 3 dicembre 2026/)).toBeTruthy()
    expect(screen.getByRole('link', { name: "sito dell'operatore" }).getAttribute('href')).toBe(
      'https://www.enel.it/it-it/mobilita-elettrica/tariffe-abbonamenti',
    )
    expect(screen.getByText('Più vicine, ma senza prezzo pubblicato')).toBeTruthy()
    expect(screen.getByRole('heading', { name: /^A2a/i })).toBeTruthy()
    expect(screen.getByText(/0,4 km di strada/)).toBeTruthy()
    expect(screen.getByText('2 liberi su 2')).toBeTruthy()
  })

  it('explains when no station has a published price and points to the price field', async () => {
    vi.mocked(fetchNearbyChargers).mockResolvedValue({
      results: [],
      unpriced: [
        {
          id: '41.90100,12.50000',
          latitude: 41.901,
          longitude: 12.5,
          totalPoints: 1,
          availablePoints: 1,
          routeDistanceMeters: 700,
          details: null,
        },
      ],
      summary: { locationsFound: 30, locationsAvailable: 20, locationsWithPunPrice: 0, locationsWithListPrice: 0 },
    })
    render(<ElectricCalculator />)

    fireEvent.change(screen.getByLabelText('Consumo medio in kWh/100 km'), { target: { value: '17' } })
    fireEvent.click(screen.getByRole('button', { name: 'Trova la colonnina che conviene' }))

    await waitFor(() => expect(screen.getByText(/nessuna ha un prezzo pubblicato/)).toBeTruthy())
    expect(screen.getByText('Le più vicine, senza prezzo pubblicato')).toBeTruthy()
    expect(screen.getByText(/0,7 km di strada/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Inserisci il tuo prezzo' }))
    expect(document.activeElement?.id).toBe('ev-user-price')
  })
})
