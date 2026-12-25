import { describe, expect, it, vi } from 'vitest'
import { createReceiptAttempt } from '../src/hooks/useReceiptAttempt.js'
import { purchaseOrderSummary } from '../src/lib/purchaseOrders.js'
import { createDraftAndSubmit, saveThenRefresh } from '../src/lib/workflowWrites.js'

const failWith = status => Object.assign(new Error('Fixture request failed.'), { status })

describe('draft submission', () => {
  it('retains the saved draft ID when submission fails so only submission is retried', async () => {
    const record = { id: 'draft-1', status: 'DRAFT' }
    const error = failWith(503)
    const create = vi.fn().mockResolvedValue({ data: record })
    const submit = vi.fn().mockRejectedValueOnce(error).mockResolvedValueOnce({ data: { status: 'PENDING' } })

    const result = await createDraftAndSubmit(create, submit)
    expect(result).toEqual({ record, submitted: false, submissionError: error })
    await submit(result.record.id)

    expect(create).toHaveBeenCalledTimes(1)
    expect(submit.mock.calls).toEqual([['draft-1'], ['draft-1']])
  })

  it('keeps the original draft when submission is unavailable', async () => {
    const record = { id: 'draft-1', status: 'DRAFT' }
    await expect(createDraftAndSubmit(async () => ({ data: record }))).resolves.toEqual({ record, submitted: false })
  })

  it('keeps draft details when the transition only returns its updated status', async () => {
    const record = { id: 'draft-1', status: 'DRAFT', items: [{ id: 'item-1' }] }
    const submit = vi.fn().mockResolvedValue({ data: { id: record.id, status: 'PENDING_APPROVAL' } })
    await expect(createDraftAndSubmit(async () => ({ data: record }), submit)).resolves.toEqual({
      record: { ...record, status: 'PENDING_APPROVAL' }, submitted: true
    })
  })

  it('skips submission if creating the draft fails', async () => {
    const error = failWith(400)
    const submit = vi.fn()
    await expect(createDraftAndSubmit(vi.fn().mockRejectedValue(error), submit)).rejects.toBe(error)
    expect(submit).not.toHaveBeenCalled()
  })

  it('keeps the saved order usable when the workspace reload fails', () => {
    const order = purchaseOrderSummary({
      id: 'po-1', poNumber: 'PO-TEST-1', status: 'DRAFT', supplierId: 'supplier-1', warehouseId: 'warehouse-1',
      supplier: { companyName: 'Fixture supplier' }, warehouse: { name: 'Fixture warehouse' },
      createdBy: { firstName: 'Fixture', lastName: 'Reviewer' }, orderDate: '2026-12-22T00:00:00.000Z',
      subtotal: '100.00', tax: '0', shipping: '0', total: '100.00',
      items: [{ id: 'item-1', productId: 'product-1', quantity: 2, receivedQuantity: 0, unitCost: '50', subtotal: '100' }]
    })
    expect(order).toMatchObject({
      id: 'po-1', status: 'Draft', number: 'PO-TEST-1', createdBy: 'Fixture Reviewer', amount: 100,
      lines: [{ id: 'item-1', received: 0, quantity: 2, cost: 50 }]
    })
  })
})

describe('refresh after registering an asset', () => {
  it('opens the returned asset before the workspace refresh and handles an independent refresh error', async () => {
    const asset = { id: 'asset-1', assetTag: 'ASSET-TEST-1' }
    const onSaved = vi.fn()
    const onRefreshError = vi.fn()
    const error = failWith(503)
    const refresh = vi.fn(() => {
      expect(onSaved).toHaveBeenCalledWith(asset)
      return Promise.reject(error)
    })

    await expect(saveThenRefresh(async () => ({ data: asset }), onSaved, refresh, onRefreshError)).resolves.toBe(asset)
    expect(onSaved).toHaveBeenCalledTimes(1)
    expect(onRefreshError).toHaveBeenCalledTimes(1)
    expect(onRefreshError).toHaveBeenCalledWith(error)
  })

  it('skips success and refresh when the write fails', async () => {
    const onSaved = vi.fn(), refresh = vi.fn(), onRefreshError = vi.fn()
    const error = failWith(409)
    await expect(saveThenRefresh(vi.fn().mockRejectedValue(error), onSaved, refresh, onRefreshError)).rejects.toBe(error)
    expect(onSaved).not.toHaveBeenCalled()
    expect(refresh).not.toHaveBeenCalled()
    expect(onRefreshError).not.toHaveBeenCalled()
  })
})

describe('receipt retries', () => {
  const inspected = { items: [{ purchaseOrderItemId: 'line-1', quantity: 2, expectedReceivedQuantity: 4, serialNumbers: ['FIXTURE-1', 'FIXTURE-2'] }] }

  it('replays the original body and key after an uncertain result, even if quantities have changed', async () => {
    const attempt = createReceiptAttempt()
    const post = vi.fn().mockRejectedValueOnce(failWith(0)).mockRejectedValueOnce(failWith(429)).mockResolvedValue({ id: 'receipt-1' })

    await expect(attempt.post(inspected, post)).rejects.toMatchObject({ status: 0 })
    expect(attempt.uncertain).toBe(true)
    const first = post.mock.calls[0][0]
    expect(first).toMatchObject({ requestKey: expect.any(String), items: inspected.items })
    await expect(attempt.post(undefined, post)).rejects.toMatchObject({ status: 429 })
    expect(attempt.uncertain).toBe(true)
    const latest = { items: [{ ...inspected.items[0], expectedReceivedQuantity: 6, quantity: 1, serialNumbers: ['FIXTURE-3'] }] }
    await expect(attempt.post(latest, post)).resolves.toEqual({ id: 'receipt-1' })
    expect(post.mock.calls[1][0]).toBe(first)
    expect(post.mock.calls[2][0]).toBe(first)
    expect(attempt.uncertain).toBe(false)

    await attempt.post(latest, post)
    expect(post.mock.calls[3][0].requestKey).not.toBe(first.requestKey)
    expect(post.mock.calls[3][0].items).toEqual(latest.items)
  })

  it('allows a corrected request after a definitive rejection', async () => {
    const attempt = createReceiptAttempt()
    const post = vi.fn().mockRejectedValueOnce(failWith(409)).mockResolvedValue({ id: 'receipt-2' })
    await expect(attempt.post(inspected, post)).rejects.toMatchObject({ status: 409 })
    expect(attempt.uncertain).toBe(false)
    const amended = { items: [{ ...inspected.items[0], expectedReceivedQuantity: 7 }] }
    await attempt.post(amended, post)
    expect(post.mock.calls[1][0].requestKey).not.toBe(post.mock.calls[0][0].requestKey)
    expect(post.mock.calls[1][0].items).toEqual(amended.items)
  })
})
