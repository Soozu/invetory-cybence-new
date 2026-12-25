import { useState } from 'react'
import { Download, Plus, Trash2, Upload } from 'lucide-react'
import ServerTable from '../../components/ServerTable.jsx'
import { Button, Card, LoadingSkeleton, Modal, PageHeader } from '../../components/ui.jsx'
import { DocumentError } from './DocumentActions.jsx'
import { DateFilters, SearchField, SortField } from './TrackingFilters.jsx'
import { downloadExport, trackingPath, trackingRequest, useTrackingResource } from './documentTracking.js'

const registers = { EXPENSES: 'Expenses', 'SALES INVOICE': 'Sales invoices', 'SERVICE INVOICE': 'Service invoices' }
const receiptTypes = ['Sales invoice', 'Service invoice', 'Collection receipt', 'Delivery receipt', 'Cash invoice', 'Order slip', 'Quotation']

function ReceiptField({ label, ...input }) {
  return <label className="block text-sm font-semibold">
    {label}
    <input className="field mt-1 w-full" {...input} />
  </label>
}

function ReceiptForm({ register, saved, close }) {
  const [requestKey] = useState(() => crypto.randomUUID())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event) {
    event.preventDefault()
    const fields = Object.fromEntries(new FormData(event.currentTarget))
    setBusy(true)
    setError('')
    try {
      await trackingRequest('/receipts', { method: 'POST', body: { ...fields, register, requestKey } })
      saved()
    } catch (failure) { setError(failure.message) }
    finally { setBusy(false) }
  }

  return <Modal open title="New receipt entry" description={registers[register]} onOpenChange={open => { if (!open && !busy) close() }}>
    <form onSubmit={submit} className="space-y-4">
      {error && <DocumentError message={error} />}
      <fieldset disabled={busy} className="grid gap-4 sm:grid-cols-2">
        <ReceiptField label="Date" name="date" type="date" min="1901-01-01" max="9999-12-31" />
        <ReceiptField label="Company" name="company" maxLength={255} required />
        {register === 'EXPENSES' && <ReceiptField label="DR no." name="deliveryNumber" maxLength={100} />}
        <ReceiptField label="Receipt #" name="receiptNumber" maxLength={100} />
        {register === 'EXPENSES' && <>
          <ReceiptField label="Receipt type" name="receiptType" maxLength={100} list="receipt-register-types" />
          <datalist id="receipt-register-types">{receiptTypes.map(type => <option key={type} value={type} />)}</datalist>
        </>}
        <ReceiptField label="Amount" name="amount" inputMode="decimal" pattern="-?[0-9]{1,12}(\.[0-9]{1,2})?" placeholder="0.00" />
        <label className="block text-sm font-semibold sm:col-span-2">Details
          <textarea className="field mt-1 min-h-20 w-full py-2" name="details" maxLength={2000} />
        </label>
      </fieldset>
      <div className="flex justify-end"><Button type="submit" loading={busy}>Save receipt</Button></div>
    </form>
  </Modal>
}

export default function ReceiptRegister() {
  const [register, setRegister] = useState('EXPENSES')
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [filters, setFilters] = useState({ from: '', to: '', receiptType: '' })
  const [sort, setSort] = useState('newest')
  const [page, setPage] = useState(1)
  const [adding, setAdding] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [working, setWorking] = useState('')
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  const resource = useTrackingResource(trackingPath('/receipts', { register, q: query, page, sort, ...filters }))

  function clearFilters() {
    setSearch(''); setQuery(''); setPage(1)
    setFilters({ from: '', to: '', receiptType: '' })
  }
  const columns = [
    { key: 'date', label: 'Date', render: row => row.date?.slice(0, 10) || '—' },
    { key: 'company', label: 'Company' },
    ...(register === 'EXPENSES' ? [{ key: 'deliveryNumber', label: 'DR no.' }] : []),
    { key: 'receiptNumber', label: 'Receipt #' },
    ...(register === 'EXPENSES' ? [{ key: 'receiptType', label: 'Receipt type' }] : []),
    { key: 'amount', label: 'Amount' },
    { key: 'details', label: 'Details' },
    { key: 'actions', label: 'Actions', render: row => <Button size="sm" variant="secondary" icon={Trash2} onClick={() => {
      setDeleteError('')
      setDeleteTarget(row)
    }}>Delete</Button> },
  ]

  async function deleteReceipt() {
    setDeleting(true)
    setDeleteError('')
    try {
      await trackingRequest(`/receipts/${deleteTarget.id}`, { method: 'DELETE' })
      if (resource.data?.data.length === 1 && page > 1) setPage(previous => previous - 1)
      setDeleteTarget(null)
      setNotice('Receipt deleted.')
      resource.reload()
    } catch (failure) { setDeleteError(failure.message) }
    finally { setDeleting(false) }
  }

  async function importWorkbook(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    const body = new FormData()
    body.set('file', file)
    body.set('register', register)
    setWorking('import')
    setNotice('')
    setError('')
    try {
      const { data } = await trackingRequest('/receipts/import', { method: 'POST', body, timeoutMs: 60_000 })
      clearFilters()
      resource.reload()
      setNotice(`Imported ${data.imported} ${data.imported === 1 ? 'receipt' : 'receipts'}. Skipped ${data.skipped} matching rows.`)
    } catch (failure) { setError(failure.message) }
    finally { setWorking('') }
  }

  async function exportRegister(format) {
    setWorking(format)
    setError('')
    try {
      const blob = await trackingRequest(`/receipts/export/${format}`, { responseType: 'blob', timeoutMs: 60_000 })
      downloadExport({ blob, filename: `receipt-register.${format}` })
    } catch (failure) { setError(failure.message) }
    finally { setWorking('') }
  }

  return <>
    <PageHeader title="Receipt register" actions={<>
      <label className="relative inline-flex cursor-pointer items-center gap-2 rounded-lg border divider px-3 py-2 text-sm font-semibold focus-within:ring-2 focus-within:ring-brand-500">
        <Upload size={16} aria-hidden="true" /> {working === 'import' ? 'Importing…' : 'Import Excel'}
        <input className="sr-only" type="file" accept=".xlsx" disabled={Boolean(working)} onChange={importWorkbook} />
      </label>
      <Button variant="secondary" icon={Download} onClick={() => exportRegister('xlsx')} loading={working === 'xlsx'} disabled={Boolean(working)}>Export Excel</Button>
      <Button variant="secondary" icon={Download} onClick={() => exportRegister('pdf')} loading={working === 'pdf'} disabled={Boolean(working)}>Export PDF</Button>
      <Button icon={Plus} onClick={() => { setAdding(true); setNotice('') }}>New receipt</Button>
    </>} />
    <Card className="mb-5 p-4">
      <form className="flex flex-wrap items-end gap-3" onSubmit={event => { event.preventDefault(); setPage(1); setQuery(search.trim()) }}>
        <label className="text-sm font-semibold">Register
          <select className="field mt-1 block min-w-40" value={register} onChange={event => {
            setRegister(event.target.value); clearFilters(); setNotice('')
          }}>
            {Object.entries(registers).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <SearchField label="Search receipts" value={search} onChange={setSearch} placeholder="Company, reference, or details" />
        {register === 'EXPENSES' && <label className="block text-xs font-semibold">Receipt type
          <input className="field mt-1.5 block" list="receipt-filter-types" value={filters.receiptType} maxLength={100}
            onChange={event => { setFilters(previous => ({ ...previous, receiptType: event.target.value })); setPage(1) }} placeholder="All receipt types" />
          <datalist id="receipt-filter-types">{receiptTypes.map(type => <option key={type} value={type} />)}</datalist>
        </label>}
        <DateFilters {...filters} onChange={(field, value) => {
          setFilters(previous => ({ ...previous, [field]: value })); setPage(1)
        }} />
        <SortField name="Company" date="Receipt date" value={sort} onChange={value => { setSort(value); setPage(1) }} />
        <Button type="submit" variant="secondary">Search</Button>
        <Button type="button" variant="ghost" onClick={clearFilters}>Clear filters</Button>
      </form>
    </Card>
    {notice && <p className="mb-4 text-sm text-brand-600" role="status">{notice}</p>}
    {error && <DocumentError message={error} />}
    {resource.loading ? <LoadingSkeleton rows={5} /> : resource.error
      ? <DocumentError message={resource.error} onRetry={resource.reload} />
      : resource.data && <ServerTable rows={resource.data.data} columns={columns} pagination={resource.data.pagination}
        onPage={setPage} emptyTitle="No receipts found" emptyDescription="Add a receipt or try a different search." />}
    {adding && <ReceiptForm register={register} close={() => setAdding(false)} saved={() => {
      setAdding(false); clearFilters()
      setNotice(`Receipt saved to ${registers[register]}.`)
      resource.reload()
    }} />}
    {deleteTarget && <Modal open title="Delete this receipt?" description="This permanently removes the entry from the Receipt Register."
      onOpenChange={open => { if (!open && !deleting) setDeleteTarget(null) }}
      footer={<>
        <Button variant="secondary" disabled={deleting} onClick={() => setDeleteTarget(null)}>Cancel</Button>
        <Button variant="danger" icon={Trash2} loading={deleting} onClick={deleteReceipt}>Delete receipt</Button>
      </>}>
      <p className="break-all text-sm font-semibold">{deleteTarget.company}</p>
      <p className="text-sm subtle">
        {[deleteTarget.receiptNumber && `Receipt # ${deleteTarget.receiptNumber}`,
          deleteTarget.deliveryNumber && `DR no. ${deleteTarget.deliveryNumber}`, deleteTarget.date?.slice(0, 10)]
          .filter(Boolean).join(' · ') || registers[deleteTarget.register]}
      </p>
      {deleteError && <DocumentError message={deleteError} />}
    </Modal>}
  </>
}
