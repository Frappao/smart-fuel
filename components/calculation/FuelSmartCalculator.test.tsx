// @vitest-environment jsdom

import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { VEHICLE_USAGE_COST_EUROS_PER_KM } from '../../lib/calculation/vehicleUsageCost'
import type { SupportedFuelType } from '../../lib/fuels/supportedFuelTypes'
import { getCurrentPosition } from '../../lib/location/getCurrentPosition'
import { resetNavigationAppCache } from '../navigation/useNavigationApp'
import FuelSmartCalculator from './FuelSmartCalculator'

vi.mock('../../lib/location/getCurrentPosition', () => ({
  getCurrentPosition: vi.fn(),
}))

const fetchMock = vi.fn()

function arrangeApiResponse(body: unknown, ok = true) {
  fetchMock.mockResolvedValueOnce({
    ok,
    json: vi.fn().mockResolvedValue(body),
  } as unknown as Response)
}

function submitForm(
  fuelType: SupportedFuelType = 'Benzina',
  isSelf = true,
) {
  fireEvent.click(screen.getByRole('radio', { name: fuelType }))
  fireEvent.click(screen.getByRole('radio', { name: isSelf ? 'Self' : 'Servito' }))
  fireEvent.change(
    screen.getByRole('spinbutton', {
      name: 'Importo rifornimento in euro',
    }),
    { target: { value: '50' } },
  )
  fireEvent.change(
    screen.getByRole('spinbutton', {
      name: 'Consumo medio auto in L/100 km',
    }),
    { target: { value: '10' } },
  )
  fireEvent.click(screen.getByRole('button', { name: 'Calcola convenienza' }))
}

function findWinnerHeading(name: string) {
  return screen.findByRole('heading', { level: 3, name })
}

interface RankingScenarioStation {
  id: number
  name: string
  netFuelLiters: number
  routeDistanceMeters: number
}

function arrangeRankingScenario(stations: RankingScenarioStation[]) {
  arrangeApiResponse({
    stations: stations.map(
      ({ id, name, netFuelLiters, routeDistanceMeters }) => {
        const travelDistanceKm = (routeDistanceMeters / 1_000) * 2
        const travelFuelLiters = (travelDistanceKm * 10) / 100

        return {
          id,
          name,
          brand: `Brand ${id}`,
          address: `Via ${id}`,
          city: 'Milano',
          latitude: 45.46 + id / 1_000,
          longitude: 9.19 + id / 1_000,
          distanceMeters: routeDistanceMeters,
          // Prezzo che dà esattamente netFuelLiters, usura dell'auto compresa.
          fuelPrice:
            (50 - travelDistanceKm * VEHICLE_USAGE_COST_EUROS_PER_KM) /
            (netFuelLiters + travelFuelLiters),
          communicatedAt: null,
        }
      },
    ),
  })
  arrangeApiResponse({
    routes: stations.map(({ routeDistanceMeters }, destinationIndex) => ({
      destinationIndex,
      distanceMeters: routeDistanceMeters,
      durationSeconds: 300,
    })),
  })
}

describe('FuelSmartCalculator', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.stubGlobal('fetch', fetchMock)
    vi.mocked(getCurrentPosition).mockResolvedValue({
      latitude: 45.4642,
      longitude: 9.19,
      accuracy: 20,
    })
  })

  afterEach(() => {
    cleanup()
    window.localStorage.clear()
    resetNavigationAppCache()
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('shows a clear loading message while calculating', () => {
    vi.mocked(getCurrentPosition).mockReturnValue(new Promise(() => {}))
    render(<FuelSmartCalculator />)

    submitForm()

    expect(
      screen.getByText('Sto cercando i distributori più convenienti...'),
    ).toBeTruthy()
  })

  it('blocks concurrent submissions and restores the form after an error', async () => {
    let rejectPosition!: (reason: Error) => void
    vi.mocked(getCurrentPosition).mockReturnValueOnce(new Promise((_, reject) => {
      rejectPosition = reject
    }))
    render(<FuelSmartCalculator />)
    const form = screen.getByRole('button', { name: 'Calcola convenienza' }).closest('form')!
    act(() => {
      submitForm()
      fireEvent.submit(form)
    })
    expect(getCurrentPosition).toHaveBeenCalledOnce()
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Calcolo in corso…' }).disabled).toBe(true)
    for (const control of form.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLButtonElement>('input, select, button')) {
      expect(control.disabled).toBe(true)
    }
    fireEvent.submit(form)
    expect(getCurrentPosition).toHaveBeenCalledOnce()
    await act(async () => { rejectPosition(new Error('Posizione non disponibile')) })
    expect(screen.getByRole('alert').textContent).toContain('Posizione non disponibile')
    for (const control of form.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLButtonElement>('input, select, button')) {
      expect(control.disabled).toBe(false)
    }
    expect(screen.getByLabelText<HTMLInputElement>('Importo rifornimento in euro').value).toBe('50')
    arrangeApiResponse({ stations: [] })
    fireEvent.click(screen.getByRole('button', { name: 'Calcola convenienza' }))
    await screen.findByRole('button', { name: 'Calcola convenienza' })
    expect(getCurrentPosition).toHaveBeenCalledTimes(2)
    expect(fetchMock).toHaveBeenCalledOnce()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('submits the form and ranks priced stations by net fuel liters', async () => {
    vi.stubEnv('NEXT_PUBLIC_ADS_ENABLED', 'true')
    arrangeApiResponse({
      stations: [
        {
          id: 1,
          name: 'Near Expensive',
          brand: 'Brand A',
          address: 'Via A',
          city: 'Milano',
          latitude: 45.47,
          longitude: 9.18,
          distanceMeters: 14_000,
          fuelPrice: 1.6,
          communicatedAt: '2026-08-18T08:42:00+00:00',
        },
        {
          id: 2,
          name: 'Cheap Fuel',
          brand: 'Brand B',
          address: 'Via B',
          city: 'Milano',
          latitude: 45.45,
          longitude: 9.21,
          distanceMeters: 100,
          fuelPrice: 1.5,
          communicatedAt: null,
        },
        {
          id: 3,
          name: 'Middle Station',
          brand: 'Brand C',
          address: 'Via C',
          city: 'Milano',
          latitude: 45.46,
          longitude: 9.22,
          distanceMeters: 50,
          fuelPrice: 1.4,
        },
        {
          id: 4,
          name: 'No Price',
          brand: 'Brand D',
          address: 'Via D',
          city: 'Milano',
          latitude: 45.465,
          longitude: 9.195,
          distanceMeters: 100,
          fuelPrice: null,
        },
        {
          id: 5,
          name: 'Invalid Coordinates',
          brand: 'Brand E',
          address: 'Via E',
          city: 'Milano',
          latitude: 95,
          longitude: 9.2,
          distanceMeters: 10,
          fuelPrice: 1,
        },
      ],
    })
    arrangeApiResponse({
      routes: [
        {
          destinationIndex: 1,
          distanceMeters: 20_000,
          durationSeconds: 900,
        },
        {
          destinationIndex: 0,
          distanceMeters: 1_000,
          durationSeconds: 300,
        },
        {
          destinationIndex: 99,
          distanceMeters: 500,
          durationSeconds: 60,
        },
        {
          destinationIndex: 2,
          distanceMeters: 'invalid',
          durationSeconds: 60,
        },
      ],
    })
    render(<FuelSmartCalculator />)

    submitForm()

    expect(await findWinnerHeading('Near Expensive')).toBeTruthy()
    expect(getCurrentPosition).toHaveBeenCalledOnce()
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      '/api/nearby-stations?lat=45.4642&lng=9.19&radius=15000&limit=20&fuelType=Benzina&isSelf=true&refuelAmount=50&consumption=10',
    )
    expect(fetchMock.mock.calls[1]?.[0]).toBe('/api/route-matrix')

    const routeMatrixRequest = fetchMock.mock.calls[1]?.[1] as RequestInit

    expect(routeMatrixRequest.method).toBe('POST')
    expect(JSON.parse(routeMatrixRequest.body as string)).toEqual({
      origin: { latitude: 45.4642, longitude: 9.19 },
      destinations: [
        { latitude: 45.47, longitude: 9.18 },
        { latitude: 45.45, longitude: 9.21 },
        { latitude: 45.46, longitude: 9.22 },
      ],
    })
    // Il vincente è l'unica scheda in primo piano, senza numero di posizione;
    // le alternative restano consultabili in un elenco richiudibile.

    const firstResult = screen.getByRole('article', {
      name: 'Distributore più conveniente',
    })
    const secondResult = screen.getByText('2. Cheap Fuel').closest('li')
    const bannerAdSlots = screen.getAllByLabelText(
      'Banner pubblicitario 300x250',
    )
    const bannerAdSlot = bannerAdSlots[0]
    const form = screen
      .getByRole('button', { name: 'Calcola convenienza' })
      .closest('form')
    const remainingResultsList = screen.getByRole('list', {
      name: 'Altri distributori in classifica',
    })
    const resultsSection = screen.getByRole('region', {
      name: 'Risultato della ricerca',
    })

    expect(
      within(resultsSection)
        .getAllByRole('heading', { level: 3 })
        .map((heading) => heading.textContent),
    ).toEqual([
      'Near Expensive',
      '2. Cheap Fuel',
    ])
    expect(bannerAdSlots).toHaveLength(1)
    expect(bannerAdSlot.nextElementSibling).toBe(form)
    expect(firstResult.contains(remainingResultsList)).toBe(true)
    expect(remainingResultsList.closest('details')?.open).toBe(false)
    expect(secondResult?.closest('ol')).toBe(remainingResultsList)
    // La condivisione viene dopo la vista risultati, non dentro la card vincente.
    expect(resultsSection.lastElementChild).toBe(
      screen.getByLabelText('Condividi questo risultato'),
    )
    expect(
      firstResult.querySelector('[aria-label="Condividi questo risultato"]'),
    ).toBeNull()
    expect(firstResult.textContent).toContain('Conviene qui')
    expect(
      screen.getByLabelText(
        'Mappa con il percorso stradale verso il distributore più conveniente',
      ),
    ).toBeTruthy()
    expect(firstResult.textContent).toContain(
      'Distanza stradale stimata A/R: 2,0 km',
    )
    expect(firstResult.textContent).toContain(
      'Prezzo comunicato: 18/08/2026, 08:42',
    )
    expect(firstResult.textContent).toContain(
      'Litri stimati consumati per il viaggio: 0,20 L',
    )
    expect(firstResult.textContent).toContain(
      'Litri netti (carburante meno viaggio e usura): 30,94 L',
    )
    expect(secondResult?.textContent).toContain(
      'Distanza stradale stimata A/R: 40,0 km',
    )
    expect(secondResult?.textContent).toContain(
      'Data prezzo non disponibile',
    )
    expect(secondResult?.textContent).toContain(
      'Litri netti (carburante meno viaggio e usura): 27,07 L',
    )
    expect(
      screen.getByText(
        /^Hai circa 3,87 L netti in più rispetto al secondo classificato \(≈ 6,19\s€ di carburante\)\.$/,
      ),
    ).toBeTruthy()
    const winnerNavigationLink = screen.getByRole('link', {
      name: 'Portami qui',
    })
    const navigationLinks = [
      winnerNavigationLink,
      ...screen.getAllByRole('link', { name: 'Apri nel navigatore' }),
    ]
    const winnerNavigationUrl = new URL(
      winnerNavigationLink.getAttribute('href') ?? '',
    )

    expect(navigationLinks).toHaveLength(2)
    expect(winnerNavigationUrl.origin).toBe('https://www.google.com')
    expect(winnerNavigationUrl.pathname).toBe('/maps/dir/')
    expect(winnerNavigationUrl.searchParams.get('destination')).toBe(
      '45.47,9.18',
    )
    expect(winnerNavigationUrl.searchParams.get('api')).toBe('1')
    expect(winnerNavigationUrl.searchParams.get('travelmode')).toBe('driving')
    expect(winnerNavigationUrl.searchParams.get('dir_action')).toBe('navigate')
    expect(navigationLinks[0].getAttribute('target')).toBe('_blank')
    expect(navigationLinks[0].getAttribute('rel')).toBe('noopener noreferrer')
    expect(screen.queryByText(/Middle Station/)).toBeNull()
    expect(screen.queryByText(/No Price/)).toBeNull()
    expect(screen.queryByText(/Invalid Coordinates/)).toBeNull()
  })

  it('requests the real road route to the winner only after ranking', async () => {
    arrangeRankingScenario([
      { id: 1, name: 'Winner Station', netFuelLiters: 30, routeDistanceMeters: 1_000 },
      { id: 2, name: 'Second Station', netFuelLiters: 29, routeDistanceMeters: 2_000 },
    ])
    // Il percorso non arriva: la vista resta utilizzabile, senza linea.
    arrangeApiResponse({ error: 'Unable to retrieve the route path.' }, false)
    render(<FuelSmartCalculator />)

    submitForm()

    expect(await findWinnerHeading('Winner Station')).toBeTruthy()
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3))
    expect(fetchMock.mock.calls[2]?.[0]).toBe('/api/route-path')
    expect(
      JSON.parse((fetchMock.mock.calls[2]?.[1] as RequestInit).body as string),
    ).toEqual({
      origin: { latitude: 45.4642, longitude: 9.19 },
      destination: { latitude: 45.46 + 1 / 1_000, longitude: 9.19 + 1 / 1_000 },
    })
    expect(screen.getByRole('link', { name: 'Portami qui' })).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('keeps net fuel liters as the primary ranking criterion', async () => {
    arrangeRankingScenario([
      {
        id: 1,
        name: 'Far Better Station',
        netFuelLiters: 20.02,
        routeDistanceMeters: 8_000,
      },
      {
        id: 2,
        name: 'Near Worse Station',
        netFuelLiters: 20,
        routeDistanceMeters: 3_000,
      },
    ])
    render(<FuelSmartCalculator />)

    submitForm()

    expect(await findWinnerHeading('Far Better Station')).toBeTruthy()
    expect(screen.getByText('2. Near Worse Station')).toBeTruthy()
  })

  it('uses the shorter travel distance when displayed net liters are tied', async () => {
    arrangeRankingScenario([
      {
        id: 1,
        name: 'Far Tied Station',
        netFuelLiters: 20.004,
        routeDistanceMeters: 8_000,
      },
      {
        id: 2,
        name: 'Near Tied Station',
        netFuelLiters: 20.004,
        routeDistanceMeters: 3_000,
      },
    ])
    render(<FuelSmartCalculator />)

    submitForm()

    expect(await findWinnerHeading('Near Tied Station')).toBeTruthy()
    expect(screen.getByText('2. Far Tied Station')).toBeTruthy()
  })

  it('does not rank or describe a microscopic rounded-away advantage as the winner', async () => {
    arrangeRankingScenario([
      {
        id: 1,
        name: 'Far Microscopic Advantage',
        netFuelLiters: 20.004,
        routeDistanceMeters: 8_000,
      },
      {
        id: 2,
        name: 'Near Equivalent Station',
        netFuelLiters: 20.001,
        routeDistanceMeters: 3_000,
      },
    ])
    render(<FuelSmartCalculator />)

    submitForm()

    expect(
      await findWinnerHeading('Near Equivalent Station'),
    ).toBeTruthy()
    expect(screen.getByText('2. Far Microscopic Advantage')).toBeTruthy()
    expect(
      screen.queryByText(/netti in più rispetto al secondo classificato/),
    ).toBeNull()
  })

  it('recommends the near station when the cheaper one does not repay the wear of the extra road', async () => {
    // 50 €, 10 L/100 km: il lontano dà 0,22 L di carburante in più ma ha
    // 9 km A/R in più, cioè ≈ 0,76 € di gomme e manutenzione.
    arrangeApiResponse({
      stations: [
        { id: 1, name: 'Near Station', brand: null, address: null, city: 'Saronno', latitude: 45.62, longitude: 9.03, distanceMeters: 500, fuelPrice: 1.8, communicatedAt: null },
        { id: 2, name: 'Far Cheap Station', brand: null, address: null, city: 'Mariano', latitude: 45.69, longitude: 9.17, distanceMeters: 5_000, fuelPrice: 1.73, communicatedAt: null },
      ],
    })
    arrangeApiResponse({
      routes: [
        { destinationIndex: 0, distanceMeters: 500, durationSeconds: 60 },
        { destinationIndex: 1, distanceMeters: 5_000, durationSeconds: 600 },
      ],
    })
    render(<FuelSmartCalculator />)

    submitForm()

    expect(await findWinnerHeading('Near Station')).toBeTruthy()
    expect(
      screen.getByText(
        /^Far Cheap Station costa meno al litro e ti darebbe 0,22 L di carburante in più, ma è 9,0 km più lontano \(andata e ritorno\): gomme e manutenzione costano circa 0,76\s€\. Per questo non te lo consigliamo\.$/,
      ),
    ).toBeTruthy()
  })

  it('shows a readable API error', async () => {
    arrangeApiResponse({ error: 'Internal error' }, false)
    render(<FuelSmartCalculator />)

    submitForm()

    const alert = await screen.findByRole('alert')

    expect(alert.textContent).toBe(
      'Non riesco a cercare i distributori in questo momento. Riprova tra poco.',
    )
  })

  it('shows a route matrix error without falling back to PostGIS', async () => {
    arrangeApiResponse({
      stations: [
        {
          id: 1,
          name: 'PostGIS Candidate',
          brand: 'Brand A',
          address: 'Via A',
          city: 'Milano',
          latitude: 45.47,
          longitude: 9.18,
          distanceMeters: 100,
          fuelPrice: 1.5,
        },
      ],
    })
    arrangeApiResponse({ error: 'Google Routes unavailable' }, false)
    render(<FuelSmartCalculator />)

    submitForm()

    const alert = await screen.findByRole('alert')

    expect(alert.textContent).toBe(
      'Non riesco a calcolare le distanze stradali in questo momento. Riprova tra poco.',
    )
    expect(screen.queryByText(/PostGIS Candidate/)).toBeNull()
  })

  it('shows an empty state when no candidate has a valid route', async () => {
    arrangeApiResponse({
      stations: [
        {
          id: 1,
          name: 'Missing Route',
          brand: 'Brand A',
          address: 'Via A',
          city: 'Milano',
          latitude: 45.47,
          longitude: 9.18,
          distanceMeters: 100,
          fuelPrice: 1.5,
        },
      ],
    })
    arrangeApiResponse({ routes: [] })
    render(<FuelSmartCalculator />)

    submitForm()

    expect(
      await screen.findByText(
        'Ho trovato dei distributori, ma non posso confrontarli perché le distanze stradali non sono disponibili.',
      ),
    ).toBeTruthy()
    expect(screen.queryByText(/Missing Route/)).toBeNull()
  })

  it('shows a clear empty state when no Benzina Self candidate is available', async () => {
    arrangeApiResponse({ stations: [] })
    render(<FuelSmartCalculator />)

    submitForm()

    expect(
      await screen.findByText(
        'Non ho trovato distributori vicini con Benzina Self disponibile.',
      ),
    ).toBeTruthy()
    expect(fetchMock).toHaveBeenCalledOnce()
  })

  it.each([
    ['Gasolio', false],
    ['GPL', false],
  ] as const)(
    'searches %s in Servito mode and uses it in the empty state',
    async (fuelType, isSelf) => {
      arrangeApiResponse({ stations: [] })
      render(<FuelSmartCalculator />)

      submitForm(fuelType, isSelf)

      expect(
        await screen.findByText(
          `Non ho trovato distributori vicini con ${fuelType} Servito disponibile.`,
        ),
      ).toBeTruthy()
      expect(fetchMock).toHaveBeenCalledWith(
        `/api/nearby-stations?lat=45.4642&lng=9.19&radius=15000&limit=20&fuelType=${fuelType}&isSelf=false&refuelAmount=50&consumption=10`,
      )
      expect(fetchMock).toHaveBeenCalledOnce()
    },
  )

  it('does not show navigation when station coordinates are invalid', async () => {
    arrangeApiResponse({
      stations: [
        {
          id: 1,
          name: 'Invalid Coordinates',
          brand: 'Brand A',
          address: 'Via A',
          city: 'Milano',
          latitude: null,
          longitude: 9.18,
          distanceMeters: 1_000,
          fuelPrice: 1.6,
        },
      ],
    })
    render(<FuelSmartCalculator />)

    submitForm()

    expect(
      await screen.findByText(
        'Non ho trovato distributori vicini con Benzina Self disponibile.',
      ),
    ).toBeTruthy()
    expect(
      screen.queryByRole('link', { name: 'Apri nel navigatore' }),
    ).toBeNull()
    expect(screen.queryByRole('link', { name: 'Portami qui' })).toBeNull()
    expect(fetchMock).toHaveBeenCalledOnce()
  })

  it('does not show a comparison when only one station is ranked', async () => {
    arrangeApiResponse({
      stations: [
        {
          id: 1,
          name: 'Only Station',
          brand: 'Brand A',
          address: 'Via A',
          city: 'Milano',
          latitude: 45.47,
          longitude: 9.18,
          distanceMeters: 1_000,
          fuelPrice: 1.6,
        },
      ],
    })
    arrangeApiResponse({
      routes: [
        {
          destinationIndex: 0,
          distanceMeters: 1_000,
          durationSeconds: 300,
        },
      ],
    })
    render(<FuelSmartCalculator />)

    submitForm()

    expect(await findWinnerHeading('Only Station')).toBeTruthy()
    expect(
      screen.queryByText(/netti in più rispetto al secondo classificato/),
    ).toBeNull()
  })

  it('opens the winner in the navigation app chosen by the user', async () => {
    arrangeApiResponse({
      stations: [
        {
          id: 1,
          name: 'Only Station',
          brand: 'Brand A',
          address: 'Via A',
          city: 'Milano',
          latitude: 45.47,
          longitude: 9.18,
          distanceMeters: 1_000,
          fuelPrice: 1.6,
        },
      ],
    })
    arrangeApiResponse({
      routes: [
        {
          destinationIndex: 0,
          distanceMeters: 1_000,
          durationSeconds: 300,
        },
      ],
    })
    render(<FuelSmartCalculator />)

    submitForm()
    await findWinnerHeading('Only Station')

    expect(
      (screen.getByRole('radio', { name: 'Google Maps' }) as HTMLInputElement)
        .checked,
    ).toBe(true)

    fireEvent.click(screen.getByRole('radio', { name: 'Apple Maps' }))

    const appleUrl = new URL(
      screen.getByRole('link', { name: 'Portami qui' }).getAttribute('href') ??
        '',
    )
    expect(appleUrl.origin).toBe('https://maps.apple.com')
    expect(appleUrl.searchParams.get('daddr')).toBe('45.47,9.18')
    expect(window.localStorage.getItem('rifornio_navigation_app_v1')).toBe(
      'apple',
    )
  })

  it.each([
    [
      'a descriptive name',
      { name: 'Stazione Centro', brand: 'Q8', city: 'Milano' },
      'Stazione Centro',
    ],
    [
      'the brand when the name is numeric',
      { name: ' 7412 ', brand: 'Q8', city: 'Milano' },
      'Q8',
    ],
    [
      'the city fallback when the numeric name has no brand',
      { name: '7412', brand: null, city: 'Milano' },
      'Distributore a Milano',
    ],
    [
      'the generic fallback when no descriptive data is available',
      { name: '7412', brand: '   ', city: null },
      'Distributore',
    ],
  ])('shows %s', async (_case, stationLabels, expectedHeading) => {
    arrangeApiResponse({
      stations: [
        {
          id: 1,
          ...stationLabels,
          address: 'Via A',
          latitude: 45.47,
          longitude: 9.18,
          distanceMeters: 1_000,
          fuelPrice: 1.6,
        },
      ],
    })
    arrangeApiResponse({
      routes: [
        {
          destinationIndex: 0,
          distanceMeters: 1_000,
          durationSeconds: 300,
        },
      ],
    })
    render(<FuelSmartCalculator />)

    submitForm()

    expect(await findWinnerHeading(expectedHeading)).toBeTruthy()
  })

  it('shows a readable geolocation error without calling the API', async () => {
    vi.mocked(getCurrentPosition).mockRejectedValue(
      new Error('Il permesso alla posizione è stato negato.'),
    )
    render(<FuelSmartCalculator />)

    submitForm()

    const alert = await screen.findByRole('alert')

    expect(alert.textContent).toBe(
      'Il permesso alla posizione è stato negato.',
    )
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('offers an address as starting point when the position is not available', async () => {
    vi.mocked(getCurrentPosition).mockRejectedValue(
      new Error('Accesso alla posizione negato.'),
    )
    render(<FuelSmartCalculator />)

    submitForm()

    expect(await screen.findByText('Oppure parti da un indirizzo')).toBeTruthy()
    expect(fetchMock).not.toHaveBeenCalled()

    arrangeApiResponse({
      results: [
        { id: 'duomo', label: 'Piazza del Duomo, Milano', latitude: 45.4641, longitude: 9.1919 },
      ],
    })
    fireEvent.change(screen.getByLabelText('Indirizzo o città'), {
      target: { value: 'Duomo Milano' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Cerca' }))

    arrangeRankingScenario([
      { id: 1, name: 'Vicino al Duomo', netFuelLiters: 25, routeDistanceMeters: 800 },
    ])
    fireEvent.click(
      await screen.findByRole('radio', { name: 'Piazza del Duomo, Milano' }),
    )

    expect(await findWinnerHeading('Vicino al Duomo')).toBeTruthy()
    expect(getCurrentPosition).toHaveBeenCalledOnce()
    const nearbyRequestUrl = String(fetchMock.mock.calls[1][0])
    expect(nearbyRequestUrl).toContain('lat=45.4641')
    expect(nearbyRequestUrl).toContain('lng=9.1919')
    expect(screen.getAllByText('Piazza del Duomo, Milano').length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: 'Usa la mia posizione' })).toBeTruthy()
  })
})
