import { useRef, useState } from 'react'
import { supportsCompanyArchive } from '../../lib/apiFeatures.js'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Building2, FileSpreadsheet, FileText, ListOrdered } from 'lucide-react'
import { Badge, Button, Card, LoadingSkeleton, PageHeader } from '../../components/ui.jsx'
import { useInventory } from '../../context/InventoryContext.jsx'
import { DocumentActions, DocumentError } from './DocumentActions.jsx'
import DocumentExportPreview from './DocumentExportPreview.jsx'
import { amount, BILLING, QUOTE, documentDate, documentList, downloadExport, getExport, itemTotal, labels, useTrackingResource } from './documentTracking.js'

function LineItems({ record, products }) {
  const quote = record.type === QUOTE
  const priced = record.type === BILLING || quote
  const format = cents => amount(cents, record.currency)
  const fields = [
    { label: 'Unit', value: item => item.unit || '—' },
    { label: 'Quantity', value: item => item.quantity || '—' },
    ...(priced ? [
      {
        label: 'Unit price', numeric: true,
        value: item => {
          if (!item.unitPrice) return '—'
          return record.imported ? item.unitPrice : format(Math.round(Number(item.unitPrice) * 100))
        },
      },
      { label: 'Amount', numeric: true, value: item => record.imported ? item.amount || '—' : format(itemTotal(item)) },
    ] : [
      { label: 'Received', value: item => item.received || '—' },
      { label: 'Remarks', value: item => item.remarks || '—' },
    ]),
  ]
  const totalLabel = quote ? 'Quote total' : record.imported ? 'Recorded total' : 'Total amount due'
  return <Card className="overflow-hidden [container:lines/inline-size]">
    <div className="flex items-center gap-3 border-b divider px-4 py-4 sm:px-5">
      <ListOrdered aria-hidden="true" size={19} className="text-[var(--accent)]" />
      <h2 className="font-display text-base font-bold">Line items</h2>
      <span className="rounded-md bg-[var(--hover)] px-2 py-0.5 text-xs font-semibold tabular-nums subtle">{record.items.length}</span>
    </div>
    <div role="region" aria-label="Line items table">
      <table className="w-full table-fixed text-left text-[13px] [overflow-wrap:anywhere] [@container_lines_(width<45rem)]:block">
        <colgroup className="[@container_lines_(width<45rem)]:hidden">
          <col className="w-14" />
          <col />
          <col className="w-20" />
          <col className="w-24" />
          <col className={priced ? 'w-32' : 'w-24'} />
          <col className={priced ? 'w-36' : 'w-40'} />
        </colgroup>
        <thead className="table-head [@container_lines_(width<45rem)]:sr-only"><tr>
          <th scope="col" aria-label="Item number" className="px-4 py-3 text-xs font-bold">No.</th>
          <th scope="col" className="px-4 py-3 text-xs font-bold">Description</th>
          {fields.map(field => <th key={field.label} scope="col" className={`px-4 py-3 text-xs font-bold ${field.numeric ? 'text-right' : ''}`}>{field.label}</th>)}
        </tr></thead>
        <tbody className="[@container_lines_(width<45rem)]:block">{record.items.map((item, index) => <tr key={index} className="border-t divider align-top first:border-t-0 hover:bg-[var(--surface-muted)] [@container_lines_(width<45rem)]:grid [@container_lines_(width<45rem)]:grid-cols-2 [@container_lines_(width<45rem)]:gap-3 [@container_lines_(width<45rem)]:p-4">
          <th scope="row" className="col-span-2 font-semibold tabular-nums subtle [@container_lines_(min-width:45rem)]:px-4 [@container_lines_(min-width:45rem)]:py-3">
            <span className="[@container_lines_(min-width:45rem)]:hidden">Item </span>{index + 1}
          </th>
          <td className="col-span-2 whitespace-pre-wrap font-semibold [@container_lines_(min-width:45rem)]:px-4 [@container_lines_(min-width:45rem)]:py-3">
            {item.description}
            {Array.isArray(item.serialNumbers) && item.serialNumbers.map(serial => <div key={serial} className="mt-1 text-xs font-normal subtle">S/N: {serial}</div>)}
            {products.has(item.productId) && <Link to={`/products/${item.productId}`} className="mt-1 block w-fit max-w-full text-xs font-semibold text-brand-600 hover:underline dark:text-brand-400">
              {products.get(item.productId).sku}
            </Link>}
          </td>
          {fields.map(field => <td key={field.label} className={`whitespace-pre-wrap tabular-nums [@container_lines_(min-width:45rem)]:px-4 [@container_lines_(min-width:45rem)]:py-3 ${
            field.numeric ? '[@container_lines_(min-width:45rem)]:text-right last:font-semibold' : ''
          }`}>
            <span aria-hidden="true" className="mb-1 block text-xs font-normal subtle [@container_lines_(min-width:45rem)]:hidden">{field.label}</span>
            {field.value(item)}
          </td>)}
        </tr>)}</tbody>
      </table>
    </div>
    {priced && <div className="flex flex-wrap items-center justify-between gap-2 border-t divider bg-[var(--surface-muted)] px-5 py-4 font-bold [overflow-wrap:anywhere]"><span>{totalLabel}</span><span className="text-lg tabular-nums">{format(record.totalCents)}</span></div>}
  </Card>
}

export default function DocumentDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { state } = useLocation()
  const { products, warehouses } = useInventory()
  const resource = useTrackingResource(`/documents/${id}`)
  const [preview, setPreview] = useState(null)
  const [excel, setExcel] = useState(null)
  const downloading = excel?.id === id && excel.loading
  const previewTrigger = useRef(null)
  if (resource.loading) return <LoadingSkeleton rows={5} />
  if (resource.error) return <DocumentError message={resource.error} onRetry={resource.reload} />
  const record = resource.data.data
  const quote = record.type === QUOTE
  const list = state?.documentList || documentList(record.type)
  const listState = state?.folderList ? { folderList: state.folderList } : undefined
  const fromFolder = list.startsWith('/documents/clients/') || new URLSearchParams(list.split('?')[1]).has('folder')
  const listLabel = fromFolder ? 'Client folder' : quote && !state?.documentList ? 'Quotes' : 'Documents'
  const documentLabel = [labels[record.type], record.number].filter(Boolean).join(' ')
  const subtitle = [record.name && documentLabel, record.imported && 'Record from a client workbook'].filter(Boolean).join(' · ')
  const details = record.details ?? {}
  const stockWarehouse = warehouses.find(warehouse => warehouse.id === details.stockWarehouseId)
  const metadata = [
    ['Date', documentDate(record)], ['Customer ID', record.customerId],
    ['RFQ', record.rfqNumber || (quote ? '' : record.reference)],
    ['Delivery receipt', record.sourceDelivery && <Link to={`/documents/${record.sourceDelivery.id}`} state={state} className="text-brand-600 hover:underline">{record.sourceDelivery.number || 'Open receipt'}</Link>],
    ['Delivery revision', record.sourceDeliveryVersion],
    ['Corrects', record.correctionOf && <Link to={`/documents/${record.correctionOf.id}`} state={state} className="text-brand-600 hover:underline">{record.correctionOf.number || 'Open original'}</Link>],
    ['Original revision', record.correctionOfVersion],
    ['Issued revision', record.issuedVersion],
    ['Billing statement', record.billingStatement && <Link to={`/documents/${record.billingStatement.id}`} state={state} className="text-brand-600 hover:underline">{record.billingStatement.number || 'Open statement'}</Link>],
    ['Stock issued from', details.stockWarehouseId && (stockWarehouse?.name || 'Recorded warehouse')],
    ['Workbook', record.sourceWorkbook], ['Worksheet', record.sourceSheet],
    ...(!record.imported ? [['Company signature', details.includeSignature ? (record.issuedAt ? 'Included' : 'Included on issue') : 'Omitted']] : []),
    ...(quote ? [
      ['Currency', record.currency],
      ['Recorded payment terms', details.paymentTerms], ['Recorded delivery terms', details.deliveryTerms],
    ] : []),
  ]

  async function downloadExcel() {
    const request = { id, loading: true }
    setExcel(request)
    try {
      downloadExport(await getExport(record, 'excel'))
      setExcel(current => current === request ? null : current)
    } catch (failure) {
      setExcel(current => current === request ? { id, error: failure.message || 'Could not download the Excel file.' } : current)
    }
  }

  async function openPreview(trigger) {
    if (trigger) previewTrigger.current = trigger
    const request = Symbol()
    setPreview({ request, documentId: id })
    try {
      const exported = await getExport(record, 'pdf')
      setPreview(current => current?.request === request ? { ...current, ...exported } : current)
    } catch (failure) {
      setPreview(current => current?.request === request ? { ...current, error: failure.message } : current)
    }
  }

  return <>
    <Link to={list} state={listState} className="mb-4 inline-flex items-center gap-2 text-xs font-semibold subtle hover:text-brand-600"><ArrowLeft aria-hidden="true" size={15} />{listLabel}</Link>
    <PageHeader title={<span className="[overflow-wrap:anywhere]">{record.name || documentLabel}</span>}
      subtitle={subtitle}
      actions={<>
        {record.archivedAt && <Badge>Archived</Badge>}
        {record.issuedAt && <Badge>Issued</Badge>}
        {(record.stockPosted || details.stockWarehouseId) && <Badge tone="Completed">Stock deducted</Badge>}
        {record.draft ? <>
          <Badge tone="warning">Draft</Badge>
          <Button onClick={() => navigate(`/documents/${id}/edit`, { state })}>Continue billing</Button>
        </> : <>
          <Button variant="secondary" icon={FileText} aria-haspopup="dialog" onClick={event => openPreview(event.currentTarget)}>Preview PDF</Button>
          <Button variant="secondary" icon={FileSpreadsheet} loading={downloading} onClick={downloadExcel}>
            {downloading ? 'Preparing Excel…' : 'Download Excel'}
          </Button>
        </>}
        <DocumentActions detail record={record} onChanged={resource.reload} onDeleted={() => navigate(list, { state: listState })} navigationState={state} />
      </>} />
    {excel?.id === id && excel.error && <div className="mb-4"><DocumentError message={excel.error} onRetry={downloadExcel} /></div>}
    {supportsCompanyArchive && record.archivePdfPending && <div className="mb-4 flex flex-wrap items-center gap-3 text-sm subtle" role="status">
      <span>{record.archivePdfError
        ? `Company Archive PDF will retry automatically. ${record.archivePdfError}`
        : 'Preparing the PDF for Company Archive.'}</span>
      <Button size="sm" variant="secondary" onClick={resource.reload}>Check status</Button>
    </div>}
    {record.draft && <p className="mb-4 text-sm subtle">Enter a unit price for every item to export this statement.</p>}
    <div className="mb-5 grid gap-4 [overflow-wrap:anywhere] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
      <Card className="px-5 py-4">
        <h2 className="mb-4 flex items-center gap-2 font-display font-bold"><Building2 aria-hidden="true" size={18} className="text-[var(--accent)]" />Client</h2>
        <Link to={`/documents/clients/${record.clientId}`} state={listState} className="font-display text-lg font-bold leading-snug text-[var(--accent)] hover:underline">{record.clientName}</Link>
        {record.clientAddress && <p className="mt-2 whitespace-pre-line text-sm leading-relaxed subtle">{record.clientAddress}</p>}
      </Card>
      <Card className="px-5 py-4">
        <h2 className="mb-4 flex items-center gap-2 font-display font-bold"><FileText aria-hidden="true" size={18} className="text-[var(--accent)]" />Document details</h2>
        <dl className="grid gap-4 text-sm min-[390px]:grid-cols-2">{metadata.filter(([, value]) => Boolean(value)).map(([label, value]) => <div key={label}>
          <dt className="text-xs subtle">{label}</dt><dd className="mt-1 font-semibold">{value}</dd>
        </div>)}</dl>
      </Card>
    </div>
    <LineItems record={record} products={new Map(products.map(product => [product.id, product]))} />
    {quote && details.notes && <Card className="mt-5 p-5">
      <h2 className="mb-3 font-display text-base font-bold">Quote notes</h2>
      <p className="whitespace-pre-wrap text-sm [overflow-wrap:anywhere]">{details.notes}</p>
    </Card>}
    {preview?.documentId === id && <DocumentExportPreview preview={preview} documentLabel={record.name || documentLabel}
      close={() => setPreview(null)} retry={() => openPreview()} restoreFocus={() => previewTrigger.current?.focus()} />}
  </>
}
