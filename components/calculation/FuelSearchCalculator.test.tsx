// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import FuelSearchCalculator from './FuelSearchCalculator'

describe('FuelSearchCalculator', () => {
  afterEach(() => {
    cleanup()
  })

  it('keeps nearby search as default and allows switching to trip planning', () => {
    render(<FuelSearchCalculator />)

    expect(screen.getByText('Il tuo rifornimento')).toBeTruthy()
    expect(
      screen.getByRole('button', { name: 'Vicino a me' }).getAttribute(
        'aria-pressed',
      ),
    ).toBe('true')

    fireEvent.click(screen.getByRole('button', { name: 'Lungo un percorso' }))

    expect(screen.getByText('Pianifica il viaggio')).toBeTruthy()
    expect(screen.queryByText('Il tuo rifornimento')).toBeNull()
    expect(
      screen.getByRole('button', { name: 'Lungo un percorso' }).getAttribute(
        'aria-pressed',
      ),
    ).toBe('true')
  })

  it('switches to the electric calculator and back to fuel', () => {
    render(<FuelSearchCalculator />)

    fireEvent.click(screen.getByRole('button', { name: 'Elettrico' }))

    expect(screen.getByText('La tua ricarica')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Vicino a me' })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Carburante' }))

    expect(screen.getByText('Il tuo rifornimento')).toBeTruthy()
  })
})
