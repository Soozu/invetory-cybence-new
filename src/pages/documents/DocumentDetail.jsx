import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { ArrowDownToLine, ArrowLeft, FileSpreadsheet, FileText } from 'lucide-react'
import { Badge, Button, Card, LoadingSkeleton, Modal, PageHeader } from '../../components/ui.jsx'
import { DocumentActions, DocumentError } from './DocumentActions.jsx'
import { amount, BILLING, QUOTE, documentDate, documentList, downloadExport, getExport, itemTotal, labels, useTrackingResource } from './documentTracking.js'

function ExportPreview({ preview, close }) {
  const [url, setUrl] = useState('')
  const { blob, filename, format, html } = preview
  const pdf = format === 'pdf'
  const label = pdf ? 'PDF' : 'Excel'

  useEffect(() => {
    if (!pdf) return
    const link = URL.createObjectURL(blob)
    setUrl(link)
    return () => URL.revokeObjectURL(link)
  }, [blob, pdf])

  return <Modal open onOpenChange={open => { if (!open) close() }} title={`${label} preview`} description={filename} width="max-w-6xl"
    footer={<Button icon={ArrowDownToLine} onClick={() => downloadExport(preview)}>Download {label}</Button>}>
    {pdf ? url && <iframe title="Document PDF" src={url} className="h-[65vh] w-full rounded-lg border divider bg-white" />
      : <iframe title="Excel worksheet" sandbox="" srcDoc={html} className="h-[65vh] w-full rounded-lg border divider bg-white" />}
  </Modal>
}

function LineItems({ record }) {
  const quote = record.type === QUOTE
  const priced = record.type === BILLING || quote
  const columns = priced ? ['Description', 'Unit', 'Quantity', 'Unit price', 'Amount'] : ['Description', 'Unit', 'Quantity', 'Received', 'Remarks']
  const format = cents => amount(cents, record.currency)
  const totalLabel = quote ? 'Quote total' : record.imported ? 'Recorded total' : 'Total amount due'
  return <Card className="overflow-hidden">
    <div className="border-b divider px-5 py-4"><h2 className="font-display text-base font-bold">Line items</h2></div>
    <div role="region" aria-label="Line items table" tabIndex={0} className="overflow-x-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500">
      <table className="w-full min-w-[640px] table-fixed text-left text-[13px] [overflow-wrap:anywhere]">
        <colgroup>
          <col className="w-14" />
          <col />
          <col className="w-20" />
          <col className="w-20" />
          <col className={priced ? 'w-32' : 'w-24'} />
          <col className={priced ? 'w-36' : 'w-40'} />
        </colgroup>
        <thead className="table-head"><tr>
          <th scope="col" aria-label="Item number" className="px-4 py-3 text-xs font-bold">No.</th>
          {columns.map(label => <th key={label} scope="col" className="px-4 py-3 text-xs font-bold">{label}</th>)}
        </tr></thead>
        <tbody>{record.items.map((item, index) => <tr key={index} className="table-row border-t align-top">
          <th scope="row" className="px-4 py-3 font-semibold tabular-nums">{index + 1}</th>
          <td className="whitespace-pre-wrap px-4 py-3 font-medium">{item.description}</td>
          <td className="px-4 py-3">{item.unit || '—'}</td><td className="px-4 py-3 tabular-nums">{item.quantity || '—'}</td>
          {priced ? <>
            <td className="px-4 py-3 tabular-nums">{item.unitPrice ? (record.imported ? item.unitPrice : format(Math.round(Number(item.unitPrice) * 100))) : '—'}</td>
            <td className="px-4 py-3 tabular-nums">{record.imported ? item.amount || '—' : format(itemTotal(item))}</td>
          </> : <>
            <td className="px-4 py-3 tabular-nums">{item.received || '—'}</td>
            <td className="whitespace-pre-wrap px-4 py-3">{item.remarks || '—'}</td>
          </>}
        </tr>)}</tbody>
      </table>
    </div>
    {priced && <div className="flex flex-wrap justify-between gap-2 border-t divider px-5 py-4 font-semibold"><span>{totalLabel}</span><span className="tabular-nums">{format(record.totalCents)}</span></div>}
  </Card>
}

export default function DocumentDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { state } = useLocation()
  const resource = useTrackingResource(`/documents/${id}`)
  const [preview, setPreview] = useState(null)
  const [pending, setPending] = useState('')
  const [error, setError] = useState('')
  if (resource.loading) return <LoadingSkeleton rows={5} />
  if (resource.error) return <DocumentError message={resource.error} onRetry={resource.reload} />
  const record = resource.data.data
  const quote = record.type === QUOTE
  const list = state?.documentList || documentList(record.type)
  const listState = state?.folderList ? { folderList: state.folderList } : undefined
  const listLabel = list.startsWith('/documents/clients/') ? 'Client folder' : quote && !state?.documentList ? 'Quotes' : 'Documents'
  const documentLabel = [labels[record.type], record.number].filter(Boolean).join(' ')
  const subtitle = [record.name && documentLabel, record.imported && 'Record from a client workbook'].filter(Boolean).join(' · ')
  const details = record.details ?? {}
  const metadata = [
    ['Date', documentDate(record)], ['Customer ID', record.customerId],
    ['RFQ', record.rfqNumber || (quote ? '' : record.reference)],
    ['Delivery receipt', record.sourceDelivery && <Link to={`/documents/${record.sourceDelivery.id}`} state={state} className="text-brand-600 hover:underline">{record.sourceDelivery.number || 'Open receipt'}</Link>],
    ['Billing statement', record.billingStatement && <Link to={`/documents/${record.billingStatement.id}`} state={state} className="text-brand-600 hover:underline">{record.billingStatement.number || 'Open statement'}</Link>],
    ['Workbook', record.sourceWorkbook], ['Worksheet', record.sourceSheet],
    ...(!record.imported ? [['Company signature', details.includeSignature ? 'E-sign' : 'No e-sign']] : []),
    ...(quote ? [
      ['Currency', record.currency],
      ['Recorded payment terms', details.paymentTerms], ['Recorded delivery terms', details.deliveryTerms],
    ] : []),
  ]

  async function openPreview(format) {
    setPending(format)
    setError('')
    try { setPreview({ format, ...await getExport(record, format) }) }
    catch (failure) { setError(failure.message) }
    finally { setPending('') }
  }

  return <>
    <Link to={list} state={listState} className="mb-4 inline-flex items-center gap-2 text-xs font-semibold subtle hover:text-brand-600"><ArrowLeft aria-hidden="true" size={15} />{listLabel}</Link>
    <PageHeader title={<span className="[overflow-wrap:anywhere]">{record.name || documentLabel}</span>}
      subtitle={subtitle}
      actions={<>
        {record.archivedAt && <Badge>Archived</Badge>}
        {record.draft ? <>
          <Badge tone="warning">Draft</Badge>
          <Button onClick={() => navigate(`/documents/${id}/edit`, { state })}>Continue billing</Button>
        </> : <>
          <Button variant="secondary" icon={FileText} loading={pending === 'pdf'} disabled={Boolean(pending)} onClick={() => openPreview('pdf')}>Preview PDF</Button>
          <Button variant="secondary" icon={FileSpreadsheet} loading={pending === 'excel'} disabled={Boolean(pending)} onClick={() => openPreview('excel')}>Preview Excel</Button>
        </>}
        <DocumentActions detail record={record} onChanged={resource.reload} onDeleted={() => navigate(list, { state: listState })} navigationState={state} />
      </>} />
    {record.draft && <p className="mb-4 text-sm subtle">Enter a unit price for every item to export this statement.</p>}
    {error && <div className="mb-4"><DocumentError message={error} /></div>}
    <div className="mb-5 grid gap-4 [overflow-wrap:anywhere] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
      <Card className="px-5 py-4">
        <h2 className="mb-3 font-display text-base font-bold">Client</h2>
        <Link to={`/documents/clients/${record.clientId}`} state={listState} className="text-sm font-semibold text-brand-600 hover:underline dark:text-brand-500">{record.clientName}</Link>
        {record.clientAddress && <p className="mt-2 whitespace-pre-line text-sm subtle">{record.clientAddress}</p>}
      </Card>
      <Card className="px-5 py-4">
        <h2 className="mb-3 font-display text-base font-bold">Document details</h2>
        <dl className="grid gap-4 text-sm sm:grid-cols-2">{metadata.filter(([, value]) => Boolean(value)).map(([label, value]) => <div key={label}>
          <dt className="text-xs subtle">{label}</dt><dd className="mt-1 font-medium">{value}</dd>
        </div>)}</dl>
      </Card>
    </div>
    <LineItems record={record} />
    {quote && details.notes && <Card className="mt-5 p-5">
      <h2 className="mb-3 font-display text-base font-bold">Quote notes</h2>
      <p className="whitespace-pre-wrap text-sm [overflow-wrap:anywhere]">{details.notes}</p>
    </Card>}
    {preview && <ExportPreview preview={preview} close={() => setPreview(null)} />}
  </>
}
