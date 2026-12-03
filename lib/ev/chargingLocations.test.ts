import { describe, expect, it } from 'vitest'

import {
  distanceMetersBetween,
  getConnectorLabel,
  groupEvsesIntoLocations,
  summarizeLocationDetails,
} from './chargingLocations'

const origin = { latitude: 41.9, longitude: 12.5 }

describe('groupEvsesIntoLocations', () => {
  it('groups charge points at the same place, counts free ones and keeps the lowest PUN price', () => {
    const locations = groupEvsesIntoLocations(
      [
        { evseId: 'A*1', status: 'AVAILABLE', latitude: 41.91, longitude: 12.5 },
        { evseId: 'A*2', status: 'CHARGING', latitude: 41.91, longitude: 12.5 },
        { evseId: 'A*2', status: 'CHARGING', latitude: 41.91, longitude: 12.5 },
        { evseId: 'B*1', status: 'OUTOFORDER', latitude: 41.901, longitude: 12.5 },
        { evseId: 'C*1', status: 'REMOVED', latitude: 41.95, longitude: 12.5 },
      ],
      origin,
      new Map([
        ['A*1', 0.59],
        ['A*2', 0.49],
      ]),
    )

    expect(locations).toHaveLength(2)
    // Ordinate per distanza: B è a ~110 m, A a ~1,1 km.
    expect(locations[0]).toMatchObject({ evseIds: ['B*1'], totalPoints: 1, availablePoints: 0, punPrice: null })
    expect(locations[1]).toMatchObject({ evseIds: ['A*1', 'A*2'], totalPoints: 2, availablePoints: 1, punPrice: 0.49 })
    expect(locations[1].distanceMeters).toBeCloseTo(1_112, -1)
  })

  it('uses the operator list price only for points without a PUN price', () => {
    const [location] = groupEvsesIntoLocations(
      [
        { evseId: 'IT*ENX*E1*1', status: 'AVAILABLE', latitude: 41.91, longitude: 12.5 },
        { evseId: 'IT*ENX*E1*2', status: 'AVAILABLE', latitude: 41.91, longitude: 12.5 },
        { evseId: 'IT*ENX*E1*3', status: 'AVAILABLE', latitude: 41.91, longitude: 12.5 },
      ],
      origin,
      new Map([['IT*ENX*E1*1', 0.54]]),
      new Map([
        // Il prezzo PUN del punto vale più del listino.
        ['IT*ENX*E1*1', { pricePerKWh: 0.4, tariffId: 'enel-x-way' }],
        ['IT*ENX*E1*2', { pricePerKWh: 0.79, tariffId: 'enel-x-way' }],
        ['IT*ENX*E1*3', { pricePerKWh: 0.73, tariffId: 'enel-x-way' }],
      ]),
    )

    expect(location).toMatchObject({ punPrice: 0.54, listPrice: 0.73, listTariffId: 'enel-x-way' })
  })
})

describe('distanceMetersBetween', () => {
  it('measures straight-line distance', () => {
    expect(distanceMetersBetween({ latitude: 0, longitude: 0 }, { latitude: 0, longitude: 1 })).toBeCloseTo(111_195, -2)
  })
})

describe('summarizeLocationDetails', () => {
  it('summarizes operator, max power, connectors and DC charging', () => {
    expect(
      summarizeLocationDetails([
        {
          operator: 'ENEL X WAY ITALIA SRL',
          address: 'Via Roma 1',
          city: 'Roma',
          province: 'Roma',
          isOpen24h: false,
          connectors: [{ standard: 'IEC_62196_T2', powerType: 'AC_3_PHASE', maxPowerKw: 22 }],
        },
        {
          operator: 'ENEL X WAY ITALIA SRL',
          address: 'Via Roma 1',
          city: 'Roma',
          province: 'Roma',
          isOpen24h: true,
          connectors: [
            { standard: 'IEC_62196_T2_COMBO', powerType: 'DC', maxPowerKw: 150 },
            { standard: 'CHADEMO', powerType: 'DC', maxPowerKw: 50 },
          ],
        },
      ]),
    ).toEqual({
      operator: 'ENEL X WAY ITALIA SRL',
      address: 'Via Roma 1',
      city: 'Roma',
      province: 'Roma',
      isOpen24h: true,
      maxPowerKw: 150,
      connectors: ['CCS2', 'Tipo 2', 'CHAdeMO'],
      hasDcCharging: true,
    })
    expect(summarizeLocationDetails([])).toBeNull()
  })

  it('labels known connectors', () => {
    expect(getConnectorLabel('DOMESTIC_F')).toBe('Presa domestica')
    expect(getConnectorLabel('SOMETHING_NEW')).toBeNull()
  })
})
