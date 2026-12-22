import { useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, Plus, X } from 'lucide-react'
import { Button, Card, Field, PageHeader, Select } from '../../components/ui.jsx'
import { useInventory } from '../../context/InventoryContext.jsx'
import { errorText } from '../../lib/errors.js'
import { pesoAmount } from '../../lib/format.js'
import { manilaInput, dateInput } from './ProjectUi.jsx'
import { can } from '../../lib/permissions.js'

const emptyLine = () => ({ productId: '', quantity: 1, cost: 0 })

export default function PurchaseOrderForm() {
  const { id } = useParams()
  const { orders, user } = useInventory()
  const navigate = useNavigate()
  const order = id && orders.find(row => row.id === id)
  if (id && (!order || order.status !== 'Draft' || (order.linkedProject && !can(user, { all: ['procurement_projects.EDIT', 'procurement_projects.SUPPLIER_PRICES'] })))) {
    return <><PageHeader title="Draft order unavailable"/><Button onClick={() => navigate('/procurement/purchase-orders')}>Back to orders</Button></>
  }
  return <OrderEditor key={id || 'new'} order={order}/>
}

function OrderEditor({ order }) {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const { suppliers, warehouses, settings, products, createOrder, editOrder, orderAction, isMutating, user } = useInventory()
  const originalExpected = order?.linkedProject ? manilaInput(order.expectedDelivery) : order?.expected || ''
  const [form, setForm] = useState(() => ({
    supplierId: order?.supplierId || params.get('supplier') || '',
    warehouseId: order?.warehouseId || warehouses.find(row => row.name === settings.defaultWarehouse)?.id || warehouses[0]?.id || '',
    expected: originalExpected, reference: order?.reference || '', notes: order?.notes || '',
    tax: order?.tax ?? 0, shipping: order?.shipping ?? 0, expectedUpdatedAt: order?.updatedAt,
  }))
  const [lines, setLines] = useState(() => {
    if (order) return order.lines.map(({ productId, quantity, cost }) => ({ productId, quantity, cost }))
    const product = products.find(row => row.id === params.get('product'))
    return [product ? { productId: product.id, quantity: 1, cost: product.cost } : emptyLine()]
  })
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(null)
  const working = useRef(false)
  const canView = can(user, 'purchasing.VIEW')
  const openOrder = id => navigate('/procurement/purchase-orders/' + id)
  const locked = Boolean(order?.linkedProject)
  const set = (key, value) => setForm(previous => ({ ...previous, [key]: value }))
  function editLine(index, changes) {
    setLines(previous => previous.map((line, i) => i === index ? { ...line, ...changes } : line))
  }
  const subtotal = lines.reduce((sum, line) => sum + Math.round(Number(line.quantity) * Number(line.cost) * 100) / 100, 0)
  async function save(status) {
    if (working.current || saved) return
    if (!form.supplierId || !form.warehouseId || (!order && !form.expected)) {
      setError('Choose a supplier, warehouse and expected delivery date.')
      return
    }
    if (lines.some(line => !line.productId || !Number.isInteger(Number(line.quantity)) || Number(line.quantity) < 1 || line.cost === '' || Number(line.cost) < 0)) {
      setError('Enter a product, a positive whole quantity and a unit cost for every line.')
      return
    }
    if (new Set(lines.map(line => line.productId)).size !== lines.length) {
      setError('Combine duplicate products on one line.')
      return
    }
    if (Number(form.tax) < 0 || Number(form.shipping) < 0) {
      setError('Tax and shipping must be zero or greater.')
      return
    }
    setError('')
    const expected = order && form.expected === originalExpected ? order.expectedDelivery : locked ? dateInput(form.expected) : form.expected
    const payload = { ...form, expected, lines }
    working.current = true
    try {
      if (order) {
        const id = await editOrder(order.id, payload)
        if (id) openOrder(id)
        return
      }
      const outcome = await createOrder(payload, status)
      if (canView && !outcome.submissionError) openOrder(outcome.record.id)
      else {
        setSaved(outcome)
        if (outcome.submissionError) setError(errorText(outcome.submissionError))
      }
    } catch (failure) { setError(errorText(failure)) }
    finally { working.current = false }
  }
  async function submitSaved() {
    if (working.current || !saved || saved.submitted) return
    working.current = true
    setError('')
    try {
      const result = await orderAction(saved.record.id, 'submit', { propagateError: true })
      if (canView) openOrder(saved.record.id)
      else setSaved({ record: { ...saved.record, ...result.data }, submitted: true })
    } catch (failure) { setError(errorText(failure)) }
    finally { working.current = false }
  }
  if (saved) return <>
    <PageHeader eyebrow="Procurement" title={saved.record.poNumber}/>
    <Card className="space-y-4 p-5">
      <p role="status" className="text-sm">{saved.submitted ? 'Purchase order submitted for approval.'
        : error ? 'Purchase order saved. Submission has no confirmation.' : 'Purchase order saved as a draft.'}</p>
      {error && <p role="alert" className="text-sm text-rose-600">{error}</p>}
      <div className="flex flex-wrap gap-2">
        {canView && <Button variant="secondary" disabled={isMutating} onClick={() => openOrder(saved.record.id)}>View purchase order</Button>}
        {!saved.submitted && can(user, 'purchasing.CREATE') && <Button loading={isMutating} onClick={submitSaved}>Submit saved purchase order</Button>}
      </div>
    </Card>
  </>
  return <>
    <PageHeader eyebrow="Procurement" title={order ? 'Edit ' + order.number : 'Create Purchase Order'} actions={
      <Button variant="secondary" icon={ArrowLeft} onClick={() => navigate('/procurement/purchase-orders' + (order ? '/' + order.id : ''))}>
        {order ? 'Back to order' : 'Back to orders'}
      </Button>
    }/>
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
      <div className="space-y-5"><Card className="p-5 sm:p-6">
        <h2 className="mb-5 font-display text-base font-bold">Order details</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Supplier" required><Select aria-label="Supplier" disabled={locked} value={form.supplierId}
            onChange={value => set('supplierId', value)} options={suppliers.map(s => ({ label: s.name, value: s.id }))} placeholder="Select supplier"/></Field>
          <Field label="Destination warehouse" required><Select aria-label="Destination warehouse" disabled={locked} value={form.warehouseId}
            onChange={value => set('warehouseId', value)} options={warehouses.map(w => ({ label: w.name, value: w.id }))} placeholder="Select warehouse"/></Field>
          <Field label={locked ? "Expected delivery (Manila)" : "Expected delivery"} required={!order}><input aria-label="Expected delivery" type={locked ? "datetime-local" : "date"} className="field" value={form.expected} onChange={e => set('expected', e.target.value)}/></Field>
          <Field label="Reference"><input aria-label="Reference" className="field" value={form.reference} onChange={e => set('reference', e.target.value)}/></Field>
          <Field label="Notes" className="sm:col-span-2"><textarea aria-label="Notes" className="field" rows="3" value={form.notes} onChange={e => set('notes', e.target.value)}/></Field>
        </div>
      </Card><Card className="overflow-hidden">
        <div className="flex items-center justify-between p-5"><h2 className="font-display text-base font-bold">Products</h2>
          {!locked && <Button size="sm" variant="secondary" icon={Plus} onClick={() => setLines([...lines, emptyLine()])}>Add line</Button>}
        </div>
        <div className="overflow-x-auto"><table className="w-full min-w-[650px] text-left text-xs">
          <thead className="table-head"><tr>{['Product', 'SKU', 'Quantity', 'Unit Cost', 'Subtotal', ''].map(h => <th key={h} className="px-4 py-3">{h}</th>)}</tr></thead>
          <tbody>{lines.map((line, i) => <tr key={i} className="table-row border-t">
            <td className="min-w-[200px] px-4 py-3"><Select aria-label={'Product ' + (i + 1)} value={line.productId} disabled={locked}
              options={products.filter(p => !p.inactive || p.id === line.productId).map(p => ({ value: p.id, label: p.name }))} placeholder="Select product"
              onChange={id => editLine(i, { productId: id, cost: products.find(p => p.id === id)?.cost || 0 })}/></td>
            <td className="px-4">{products.find(p => p.id === line.productId)?.sku || '—'}</td>
            <td className="px-4"><input aria-label={'Quantity ' + (i + 1)} className="field !w-20" type="number" min="1" disabled={locked} value={line.quantity} onChange={e => editLine(i, { quantity: e.target.value })}/></td>
            <td className="px-4"><input aria-label={'Unit cost ' + (i + 1)} className="field !w-28" type="number" min="0" step=".01" value={line.cost} onChange={e => editLine(i, { cost: e.target.value })}/></td>
            <td className="px-4 font-semibold">{pesoAmount(Number(line.quantity) * Number(line.cost))}</td>
            <td>{!locked && <button aria-label={'Remove line ' + (i + 1)} disabled={lines.length === 1} onClick={() => setLines(lines.filter((_, j) => j !== i))}><X size={16}/></button>}</td>
          </tr>)}</tbody>
        </table></div>
      </Card></div>
      <Card className="h-fit p-5"><h2 className="font-display text-base font-bold">Order summary</h2>
        <div className="my-4 space-y-3 text-sm"><div>Subtotal <strong>{pesoAmount(subtotal)}</strong></div>
          {['tax', 'shipping'].map(key => <label className="flex items-center justify-between capitalize" key={key}>{key}
            <input aria-label={key} type="number" min="0" step=".01" className="field !w-28" value={form[key]} onChange={e => set(key, e.target.value)}/>
          </label>)}
          <div className="border-t divider pt-3 font-bold">Total {pesoAmount(subtotal + Number(form.tax) + Number(form.shipping))}</div>
        </div>
        {error && <p role="alert" className="mb-3 text-sm text-rose-600">{error}</p>}
        <div className="flex flex-col gap-2">
          {!order && <Button disabled={isMutating} onClick={() => save('Pending Approval')}>Submit Purchase Order</Button>}
          <Button variant={order ? 'primary' : 'secondary'} disabled={isMutating} onClick={() => save('Draft')}>{order ? 'Save changes' : 'Save Draft'}</Button>
        </div>
      </Card>
    </div>
  </>
}
