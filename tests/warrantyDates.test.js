import { expect, it } from 'vitest'
import { formatWarrantyEnd, warrantyDates } from '../src/lib/warranty.js'

it('keeps an inclusive UTC warranty active through the last millisecond of its end date', () => {
  expect(warrantyDates('2026-12-21', new Date('2026-12-21T23:59:59.999Z'))).toEqual({ days: 0, expired: false })
  expect(warrantyDates('2026-12-21', new Date('2026-12-22T00:00:00.000Z'))).toEqual({ days: -1, expired: true })
})

it('returns UTC calendar days for future coverage and keeps missing coverage unknown', () => {
  const now = new Date('2026-12-22T23:55:00.000Z')
  expect(warrantyDates('2026-12-23', now)).toEqual({ days: 1, expired: false })
  expect(warrantyDates('', now)).toEqual({ days: null, expired: false })
})

it('formats inclusive warranty expiry timestamps on their recorded UTC day', () => {
  expect(formatWarrantyEnd('2026-04-30T23:59:59.999Z')).toBe('Apr 30, 2026')
  expect(formatWarrantyEnd('2026-04-30')).toBe('Apr 30, 2026')
  expect(formatWarrantyEnd(null)).toBe('—')
})
