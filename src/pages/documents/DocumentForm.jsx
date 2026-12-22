import { useLayoutEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ArrowDown, ArrowLeft, ArrowUp, FileText, ListOrdered, Package, Plus, Save, Trash2 } from 'lucide-react'
import Can from '../../components/Can.jsx'
import { Button, Card, IconButton, LoadingSkeleton, PageHeader } from '../../components/ui.jsx'
import { DocumentError } from './DocumentActions.jsx'
import DocumentProductDialog from './DocumentProductDialog.jsx'
import { amount, BILLING, DELIVERY, QUOTE, documentList, itemTotal, labels, maxItems, trackingPath, trackingRequest, useTrackingResource } from './documentTracking.js'

const unitPlurals = { pc: 'pcs', lot: 'lots', box: 'boxes' }
const unitChoices = Object.keys(unitPlurals)
const emptyItem = () => editableItem({ description: '', unit: 'pc', quantity: '', received: '', remarks: '', unitPrice: '' })
const sectionIcon = 'grid size-9 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-400'
const fieldClass = 'field h-[42px] min-w-0'
const labelClass = 'mb-1.5 block text-xs font-semibold'
const growingFieldClass = 'field min-h-[42px] min-w-0 whitespace-pre-wrap [grid-area:1/1] [overflow-wrap:anywhere]'

function editableUnit(savedUnit = '') {
  const normalized = savedUnit.trim().toLowerCase()
  const unit = unitChoices.find(choice => choice === normalized || unitPlurals[choice] === normalized) ?? 'other'
  return { unit, customUnit: unit === 'other' ? savedUnit : '' }
}

function editableItem(item) {
  return { ...item, ...editableUnit(item.unit ?? ''), key: crypto.randomUUID() }
}

function unitLabel(unit, quantity) {
  return Number(quantity) > 2 ? unitPlurals[unit] : unit
}

function Input({ label, className = '', children }) {
  return <label className={`block min-w-0 ${className}`}><span className={labelClass}>{label}</span>{children}</label>
}

function GrowingTextarea({ value, ...props }) {
  // The hidden copy sizes the box as text wraps, including after a viewport resize.
  return <span className="grid min-w-0">
    <span aria-hidden="true" className={`${growingFieldClass} invisible`}>{value}{' '}</span>
    <textarea {...props} className={`${growingFieldClass} h-full resize-none overflow-hidden`} rows={1} value={value} />
  </span>
}

function DocumentEditor({ record, client, initialType }) {
  const navigate = useNavigate()
  const { state } = useLocation()
  const [fields, setFields] = useState(() => ({
    type: record?.type || initialType, date: record?.date ?? '',
    name: record?.name ?? '',
    clientName: record?.clientName || client?.name || '', clientAddress: (record?.clientAddress || client?.address || '').replace(/\s+/g, ' '),
    rfqNumber: record?.rfqNumber || '',
  }))
  const [items, setItems] = useState(() => record ? record.items.map(editableItem) : [emptyItem()])
  const [quoteCurrency, setQuoteCurrency] = useState(() => record?.details?.currency || 'PHP')
  const [includeSignature, setIncludeSignature] = useState(() => record?.details?.includeSignature === true)
  const [requestId] = useState(() => crypto.randomUUID())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [moveStatus, setMoveStatus] = useState('')
  const [productItemKey, setProductItemKey] = useState(null)
  const movedButton = useRef(null)
  const productButton = useRef(null)
  const productItem = items.find(item => item.key === productItemKey)
  const billing = fields.type === BILLING
  const quote = fields.type === QUOTE
  const priced = billing || quote
  const draft = billing && record?.draft
  const missingPrices = billing && items.some(item => !item.unitPrice)
  const currency = quote && /^[A-Z]{3}$/.test(quoteCurrency) ? quoteCurrency : 'PHP'
  const total = priced && !missingPrices ? items.reduce((sum, item) => sum + (itemTotal(item) ?? 0n), 0n) : null
  const clients = useTrackingResource(trackingPath('/clients', { q: fields.clientName }))
  const options = clients.data?.data || []
  const back = record ? `/documents/${record.id}` : state?.documentList || (client ? `/documents/clients/${client.id}` : documentList(fields.type))
  const backState = record ? state : state?.folderList ? { folderList: state.folderList } : undefined
  const backLabel = record ? 'Document' : client ? 'Client folder' : quote && !state?.documentList ? 'Quotes' : 'Documents'

  useLayoutEffect(() => {
    movedButton.current?.focus()
    movedButton.current = null
  }, [items])

  function change(field, value) { setFields(previous => ({ ...previous, [field]: value })) }
  function changeItem(key, field, value) {
    setItems(previous => previous.map(item => item.key === key ? { ...item, [field]: value } : item))
  }

  function applyProduct(product, created) {
    const unit = product.unit?.trim()
    const unitFields = unit ? editableUnit(unit.length <= 16 ? unit : '') : {}
    setItems(previous => previous.map(item => item.key === productItemKey ? {
      ...item,
      ...unitFields,
      description: created && item.description.trim() ? item.description : product.name,
    } : item))
    setProductItemKey(null)
  }

  function moveItem(index, offset, button) {
    const target = index + offset
    if (target < 0 || target >= items.length) return
    movedButton.current = button
    setItems(previous => {
      const next = [...previous]
      next[index] = previous[target]
      next[target] = previous[index]
      return next
    })
    setMoveStatus(`Item ${index + 1} moved to position ${target + 1}.`)
  }

  function chooseClient(value) {
    const selected = options.find(option => option.name === value)
    setFields(previous => ({ ...previous, clientName: value, clientAddress: selected ? selected.address.replace(/\s+/g, ' ') : previous.clientAddress }))
  }

  async function save(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const path = record ? `/documents/${record.id}` : '/documents'
      const body = {
        ...fields,
        date: fields.date || null,
        items: items.map(({ key, unit, customUnit, ...item }) => ({
          ...item,
          unit: unit === 'other' ? customUnit : unitLabel(unit, item.quantity),
        })),
        ...(record ? { version: record.version } : { requestId }),
        details: quote ? { ...record?.details, currency: quoteCurrency, includeSignature } : { includeSignature },
      }
      const { data } = await trackingRequest(path, { method: record ? 'PUT' : 'POST', body })
      const billingEdit = !record && data.billingStatement ? `/documents/${data.billingStatement.id}/edit` : null
      navigate(billingEdit || `/documents/${data.id}`, { replace: true, state })
    } catch (failure) { setError(failure.message) }
    finally { setBusy(false) }
  }

  return <>
    <Link to={back} state={backState} className="mb-4 inline-flex items-center gap-2 text-xs font-semibold subtle hover:text-brand-600"><ArrowLeft aria-hidden="true" size={15} />{backLabel}</Link>
    <PageHeader title={record ? `Edit ${labels[record.type].toLowerCase()}` : `New ${labels[fields.type].toLowerCase()}`} />
    {(record?.sourceDelivery || draft) && <div className="mb-4 space-y-1 text-sm subtle">
      {record?.sourceDelivery && <p>Copied from <Link className="font-semibold text-brand-600 hover:underline" to={`/documents/${record.sourceDelivery.id}`}>
        delivery receipt {record.sourceDelivery.number}
      </Link>.</p>}
      {draft && <p>Add unit prices and any billing-only items. You can save your progress as a draft.</p>}
    </div>}
    <form onSubmit={save} className="space-y-5">
      {error && <DocumentError message={error} />}
      <fieldset disabled={busy} className="min-w-0 space-y-5">
        <Card className="p-4 sm:p-5">
          <h2 className="mb-5 flex items-center gap-3 font-display text-base font-bold">
            <span className={sectionIcon}><FileText aria-hidden="true" size={18} /></span>Document details
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-[1.25fr_1fr_1fr_1.15fr]">
            <Input label="Document type"><select className={fieldClass} value={fields.type} disabled={Boolean(record)} onChange={event => change('type', event.target.value)}>
              {Object.entries(labels).map(([type, label]) => <option key={type} value={type}>{label}</option>)}
            </select></Input>
            <Input label="Document ID"><input className={fieldClass} value={record?.number || ''} readOnly placeholder="Assigned when saved" /></Input>
            <Input label="Date (optional)"><input className={fieldClass} type="date" value={fields.date} onChange={event => change('date', event.target.value)} min="1901-01-01" max="9999-12-31" /></Input>
            <Input label="Document name">
              <input className={fieldClass} value={fields.name} onChange={event => change('name', event.target.value)}
                placeholder="Optional internal name" maxLength={120} />
            </Input>
            <Input label="Client name"><input className={fieldClass} list="document-client-names" value={fields.clientName} onChange={event => chooseClient(event.target.value)} required maxLength={120} />
              <datalist id="document-client-names">{options.map(option => <option key={option.id} value={option.name} />)}</datalist>
            </Input>
            <Input label="Client address" className={priced ? 'xl:col-span-2' : 'sm:col-span-2 xl:col-span-3'}>
              <GrowingTextarea aria-label="Client address" value={fields.clientAddress}
                onChange={event => change('clientAddress', event.target.value.replace(/[\r\n]+/g, ' '))} maxLength={quote ? 240 : 180} />
            </Input>
            {billing && <Input label="RFQ number"><input className={fieldClass} value={fields.rfqNumber} onChange={event => change('rfqNumber', event.target.value)} maxLength={36} /></Input>}
            {quote && <Input label="Currency"><input className={fieldClass} value={quoteCurrency} onChange={event => setQuoteCurrency(event.target.value.toUpperCase())} maxLength={3} pattern="[A-Z]{3}" required /></Input>}
          </div>
        </Card>
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b divider p-4 sm:px-5">
            <h2 className="flex items-center gap-3 font-display text-base font-bold">
              <span className={sectionIcon}><ListOrdered aria-hidden="true" size={18} /></span>Line items
            </h2>
            <Button type="button" variant="secondary" icon={Plus} disabled={items.length >= maxItems} onClick={() => setItems(previous => [...previous, emptyItem()])}>Add item</Button>
          </div>
          <p role="status" className="sr-only">{moveStatus}</p>
          <ol aria-label="Line items" className="[container:document-items/inline-size] divide-y divide-[var(--border)]">
            {items.map((item, index) => {
              const position = index + 1
              const quantityDetail = priced ? 'Unit price' : 'Received'
              const quantityField = priced ? 'unitPrice' : 'received'

              return <li key={item.key} className="px-4 pb-4 pt-2 sm:px-5">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold tabular-nums">Item {position}</h3>
                  <div className="flex flex-wrap items-center gap-1">
                    <Can permission="products.VIEW">
                      <Button type="button" variant="secondary" size="sm" icon={Package} aria-label={`Choose product for item ${position}`} onClick={event => {
                        productButton.current = event.currentTarget
                        setProductItemKey(item.key)
                      }}>Choose product</Button>
                    </Can>
                    <IconButton type="button" icon={ArrowUp} label={`Move item ${position} up`} aria-disabled={index === 0}
                      className="aria-disabled:opacity-40" onClick={event => moveItem(index, -1, event.currentTarget)} />
                    <IconButton type="button" icon={ArrowDown} label={`Move item ${position} down`} aria-disabled={position === items.length}
                      className="aria-disabled:opacity-40" onClick={event => moveItem(index, 1, event.currentTarget)} />
                    <IconButton type="button" icon={Trash2} label={`Remove item ${position}`} disabled={items.length === 1}
                      className="disabled:opacity-40" onClick={() => setItems(previous => previous.filter(row => row.key !== item.key))} />
                  </div>
                </div>
                <div className="grid min-w-0 grid-cols-2 items-start gap-3 [@container_document-items_(min-width:44rem)]:grid-cols-[minmax(0,3fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.25fr)_minmax(0,2fr)]">
                  <Input label="Description" className="col-span-2 [@container_document-items_(min-width:44rem)]:col-auto">
                    <GrowingTextarea aria-label={`Item ${position} description`} value={item.description}
                      onChange={event => changeItem(item.key, 'description', event.target.value)} maxLength={1500} required />
                  </Input>
                  <div className="min-w-0 space-y-2">
                    <Input label="Unit">
                      <select className={fieldClass} aria-label={`Item ${position} unit`} value={item.unit}
                        onChange={event => changeItem(item.key, 'unit', event.target.value)}>
                        {unitChoices.map(unit => <option key={unit} value={unit}>{unitLabel(unit, item.quantity)}</option>)}
                        <option value="other">Other</option>
                      </select>
                    </Input>
                    {item.unit === 'other' && <Input label="Custom unit">
                      <input className={fieldClass} aria-label={`Item ${position} custom unit`} value={item.customUnit}
                        onChange={event => changeItem(item.key, 'customUnit', event.target.value)} maxLength={16} required />
                    </Input>}
                  </div>
                  <Input label="Quantity">
                    <input className={fieldClass} inputMode="decimal" aria-label={`Item ${position} quantity`} value={item.quantity}
                      onChange={event => changeItem(item.key, 'quantity', event.target.value)} maxLength={8} required />
                  </Input>
                  <Input label={quantityDetail}>
                    <input className={fieldClass} inputMode="decimal" aria-label={`Item ${position} ${quantityDetail.toLowerCase()}`} value={item[quantityField]}
                      onChange={event => changeItem(item.key, quantityField, event.target.value)} maxLength={priced ? 10 : 8} required={priced && !draft} />
                  </Input>
                  {priced ? <Input label="Amount">
                    <output className="field block min-h-[42px] min-w-0 font-semibold tabular-nums [overflow-wrap:anywhere]">
                      {amount(itemTotal(item), currency)}
                    </output>
                  </Input> : <Input label="Remarks">
                    <GrowingTextarea aria-label={`Item ${position} remarks`} value={item.remarks}
                      onChange={event => changeItem(item.key, 'remarks', event.target.value)} maxLength={160} />
                  </Input>}
                </div>
              </li>
            })}
          </ol>
          {priced && <div className="flex flex-wrap items-center justify-between gap-2 border-t divider bg-[var(--surface-muted)] px-5 py-4 font-bold [overflow-wrap:anywhere]"><span>{quote ? 'Quote total' : 'Total amount due'}</span><span className="tabular-nums">{amount(total, currency)}</span></div>}
        </Card>
        <Card className="p-4 sm:p-5">
          <fieldset className="flex flex-wrap gap-x-6 gap-y-3">
            <legend className="mb-3 font-display text-base font-bold">Company signature</legend>
            <label className="inline-flex items-center gap-2 text-sm font-medium">
              <input className="size-4 accent-brand-600" type="radio" name="company-signature" checked={includeSignature} onChange={() => setIncludeSignature(true)} />
              E-sign
            </label>
            <label className="inline-flex items-center gap-2 text-sm font-medium">
              <input className="size-4 accent-brand-600" type="radio" name="company-signature" checked={!includeSignature} onChange={() => setIncludeSignature(false)} />
              No e-sign
            </label>
          </fieldset>
        </Card>
      </fieldset>
      <div className="flex flex-wrap justify-end gap-2 pb-2 max-sm:[&>button]:grow">
        <Button variant="secondary" type="button" onClick={() => navigate(back, { state: backState })} disabled={busy}>Cancel</Button>
        <Button type="submit" icon={Save} loading={busy}>{draft ? missingPrices ? 'Save draft' : 'Save billing statement' : record ? 'Save changes'
          : fields.type === DELIVERY ? 'Save receipt and create billing draft' : `Save ${labels[fields.type].toLowerCase()}`}</Button>
      </div>
    </form>
    {productItem && <DocumentProductDialog
      description={productItem.description}
      unit={(productItem.unit === 'other' ? productItem.customUnit.trim() : unitPlurals[productItem.unit]) || 'pcs'}
      onChoose={applyProduct}
      onClose={() => setProductItemKey(null)}
      onCloseAutoFocus={event => {
        event.preventDefault()
        productButton.current?.focus()
      }}
    />}
  </>
}

export default function DocumentForm() {
  const { id } = useParams()
  const { state } = useLocation()
  const [query] = useSearchParams()
  const clientId = query.get('client')
  const requestedType = query.get('type')
  const resource = useTrackingResource(id ? `/documents/${id}` : clientId ? `/clients/${clientId}` : null)
  if (resource.loading) return <LoadingSkeleton rows={5} />
  if (resource.error) return <DocumentError message={resource.error} onRetry={resource.reload} />
  const record = id ? resource.data.data : null
  if (record?.imported) return <DocumentError message="This record comes from a historical workbook." />
  if (record?.issuedAt) return <div className="space-y-4"><DocumentError message="Open the issued document to create a correction." /><Link to={`/documents/${record.id}`} state={state}>Open issued document</Link></div>
  const initialType = Object.hasOwn(labels, requestedType) ? requestedType : DELIVERY
  return <DocumentEditor key={id ?? `${clientId}-${initialType}`} record={record} client={id ? null : resource.data?.data} initialType={initialType} />
}
