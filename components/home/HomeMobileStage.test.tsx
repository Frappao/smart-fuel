// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ResultsMapProvider } from '../map/ResultsMapContext'
import HomeMobileStage from './HomeMobileStage'

function mockScreen(isDesktop: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({
      matches: isDesktop,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  )
}

function renderStage() {
  render(
    <ResultsMapProvider>
      <HomeMobileStage
        sheet={<p>Testo del pannello</p>}
        hero={<h1>Fai rifornimento dove conviene davvero.</h1>}
        calculator={<form aria-label="Calcolatore di prova" />}
      />
    </ResultsMapProvider>,
  )
}

describe('HomeMobileStage', () => {
  beforeEach(() => {
    window.scrollTo = vi.fn()
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    delete document.documentElement.dataset.homeMode
  })

  it('opens on the map on mobile and swaps in the calculator from the big button', async () => {
    mockScreen(false)
    renderStage()

    expect(document.documentElement.dataset.homeMode).toBe('map')
    expect(screen.getByText('Testo del pannello')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Calcola dove conviene' }))

    await waitFor(() => expect(document.documentElement.dataset.homeMode).toBe('calculator'))

    fireEvent.click(screen.getByRole('button', { name: 'Mappa prezzi' }))

    await waitFor(() => expect(document.documentElement.dataset.homeMode).toBe('map'))
  })

  it('keeps title and calculator in the page markup for desktop and search engines', () => {
    mockScreen(true)
    renderStage()

    expect(screen.getByRole('heading', { name: 'Fai rifornimento dove conviene davvero.' })).toBeTruthy()
    expect(screen.getByRole('form', { name: 'Calcolatore di prova' })).toBeTruthy()
  })
})
