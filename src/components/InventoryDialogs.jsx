import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useInventory } from '../context/InventoryContext.jsx'
import { errorText } from '../lib/errors.js'
import { productAtWarehouse } from '../lib/inventory.js'
import { can } from '../lib/permissions.js'
import { adjustmentQuantity, adjustmentTypes, maxStockQuantity, readPendingAdjustment } from '../lib/stockEntries.js'
import { Button, Field, Modal, Select } from './ui.jsx'

export function StockAdjustmentDialog(props) {
  return props.open ? <StockAdjustmentForm {...props} /> : null
}

function reviewedBalance(balances, productId, warehouseId) {
  const row = balances[productId]?.find(item => item.warehouseId === warehouseId)
  return { expectedQuantity: row?.quantity ?? 0, expectedStockUpdatedAt: row?.updatedAt ?? null }
}

function StockAdjustmentForm({ open, onOpenChange, productId, warehouseId }) {
  const { products, warehouses, settings, defaultWarehouseId, stockBalances, adjustStock, refreshData, isMutating, user } = useInventory()
  const storageKey = `techstock-pending-adjustment-${user.id}`
  const [recovery] = useState(() => {
    try { return readPendingAdjustment(sessionStorage.getItem(storageKey)) } catch { return {} }
  })
  const [uncertain, setUncertain] = useState(Boolean(recovery.form))
  const [stale, setStale] = useState(false)
  const [reloading, setReloading] = useState(false)
  const submitting = useRef(false)
  const primaryWarehouse = products.find(product => product.id === productId)?.warehouse
  const initialWarehouse = warehouseId || warehouses.find(warehouse => warehouse.name === primaryWarehouse)?.id
    || warehouses.find(warehouse => warehouse.id === defaultWarehouseId)?.id
    || warehouses.find(warehouse => warehouse.name === settings.defaultWarehouse)?.id || warehouses[0]?.id || ''
  const initialForm = () => ({
    productId: productId || '', warehouseId: initialWarehouse, quantity: '', type: 'Stock In',
    reason: '', reference: '', notes: '', serialNumbers: '',
  })
  const [form, setForm] = useState(() => recovery.form || { ...initialForm(), requestKey: crypto.randomUUID() })
  const [error, setError] = useState('')
  const current = products.find(product => product.id === form.productId)
  const balance = current && productAtWarehouse(current, stockBalances[current.id], form.warehouseId)
  const quantityLabel = form.type === 'Correction' ? 'New stock count' : 'Quantity'
  const set = (key, value) => setForm(previous => ({ ...previous, [key]: value }))
  const changeSelection = (key, value) => {
    const next = { ...form, [key]: value, serialNumbers: '', quantity: '' }
    setForm({ ...next, ...reviewedBalance(stockBalances, next.productId, next.warehouseId) })
    setError('')
    setStale(false)
  }

  async function reloadBalance() {
    setReloading(true)
    try {
      const latest = await refreshData()
      setForm(previous => ({ ...previous, ...reviewedBalance(latest.stockBalances, previous.productId, previous.warehouseId), quantity: '', serialNumbers: '' }))
      setError('')
      setStale(false)
    } catch (err) { setError(err.message) }
    finally { setReloading(false) }
  }

  async function submit(event) {
    event.preventDefault()
    if (submitting.current || stale || reloading) return
    if (!form.productId || !form.warehouseId || !form.type || !form.reason.trim()) {
      setError('Complete the product, warehouse, adjustment type and reason fields.')
      return
    }
    const quantity = adjustmentQuantity(form)
    if (quantity === null) {
      setError(form.type === 'Correction' ? 'Enter a whole stock count of zero or more.' : 'Enter a positive whole quantity.')
      return
    }
    setError('')
    submitting.current = true
    try {
      try { sessionStorage.setItem(storageKey, JSON.stringify(form)) } catch { /* Memory retains this tab's retry key. */ }
      await adjustStock({ ...form, quantity })
      try { sessionStorage.removeItem(storageKey) } catch {}
      onOpenChange(false)
    } catch (err) {
      const unknown = !err.status || err.status >= 500 || err.status === 408 ||
        (uncertain && [401, 403, 429].includes(err.status))
      setUncertain(unknown)
      if (!unknown) {
        try { sessionStorage.removeItem(storageKey) } catch {}
      }
      setStale(Boolean(err.errors?.some(issue => issue.field === 'expectedStockUpdatedAt')))
      setError(err.errors?.[0]?.message || err.message)
    } finally {
      submitting.current = false
    }
  }

  return <Modal open={open} onOpenChange={value => { if (!submitting.current) onOpenChange(value) }} title="Adjust stock" description="Record a stock change with a clear audit trail." width="max-w-xl">
    <form onSubmit={submit} className="space-y-4">
      {recovery.warning && <p role="alert" className="text-sm text-amber-700 dark:text-amber-400">{recovery.warning}</p>}
      {uncertain && <p role="status" className="text-sm subtle">The previous submission has no confirmed response. Retry it to retrieve the recorded result.</p>}
      <fieldset disabled={uncertain || isMutating || reloading} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Product" required><Select aria-label="Product" value={form.productId} onChange={value => changeSelection('productId', value)}
          options={products.filter(product => !product.inactive).map(product => ({ label: product.name, value: product.id }))} placeholder="Select product" /></Field>
        <Field label="Warehouse" required><Select aria-label="Warehouse" value={form.warehouseId} onChange={value => changeSelection('warehouseId', value)}
          options={warehouses.map(warehouse => ({ label: warehouse.name, value: warehouse.id }))} placeholder="Select warehouse" /></Field>
        <Field label="Adjustment type" required><Select aria-label="Adjustment type" value={form.type} onChange={value => changeSelection('type', value)}
          options={adjustmentTypes} placeholder="Select type" /></Field>
        <Field label={quantityLabel} required><input className="field" aria-label={quantityLabel} type="number" required min={form.type === 'Correction' ? 0 : 1} max={maxStockQuantity}
          value={form.quantity} onChange={event => set('quantity', event.target.value)} placeholder="0" /></Field>
      </div>
      {current && form.warehouseId && <div className="rounded-xl bg-brand-50 px-4 py-3 text-xs text-brand-700 dark:bg-brand-500/10 dark:text-brand-500">
        {form.type === 'Correction' ? <>Reviewed stock: <strong>{form.expectedQuantity} units</strong></> :
          <>Current stock: <strong>{balance?.stock ?? 0} units</strong> · Available: <strong>{balance ? balance.stock - balance.reserved : 0} units</strong></>}
      </div>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Reason" required><input className="field" required minLength={2} maxLength={191} value={form.reason} onChange={event => set('reason', event.target.value)} placeholder="e.g. Cycle count" /></Field>
        <Field label="Reference number"><input className="field" value={form.reference} onChange={event => set('reference', event.target.value)} placeholder="Optional reference" /></Field>
      </div>
      {form.type === 'Return' && <Field label="Condition on return" required><Select aria-label="Condition on return" value={form.returnCondition || 'AVAILABLE'} onChange={value => set('returnCondition', value)}
        options={[{ value: 'AVAILABLE', label: 'Available' }, { value: 'QUARANTINE', label: 'Quarantine' }, { value: 'DEFECTIVE', label: 'Defective' }, { value: 'FOR_REPAIR', label: 'For repair' }]} /></Field>}
      {current?.serialTracking && <Field label="Serial numbers (one per line)" required><textarea rows="3" className="field resize-none" value={form.serialNumbers}
        onChange={event => set('serialNumbers', event.target.value)} placeholder="Enter one serial number for each unit added or removed" /></Field>}
      <Field label="Notes"><textarea rows="3" className="field resize-none" value={form.notes} onChange={event => set('notes', event.target.value)} placeholder="Add any supporting details..." /></Field>
      </fieldset>
      {error && <p role="alert" className="text-xs text-rose-600">{error}</p>}
      {stale && <Button type="button" variant="secondary" disabled={reloading} onClick={reloadBalance}>Reload balance</Button>}
      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="secondary" disabled={isMutating} onClick={() => onOpenChange(false)}>{uncertain ? 'Close' : 'Cancel'}</Button>
        <Button type="submit" disabled={isMutating || stale || reloading} loading={isMutating}>{isMutating ? 'Saving…' : uncertain ? 'Retry adjustment' : 'Save adjustment'}</Button>
      </div>
    </form>
  </Modal>
}

export function TransferDialog(props) {
  return props.open ? <TransferForm {...props}/> : null
}

function TransferForm({ onOpenChange, productId, warehouseId }) {
  const { products, warehouses, transferDestinations, settings, defaultWarehouseId, stockBalances, createTransfer, transferAction, isMutating, user } = useInventory()
  const navigate = useNavigate()
  const initialWarehouse = warehouses.find(warehouse => warehouse.id === warehouseId)?.name
    || products.find(product => product.id === productId)?.warehouse || warehouses.find(warehouse => warehouse.id === defaultWarehouseId)?.name
    || warehouses.find(warehouse => warehouse.name === settings.defaultWarehouse)?.name || warehouses[0]?.name || ''
  const [form, setForm] = useState({ productId: productId || '', from: initialWarehouse, to: '', quantity: '', notes: '' })
  const [saved, setSaved] = useState(null)
  const [error, setError] = useState('')
  const working = useRef(false)
  const product = products.find(row => row.id === form.productId)
  const available = stockBalances[form.productId]?.find(balance => balance.warehouse === form.from)?.availableQuantity || 0
  const set = (key, value) => setForm(previous => ({ ...previous, [key]: value }))
  const close = () => { if (!working.current) onOpenChange(false) }

  async function submit(event) {
    event.preventDefault()
    if (working.current || saved) return
    const quantity = Number(form.quantity)
    if (!product || !form.from || !form.to || !form.quantity) { setError('Complete all required fields.'); return }
    if (form.from === form.to) { setError('Choose different source and destination warehouses.'); return }
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > Math.min(available, product.stock - product.reserved)) {
      setError('Enter a whole quantity within the available stock at the source.')
      return
    }
    setError('')
    working.current = true
    try {
      const result = await createTransfer(form)
      if (result.submitted) onOpenChange(false)
      else {
        setSaved(result.record)
        if (result.submissionError) setError(errorText(result.submissionError))
      }
    } catch (failure) { setError(errorText(failure)) }
    finally { working.current = false }
  }

  async function submitSaved() {
    if (working.current || !saved) return
    working.current = true
    setError('')
    try {
      await transferAction(saved.id, 'submit', { propagateError: true })
      onOpenChange(false)
    } catch (failure) { setError(errorText(failure)) }
    finally { working.current = false }
  }

  return <Modal open onOpenChange={value => { if (!value) close() }} title="Transfer stock" description="Move inventory between warehouse locations." width="max-w-xl">
    {saved ? <div className="space-y-4">
      <p role="status" className="text-sm">{saved.transferNumber} was saved. {error ? 'Submission has no confirmation.' : 'The transfer is a draft.'}</p>
      {error && <p role="alert" className="text-xs text-rose-600">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="secondary" disabled={isMutating} onClick={close}>Close</Button>
        {can(user, 'inventory.VIEW') && <Button variant="secondary" disabled={isMutating} onClick={() => { close(); navigate(`/inventory/transfers/${saved.id}`) }}>View transfer</Button>}
        {can(user, 'inventory.EDIT') && <Button loading={isMutating} onClick={submitSaved}>Submit saved transfer</Button>}
      </div>
    </div> : <form onSubmit={submit} className="space-y-4">
      <fieldset disabled={isMutating} className="space-y-4">
        <Field label="Product" required><Select aria-label="Product" required value={form.productId} onChange={value => set('productId', value)} options={products.filter(row => !row.inactive).map(row => ({ label: row.name, value: row.id }))} placeholder="Select product"/></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Source warehouse" required><Select aria-label="Source warehouse" required value={form.from} onChange={value => set('from', value)} options={warehouses.map(warehouse => warehouse.name)} placeholder="Select source"/></Field>
          <Field label="Destination warehouse" required><Select aria-label="Destination warehouse" required value={form.to} onChange={value => set('to', value)} options={transferDestinations.filter(warehouse => warehouse.name !== form.from).map(warehouse => warehouse.name)} placeholder="Select destination"/></Field>
        </div>
        <div className="rounded-xl bg-brand-50 px-4 py-3 text-xs text-brand-700 dark:bg-brand-500/10 dark:text-brand-500">Available at source: <strong>{available} units</strong></div>
        <Field label="Quantity" required><input aria-label="Quantity" required type="number" min="1" className="field" value={form.quantity} onChange={event => set('quantity', event.target.value)} placeholder="0"/></Field>
        <Field label="Notes"><textarea aria-label="Notes" rows="3" className="field resize-none" value={form.notes} onChange={event => set('notes', event.target.value)} placeholder="Reason for transfer..."/></Field>
      </fieldset>
      {error && <p role="alert" className="text-xs text-rose-600">{error}</p>}
      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="secondary" disabled={isMutating} onClick={close}>Cancel</Button>
        <Button type="submit" loading={isMutating}>Create transfer</Button>
      </div>
    </form>}
  </Modal>
}


export function ConfirmDialog({open,onOpenChange,title,description,confirmLabel='Confirm',danger=false,onConfirm}) { return <Modal open={open} onOpenChange={onOpenChange} title={title} description={description}><div className="flex justify-end gap-2"><Button variant="secondary" onClick={()=>onOpenChange(false)}>Cancel</Button><Button variant={danger?'danger':'primary'} onClick={()=>{onConfirm();onOpenChange(false)}}>{confirmLabel}</Button></div></Modal> }

