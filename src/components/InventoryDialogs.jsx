import { useRef, useState } from 'react'
import { useInventory } from '../context/InventoryContext.jsx'
import { productAtWarehouse } from '../lib/inventory.js'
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
    try { return JSON.parse(sessionStorage.getItem(storageKey)) } catch { return null }
  })
  const [uncertain, setUncertain] = useState(Boolean(recovery))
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
  const [form, setForm] = useState(() => recovery || { ...initialForm(), requestKey: crypto.randomUUID() })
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
    if (!form.productId || !form.warehouseId || form.quantity === '' || !form.reason.trim()) {
      setError('Complete the product, warehouse, quantity and reason fields.')
      return
    }
    setError('')
    submitting.current = true
    try {
      try { sessionStorage.setItem(storageKey, JSON.stringify(form)) } catch { /* Memory retains this tab's retry key. */ }
      await adjustStock(form)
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
      {uncertain && <p role="status" className="text-sm subtle">The previous submission has no confirmed response. Retry it to retrieve the recorded result.</p>}
      <fieldset disabled={uncertain || isMutating || reloading} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Product" required><Select aria-label="Product" value={form.productId} onChange={value => changeSelection('productId', value)}
          options={products.filter(product => !product.inactive).map(product => ({ label: product.name, value: product.id }))} placeholder="Select product" /></Field>
        <Field label="Warehouse" required><Select aria-label="Warehouse" value={form.warehouseId} onChange={value => changeSelection('warehouseId', value)}
          options={warehouses.map(warehouse => ({ label: warehouse.name, value: warehouse.id }))} placeholder="Select warehouse" /></Field>
        <Field label="Adjustment type" required><Select aria-label="Adjustment type" value={form.type} onChange={value => changeSelection('type', value)}
          options={['Stock In', 'Stock Out', 'Correction', 'Damage', 'Return', 'Opening Stock']} placeholder="Select type" /></Field>
        <Field label={quantityLabel} required><input className="field" aria-label={quantityLabel} type="number" min={form.type === 'Correction' ? 0 : 1}
          value={form.quantity} onChange={event => set('quantity', event.target.value)} placeholder="0" /></Field>
      </div>
      {current && form.warehouseId && <div className="rounded-xl bg-brand-50 px-4 py-3 text-xs text-brand-700 dark:bg-brand-500/10 dark:text-brand-500">
        {form.type === 'Correction' ? <>Reviewed stock: <strong>{form.expectedQuantity} units</strong></> :
          <>Current stock: <strong>{balance?.stock ?? 0} units</strong> · Available: <strong>{balance ? balance.stock - balance.reserved : 0} units</strong></>}
      </div>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Reason" required><input className="field" value={form.reason} onChange={event => set('reason', event.target.value)} placeholder="e.g. Cycle count" /></Field>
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

export function TransferDialog({ open, onOpenChange, productId, warehouseId }) {
  const { products, warehouses, transferDestinations, settings, defaultWarehouseId, stockBalances, createTransfer, isMutating } = useInventory()
  const initialWarehouse = warehouses.find(warehouse => warehouse.id === warehouseId)?.name
    || products.find(product => product.id === productId)?.warehouse || warehouses.find(warehouse => warehouse.id === defaultWarehouseId)?.name
    || warehouses.find(warehouse => warehouse.name === settings.defaultWarehouse)?.name || warehouses[0]?.name || ''
  const initialForm = () => ({ productId: productId || '', from: initialWarehouse, to: '', quantity: '', notes: '' })
  const [form,setForm]=useState(initialForm); const [error,setError]=useState(''); const set=(key,value)=>setForm(f=>({...f,[key]:value})); const submit=e=>{e.preventDefault();if(!form.productId||!form.from||!form.to||!form.quantity){setError('Complete all required fields.');return}if(form.from===form.to){setError('Choose different source and destination warehouses.');return}const product=products.find(p=>p.id===form.productId);const locationQty=stockBalances[form.productId]?.find(balance=>balance.warehouse===form.from)?.availableQuantity||0;if(Number(form.quantity)<1||Number(form.quantity)>Math.min(locationQty,product.stock-product.reserved)){setError('Quantity must not exceed available stock at the source.');return}createTransfer(form).then(result=>{if(result){onOpenChange(false);setError('');setForm(initialForm())}})}; return <Modal open={open} onOpenChange={onOpenChange} title="Transfer stock" description="Move inventory between warehouse locations." width="max-w-xl"><form onSubmit={submit} className="space-y-4"><Field label="Product" required><Select value={form.productId||productId||''} onChange={v=>set('productId',v)} options={products.filter(p=>!p.inactive).map(p=>({label:p.name,value:p.id}))} placeholder="Select product"/></Field><div className="grid gap-4 sm:grid-cols-2"><Field label="Source warehouse" required><Select value={form.from} onChange={v=>set('from',v)} options={warehouses.map(w=>w.name)} placeholder="Select source"/></Field><Field label="Destination warehouse" required><Select value={form.to} onChange={v=>set('to',v)} options={transferDestinations.filter(w=>w.name!==form.from).map(w=>w.name)} placeholder="Select destination"/></Field></div><div className="rounded-xl bg-brand-50 px-4 py-3 text-xs text-brand-700 dark:bg-brand-500/10 dark:text-brand-500">Available at source: <strong>{stockBalances[form.productId]?.find(balance=>balance.warehouse===form.from)?.availableQuantity||0} units</strong></div><Field label="Quantity" required><input type="number" min="1" className="field" value={form.quantity} onChange={e=>set('quantity',e.target.value)} placeholder="0"/></Field><Field label="Notes"><textarea rows="3" className="field resize-none" value={form.notes} onChange={e=>set('notes',e.target.value)} placeholder="Reason for transfer..."/></Field>{error&&<p className="text-xs text-rose-600">{error}</p>}<div className="flex justify-end gap-2 pt-2"><Button type="button" variant="secondary" onClick={()=>onOpenChange(false)}>Cancel</Button><Button type="submit" disabled={isMutating} loading={isMutating}>{isMutating?'Creating…':'Create transfer'}</Button></div></form></Modal> }

export function ConfirmDialog({open,onOpenChange,title,description,confirmLabel='Confirm',danger=false,onConfirm}) { return <Modal open={open} onOpenChange={onOpenChange} title={title} description={description}><div className="flex justify-end gap-2"><Button variant="secondary" onClick={()=>onOpenChange(false)}>Cancel</Button><Button variant={danger?'danger':'primary'} onClick={()=>{onConfirm();onOpenChange(false)}}>{confirmLabel}</Button></div></Modal> }

