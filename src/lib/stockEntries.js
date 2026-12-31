export const maxStockQuantity = 2_147_483_647
export const adjustmentTypes = ['Stock In', 'Stock Out', 'Correction', 'Damage', 'Return', 'Opening Stock']

function stockQuantity(value, minimum = 0) {
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) value = Number(value)
  return Number.isInteger(value) && value >= minimum && value <= maxStockQuantity ? value : null
}

export function adjustmentQuantity(form) {
  if (!adjustmentTypes.includes(form.type)) return null
  return stockQuantity(form.quantity, form.type === 'Correction' ? 0 : 1)
}

export function readPendingAdjustment(stored) {
  if (stored == null) return {}
  const invalid = { warning: 'The previous adjustment could not be restored. Check movement history before entering it again.' }
  let form
  try { form = JSON.parse(stored) } catch { return invalid }
  if (!form || adjustmentQuantity(form) === null) return invalid
  if (typeof form.requestKey !== 'string' || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(form.requestKey)) return invalid
  if (['productId', 'warehouseId', 'reason'].some(key => typeof form[key] !== 'string' || !form[key].trim())) return invalid
  if (['serialNumbers', 'reference', 'notes', 'returnCondition'].some(key => form[key] !== undefined && typeof form[key] !== 'string')) return invalid
  if (form.type === 'Correction') {
    if (typeof form.expectedQuantity !== 'number' || stockQuantity(form.expectedQuantity) === null) return invalid
    const reviewedAt = form.expectedStockUpdatedAt
    if (reviewedAt !== null && (typeof reviewedAt !== 'string' || !Number.isFinite(Date.parse(reviewedAt)))) return invalid
  }
  return { form }
}

export function countDraft(row) {
  return {
    countedQuantity: row.countedQuantity == null ? '' : String(row.countedQuantity),
    serialText: row.scannedSerials.join('\n'),
    zeroConfirmed: row.countedQuantity === 0,
    notes: row.notes || ''
  }
}

export function editCountDraft(draft, key, value) {
  const next = { ...draft, [key]: value }
  if (key === 'serialText') next.zeroConfirmed = false
  return next
}

export function countEntry(row, draft) {
  if (!row.product.trackSerialNumbers) return { countedQuantity: stockQuantity(draft.countedQuantity), serialNumbers: [] }
  const serialNumbers = draft.serialText.split(/\r?\n/).map(serial => serial.trim()).filter(Boolean)
  const countedQuantity = serialNumbers.length || (draft.zeroConfirmed ? 0 : null)
  return { countedQuantity, serialNumbers }
}

export function countVariance(row, draft) {
  if (!draft) return row.variance
  const { countedQuantity } = countEntry(row, draft)
  return countedQuantity === null ? null : countedQuantity - row.expectedQuantity
}

export function countItem(row, draft) {
  const { countedQuantity, serialNumbers } = countEntry(row, draft)
  if (countedQuantity === null) {
    const message = row.product.trackSerialNumbers
      ? 'Scan the serials or confirm zero units.'
      : 'Enter a whole quantity from 0 to 2,147,483,647, including zero for items not found.'
    throw new Error(row.product.sku + ' — ' + message)
  }
  return { id: row.id, countedQuantity, serialNumbers, notes: draft.notes }
}
