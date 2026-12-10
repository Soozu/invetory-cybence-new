import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, Plus, Save, Trash2 } from 'lucide-react'
import { Button, Card, IconButton, LoadingSkeleton, PageHeader } from '../../components/ui.jsx'
import { DocumentError } from './DocumentActions.jsx'
import { ACKNOWLEDGEMENT, amount, BILLING, DELIVERY, QUOTE, documentList, documentNumberPattern, itemTotal, labels, maxItems, trackingPath, trackingRequest, useTrackingResource } from './documentTracking.js'

const emptyItem = () => ({ key: crypto.randomUUID(), description: '', unit: 'pcs', quantity: '', received: '', remarks: '', unitPrice: '' })
const today = () => {
  const date = new Date()
  return new Date(date.valueOf() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
}

function Input({ label, children }) {
  return <label className="block"><span className="mb-1.5 block text-xs font-semibold">{label}</span>{children}</label>
}

function DocumentEditor({ record, client, initialType }) {
  const navigate = useNavigate()
  const [fields, setFields] = useState(() => ({
    type: record?.type || initialType, number: record?.number || '',
    date: (record?.type || initialType) === ACKNOWLEDGEMENT ? record?.date ?? '' : record?.date || today(),
    clientName: record?.clientName || client?.name || '', clientAddress: (record?.clientAddress || client?.address || '').replace(/\s+/g, ' '),
    customerId: record?.customerId || '', rfqNumber: record?.rfqNumber || '',
  }))
  const [items, setItems] = useState(() => record ? record.items.map(item => ({ ...item, key: crypto.randomUUID() })) : [emptyItem()])
  const [quoteCurrency, setQuoteCurrency] = useState(() => record?.details?.currency || 'PHP')
  const [includeSignature, setIncludeSignature] = useState(() => record?.details?.includeSignature === true)
  const [requestId] = useState(() => crypto.randomUUID())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const acknowledgement = fields.type === ACKNOWLEDGEMENT
  const billing = fields.type === BILLING
  const quote = fields.type === QUOTE
  const priced = billing || quote
  const draft = billing && record?.draft
  const missingPrices = billing && items.some(item => !item.unitPrice)
  const currency = quote && /^[A-Z]{3}$/.test(quoteCurrency) ? quoteCurrency : 'PHP'
  const total = priced && !missingPrices ? items.reduce((sum, item) => sum + (itemTotal(item) ?? 0n), 0n) : null
  const clients = useTrackingResource(trackingPath('/clients', { q: fields.clientName }))
  const options = clients.data?.data || []
  const sameClient = value => value?.trim().toLowerCase() === fields.clientName.trim().toLowerCase()
  const selectedClient = options.find(option => sameClient(option.name)) || (sameClient(client?.name) ? client : null)
  const customerId = (sameClient(record?.clientName) && record.customerId) || selectedClient?.customerCode || ''
  const back = record ? `/documents/${record.id}` : client ? `/documents/clients/${client.id}` : documentList(fields.type)
  const backLabel = record ? 'Document' : client ? 'Client history' : quote ? 'Quotes' : 'Documents'

  function change(field, value) { setFields(previous => ({ ...previous, [field]: value })) }
  function changeItem(index, field, value) { setItems(previous => previous.map((item, position) => position === index ? { ...item, [field]: value } : item)) }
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
        items: items.map(({ key, ...item }) => item),
        ...(record ? { version: record.version } : quote ? {} : { requestId }),
        details: quote ? { ...record?.details, currency: quoteCurrency, includeSignature } : { includeSignature },
      }
      const { data } = await trackingRequest(path, { method: record ? 'PUT' : 'POST', body })
      const billingEdit = !record && data.billingStatement ? `/documents/${data.billingStatement.id}/edit` : null
      navigate(billingEdit || `/documents/${data.id}`, { replace: true })
    } catch (failure) { setError(failure.message) }
    finally { setBusy(false) }
  }

  return <>
    <Link to={back} className="mb-4 inline-flex items-center gap-2 text-xs font-semibold subtle hover:text-brand-600"><ArrowLeft aria-hidden="true" size={15} />{backLabel}</Link>
    <PageHeader title={record ? `Edit ${labels[record.type].toLowerCase()}` : `New ${labels[fields.type].toLowerCase()}`} />
    {(record?.sourceDelivery || draft) && <div className="mb-4 space-y-1 text-sm subtle">
      {record?.sourceDelivery && <p>Copied from <Link className="font-semibold text-brand-600 hover:underline" to={`/documents/${record.sourceDelivery.id}`}>
        delivery receipt {record.sourceDelivery.number}
      </Link>.</p>}
      {draft && <p>Add unit prices and any billing-only items. You can save your progress as a draft.</p>}
    </div>}
    <form onSubmit={save} className="space-y-5">
      {error && <DocumentError message={error} />}
      <fieldset disabled={busy} className="space-y-5">
        <Card className="p-5">
          <h2 className="mb-4 font-display text-base font-bold">Document details</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Input label="Document type"><select className="field w-full" value={fields.type} disabled={Boolean(record)} onChange={event => change('type', event.target.value)}>
              {Object.entries(labels).map(([type, label]) => <option key={type} value={type}>{label}</option>)}
            </select></Input>
            {quote ? <Input label="Quote number"><input className="field w-full" value={fields.number} onChange={event => change('number', event.target.value)} required maxLength={20} pattern={documentNumberPattern} /></Input>
              : <Input label="Document ID"><input className="field w-full" value={fields.number} readOnly placeholder="Assigned when saved" /></Input>}
            <Input label={acknowledgement ? 'Date (optional)' : 'Date'}><input className="field w-full" type="date" value={fields.date} onChange={event => change('date', event.target.value)} min="1901-01-01" max="9999-12-31" required={!acknowledgement} /></Input>
            {quote ? <Input label="Customer ID"><input className="field w-full" value={fields.customerId} onChange={event => change('customerId', event.target.value)} maxLength={20} /></Input>
              : <Input label="Customer ID"><input className="field w-full" value={customerId} readOnly placeholder="Assigned when saved" /></Input>}
            <Input label="Client name"><input className="field w-full" list="document-client-names" value={fields.clientName} onChange={event => chooseClient(event.target.value)} required maxLength={120} />
              <datalist id="document-client-names">{options.map(option => <option key={option.id} value={option.name} />)}</datalist>
            </Input>
            <div className={priced ? 'lg:col-span-2' : 'lg:col-span-3'}><Input label="Client address"><input className="field w-full" value={fields.clientAddress} onChange={event => change('clientAddress', event.target.value)} maxLength={quote ? 240 : 180} /></Input></div>
            {billing && <Input label="RFQ number"><input className="field w-full" value={fields.rfqNumber} onChange={event => change('rfqNumber', event.target.value)} maxLength={36} /></Input>}
            {quote && <Input label="Currency"><input className="field w-full" value={quoteCurrency} onChange={event => setQuoteCurrency(event.target.value.toUpperCase())} maxLength={3} pattern="[A-Z]{3}" required /></Input>}
          </div>
        </Card>
        <Card className="overflow-hidden">
          <div className="flex items-center justify-between gap-3 px-5 py-4"><h2 className="font-display text-base font-bold">Line items</h2>
            <Button type="button" variant="secondary" icon={Plus} disabled={items.length >= maxItems} onClick={() => setItems(previous => [...previous, emptyItem()])}>Add item</Button>
          </div>
          <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-xs">
            <thead className="table-head"><tr>{['Description', 'Unit', 'Quantity', priced ? 'Unit price' : 'Received', priced ? 'Amount' : 'Remarks'].map(label => <th key={label} scope="col" className="px-3 py-3 font-bold">{label}</th>)}<th scope="col" className="px-3"><span className="sr-only">Remove</span></th></tr></thead>
            <tbody>{items.map((item, index) => <tr key={item.key} className="table-row border-t align-top">
              <td className="w-2/5 p-3"><textarea className="field min-h-[62px] w-full py-2" aria-label={`Item ${index + 1} description`} value={item.description} onChange={event => changeItem(index, 'description', event.target.value)} maxLength={1500} required /></td>
              <td className="w-20 p-3"><input className="field w-full" aria-label={`Item ${index + 1} unit`} value={item.unit} onChange={event => changeItem(index, 'unit', event.target.value)} maxLength={16} required /></td>
              <td className="w-28 p-3"><input className="field w-full" inputMode="decimal" aria-label={`Item ${index + 1} quantity`} value={item.quantity} onChange={event => changeItem(index, 'quantity', event.target.value)} maxLength={8} required /></td>
              <td className="w-32 p-3"><input className="field w-full" inputMode="decimal" aria-label={`Item ${index + 1} ${priced ? 'unit price' : 'received'}`} value={priced ? item.unitPrice : item.received} onChange={event => changeItem(index, priced ? 'unitPrice' : 'received', event.target.value)} maxLength={priced ? 10 : 8} required={priced && !draft} /></td>
              <td className="min-w-28 p-3">{priced ? <span className="whitespace-nowrap font-semibold tabular-nums">{amount(itemTotal(item), currency)}</span> :
                <textarea className="field min-h-[62px] w-full py-2" aria-label={`Item ${index + 1} remarks`} value={item.remarks} onChange={event => changeItem(index, 'remarks', event.target.value)} maxLength={160} />}</td>
              <td className="p-3"><IconButton type="button" icon={Trash2} label={`Remove item ${index + 1}`} disabled={items.length === 1} className="disabled:opacity-40" onClick={() => setItems(previous => previous.filter((_, position) => position !== index))} /></td>
            </tr>)}</tbody>
          </table></div>
          {priced && <div className="flex justify-between border-t divider px-5 py-4 text-sm font-semibold"><span>{quote ? 'Quote total' : 'Total amount due'}</span><span className="tabular-nums">{amount(total, currency)}</span></div>}
        </Card>
        <Card className="p-5">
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
      <div className="flex justify-end gap-2">
        <Button variant="secondary" type="button" onClick={() => navigate(back)} disabled={busy}>Cancel</Button>
        <Button type="submit" icon={Save} loading={busy}>{draft ? missingPrices ? 'Save draft' : 'Save billing statement' : record ? 'Save changes'
          : fields.type === DELIVERY ? 'Save receipt and create billing draft' : `Save ${labels[fields.type].toLowerCase()}`}</Button>
      </div>
    </form>
  </>
}

export default function DocumentForm() {
  const { id } = useParams()
  const [query] = useSearchParams()
  const clientId = query.get('client')
  const requestedType = query.get('type')
  const resource = useTrackingResource(id ? `/documents/${id}` : clientId ? `/clients/${clientId}` : null)
  if (resource.loading) return <LoadingSkeleton rows={5} />
  if (resource.error) return <DocumentError message={resource.error} onRetry={resource.reload} />
  const record = id ? resource.data.data : null
  if (record?.imported) return <DocumentError message="This record comes from a historical workbook." />
  const initialType = Object.hasOwn(labels, requestedType) ? requestedType : DELIVERY
  return <DocumentEditor key={id ?? `${clientId}-${initialType}`} record={record} client={id ? null : resource.data?.data} initialType={initialType} />
}
