import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, CheckCircle2, Download, Pencil, Plus, ReceiptText, X } from 'lucide-react'
import ScanDocumentButton from '../../components/DocumentScanner.jsx'
import ServerPagination from '../../components/ServerPagination.jsx'
import { Button, IconButton, PageHeader } from '../../components/ui.jsx'
import { pesoAmount } from '../../lib/format.js'
import { receiptFilename, verifyReceiptDownload } from '../../lib/purchaseReceipt.js'
import { DocumentError } from './DocumentActions.jsx'
import { SearchField } from './TrackingFilters.jsx'
import { downloadExport, trackingPath, trackingRequest, useTrackingResource } from './documentTracking.js'
import PurchaseReceiptForm from './PurchaseReceiptForm.jsx'
import './receiptRegister.css'

const shortDate = new Intl.DateTimeFormat('en-PH', { timeZone:'UTC', month:'short', day:'numeric' })
const emptyFilters = { q:'', year:'', from:'', to:'' }

function ReceiptTable({ payload, filtered, clear, open, canScan }) {
  const [downloading, setDownloading] = useState('')
  const [error, setError] = useState('')

  async function download(row) {
    setDownloading(row.id)
    setError('')
    try {
      const blob = await trackingRequest('/receipts/' + row.id + '/scan', { responseType:'blob', timeoutMs:60000 })
      await verifyReceiptDownload(blob)
      downloadExport({ blob, filename:receiptFilename(row) })
    } catch (failure) { setError(failure.message) }
    finally { setDownloading('') }
  }

  const count = payload.pagination.total
  return <>
    {error && <DocumentError message={error}/>}
    <div className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-4 sm:px-5">
      <h2 className="font-display text-base font-bold tracking-tight">{count} {count === 1 ? 'receipt' : 'receipts'}</h2>
      <div className="flex flex-wrap items-baseline gap-x-3">
        <span className="text-xs font-medium subtle">{filtered ? 'Matching purchases' : 'Total purchases'}</span>
        <strong className="font-display text-xl tracking-tight tabular-nums">{pesoAmount(payload.totalAmount)}</strong>
      </div>
    </div>
    <table aria-label="Cybence purchase receipts" className="receipt-table">
      <thead className="table-head"><tr>
        <th scope="col">Year</th><th scope="col">Date</th><th scope="col">Supplier &amp; purchase</th>
        <th scope="col">Receipt no.</th><th scope="col" className="text-right">Amount</th>
        <th scope="col" className="text-center">Scan</th><th scope="col"><span className="sr-only">Edit</span></th>
      </tr></thead>
      <tbody>
        {payload.data.map(row => <tr key={row.id} className="table-row">
          <td className="receipt-year">{row.year}</td>
          <td className="receipt-date"><time dateTime={row.date}>{shortDate.format(new Date(row.date + 'T00:00:00Z'))}</time></td>
          <td className="receipt-supplier"><strong>{row.supplier}</strong>
            {row.details && <p className="mt-1 whitespace-pre-wrap text-xs subtle">{row.details}</p>}
          </td>
          <td className="receipt-reference">{row.receiptNumber || '—'}</td>
          <td className="receipt-amount">{pesoAmount(row.amount)}</td>
          <td className="receipt-pdf">
            {row.hasScan ? <Button variant="ghost" size="sm" icon={Download} title="Download receipt PDF"
              className="!text-[var(--accent)]" disabled={!!downloading} loading={downloading === row.id} onClick={() => download(row)}>PDF</Button>
              : canScan ? <ScanDocumentButton singleReceipt allowPrinter onReceipts={batches => open(row, batches)}/> : '—'}
          </td>
          <td className="receipt-edit"><IconButton label={'Edit receipt from ' + row.supplier} icon={Pencil} onClick={() => open(row)}/></td>
        </tr>)}
      </tbody>
    </table>
    {!count && <div className="flex flex-col items-center gap-2 border-t divider px-5 py-12 text-center">
      <ReceiptText aria-hidden="true" className="mb-2 text-[var(--accent)]" size={36} strokeWidth={1.5}/>
      <h3 className="font-display text-base font-bold">{filtered ? 'No matching receipts' : 'Add your first purchase'}</h3>
      {filtered ? <Button variant="secondary" onClick={clear}>Clear filters</Button>
        : <p className="max-w-sm text-sm leading-relaxed subtle">{canScan ? 'Scan an old receipt or enter it by hand.' : 'Choose New receipt to enter a purchase.'} Use the date on the receipt to file it under the right year.</p>}
    </div>}
  </>
}

export default function ReceiptRegister() {
  const [search, setSearch] = useState('')
  const [filters, setFilters] = useState(emptyFilters)
  const [page, setPage] = useState(1)
  const [item, setItem] = useState(null)
  const [notice, setNotice] = useState('')
  const [options, setOptions] = useState(null)
  const resource = useTrackingResource(trackingPath('/receipts', { ...filters, page }))
  const payload = resource.data
  // Keep scan controls mounted while a new search is loading.
  useEffect(() => {
    if (payload) setOptions({ years:payload.years, policy:payload.policy })
  }, [payload])
  const canScan = options?.policy.extensions.includes('pdf')
  const filtered = Object.values(filters).some(Boolean)
  const { year, from, to } = filters

  useEffect(() => {
    if (filters.q === search.trim()) return
    const timer = setTimeout(() => {
      setFilters(current => ({ ...current, q:search.trim() }))
      setPage(1)
    }, 300)
    return () => clearTimeout(timer)
  }, [search, filters.q])

  function apply(values) {
    setFilters(current => ({ ...current, ...values }))
    setPage(1)
    setNotice('')
  }
  function clear() {
    setSearch('')
    apply(emptyFilters)
  }
  function open(row = null, batches = []) {
    setItem({ row, batches, index:0, saved:0, policy:options.policy })
    setNotice('')
  }
  function advance(didSave = false) {
    setItem(current => current.index + 1 < current.batches.length
      ? { ...current, index:current.index + 1, saved:current.saved + Number(didSave) } : null)
  }
  function saved(row) {
    const batch = item.batches.length > 1
    if (!item.row || item.row.date !== row.date) {
      setSearch('')
      apply(batch ? emptyFilters : { ...emptyFilters, year:row.year })
    }
    setNotice(batch ? (item.saved + 1) + ' of ' + item.batches.length + ' receipts saved.'
      : row.supplier + ' saved under ' + row.year + '.')
    resource.reload()
    advance(true)
  }

  return <div className="purchase-register min-w-0">
    <Link to="/documents" className="mb-3 inline-flex items-center gap-1.5 text-xs font-semibold subtle hover:underline">
      <ArrowLeft size={14}/>Documents
    </Link>
    <PageHeader title="Purchase receipts" subtitle="Track what Cybence bought by supplier and purchase date." actions={<>
      <Button variant={canScan ? 'secondary' : 'primary'} icon={Plus} disabled={!options} onClick={() => open()}>New receipt</Button>
      {canScan && <ScanDocumentButton allowPrinter onReceipts={batches => open(null,batches)}/>}
    </>}/>
    {notice && <div role="status" className="mb-3 flex items-center gap-2 rounded-xl bg-emerald-500/10 px-4 py-1 text-sm text-emerald-800 dark:text-emerald-300">
      <CheckCircle2 size={17} className="shrink-0"/><span className="[overflow-wrap:anywhere]">{notice}</span>
      <IconButton className="ml-auto" icon={X} label="Dismiss" onClick={() => setNotice('')}/>
    </div>}
    <section className="panel overflow-hidden" aria-label="Purchase register">
      <div className="receipt-filters border-b divider p-4 sm:p-5">
        <SearchField label="Search receipts" value={search} onChange={value => { setSearch(value); setNotice('') }}
          placeholder="Supplier, receipt no. or item" maxLength={191}/>
        <label>Year
          <select className="field mt-1.5 block" value={year} onChange={event => apply({ year:event.target.value, from:'', to:'' })}>
            <option value="">All years</option>
            {[...new Set([year, ...(options?.years || [])])].filter(Boolean).sort().reverse().map(value => <option key={value}>{value}</option>)}
          </select>
        </label>
        <label>From
          <input className="field mt-1.5 block" type="date" min="1900-01-01" max={to || '9999-12-31'} value={from}
            onChange={event => apply({ year:'', from:event.target.value })}/>
        </label>
        <label>To
          <input className="field mt-1.5 block" type="date" min={from || '1900-01-01'} max="9999-12-31" value={to}
            onChange={event => apply({ year:'', to:event.target.value })}/>
        </label>
        <Button variant="ghost" className="mb-1" disabled={!filtered && !search} onClick={clear}>Clear</Button>
      </div>
      {resource.loading && <div role="status" className="p-8 text-center text-sm subtle">Loading purchases…</div>}
      {resource.error && <div className="p-4"><DocumentError message={resource.error} onRetry={resource.reload}/></div>}
      {payload && <>
        <ReceiptTable payload={payload} filtered={filtered} clear={clear} open={open} canScan={canScan}/>
        {payload.pagination.totalPages > 1 && <ServerPagination pagination={payload.pagination} page={page} onChange={setPage}/>}
      </>}
    </section>
    {item && <PurchaseReceiptForm key={item.index} item={item} saved={saved} skip={() => advance()} close={() => setItem(null)}/>}
  </div>
}
