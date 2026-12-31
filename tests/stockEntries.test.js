import { describe, expect, it } from 'vitest'
import {
  adjustmentQuantity, countDraft, countEntry, countItem, countVariance, editCountDraft, readPendingAdjustment
} from '../src/lib/stockEntries.js'

const serialized = {
  id: 'line', product: { sku: 'CAM', trackSerialNumbers: true },
  expectedQuantity: 3, countedQuantity: null, scannedSerials: [], variance: null
}

describe('physical stock counts', () => {
  it('keeps a notes-only serialized draft uncounted until zero is confirmed', () => {
    const notes = editCountDraft(countDraft(serialized), 'notes', 'Check the other aisle')
    expect(countEntry(serialized, notes).countedQuantity).toBeNull()
    expect(countVariance(serialized, notes)).toBeNull()
    expect(() => countItem(serialized, notes)).toThrow(/CAM.*confirm zero units/)

    const confirmed = editCountDraft(notes, 'zeroConfirmed', true)
    expect(countVariance(serialized, confirmed)).toBe(-3)
    expect(countItem(serialized, confirmed)).toEqual({
      id: 'line', countedQuantity: 0, serialNumbers: [], notes: 'Check the other aisle'
    })
  })

  it('preserves a saved zero on note edits and requires confirmation again after clearing scans', () => {
    const row = { ...serialized, countedQuantity: 0, variance: -3 }
    const notes = editCountDraft(countDraft(row), 'notes', 'Checked twice')
    expect(countItem(row, notes).countedQuantity).toBe(0)
    const scanned = editCountDraft(notes, 'serialText', 'AAA\r\n BBB \n')
    expect(countItem(row, scanned)).toMatchObject({ countedQuantity: 2, serialNumbers: ['AAA', 'BBB'] })
    expect(countVariance(row, scanned)).toBe(-1)
    const cleared = editCountDraft(scanned, 'serialText', ' \n')
    expect(countVariance(row, cleared)).toBeNull()
    expect(() => countItem(row, cleared)).toThrow(/confirm zero units/)
    expect(countItem(row, editCountDraft(cleared, 'zeroConfirmed', true)).countedQuantity).toBe(0)
  })

  it('previews only valid quantities and distinguishes an empty count from zero', () => {
    const row = { ...serialized, product: { sku: 'PEN', trackSerialNumbers: false }, countedQuantity: 4, variance: 1 }
    expect(countVariance(row)).toBe(1)
    for (const value of ['', ' ', null, '2.5', '-1', '2147483648']) {
      const draft = editCountDraft(countDraft(row), 'countedQuantity', value)
      expect(countVariance(row, draft)).toBeNull()
      expect(() => countItem(row, draft)).toThrow(/whole quantity/)
    }
    const zero = editCountDraft(countDraft(row), 'countedQuantity', '0')
    expect(countVariance(row, zero)).toBe(-3)
    expect(countItem(row, zero).countedQuantity).toBe(0)
  })
})

describe('stock adjustment retries', () => {
  const correction = {
    requestKey: 'b6b597c0-5f89-46cc-ba20-20d6196b77a6', type: 'Correction', productId: 'p', warehouseId: 'w',
    quantity: '0', expectedQuantity: 3, expectedStockUpdatedAt: '2026-01-01T00:00:00.000Z', reason: 'Cycle count'
  }

  it('retains the original key and explicit zero for valid corrections only', () => {
    expect(readPendingAdjustment(null)).toEqual({})
    expect(readPendingAdjustment(JSON.stringify(correction))).toEqual({ form: correction })
    expect(adjustmentQuantity(correction)).toBe(0)
    expect(adjustmentQuantity({ type: 'Stock In', quantity: '0' })).toBeNull()
    expect(adjustmentQuantity({ type: 'Stock In', quantity: '2147483647' })).toBe(2147483647)
  })

  it('rejects malformed quantities before submitting or restoring an adjustment', () => {
    for (const quantity of ['', ' ', null, undefined, false, true, [], ['0'], '1e-999', '3.5', '0x10', -1, 2147483648]) {
      const form = { ...correction, quantity }
      expect(adjustmentQuantity(form)).toBeNull()
      expect(readPendingAdjustment(JSON.stringify(form))).toEqual({ warning: expect.any(String) })
    }
  })

  it('warns instead of loading damaged retry data into locked form fields', () => {
    expect(readPendingAdjustment('{')).toEqual({ warning: expect.any(String) })
    for (const patch of [{ type: '' }, { requestKey: 'bad-key' }, { reason: [] }, { serialNumbers: {} },
      { expectedQuantity: null }, { expectedStockUpdatedAt: 'unknown' }]) {
      expect(readPendingAdjustment(JSON.stringify({ ...correction, ...patch }))).toEqual({ warning: expect.any(String) })
    }
  })
})
