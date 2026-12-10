import { useId, useState } from 'react'
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ArrowUpRight, FileSignature, FileText, Plus, Search, Users } from 'lucide-react'
import ServerTable from '../../components/ServerTable.jsx'
import { Badge, Button, Card, LoadingSkeleton, PageHeader } from '../../components/ui.jsx'
import { DocumentActions, DocumentError } from './DocumentActions.jsx'
import { ACKNOWLEDGEMENT, amount, BILLING, DELIVERY, QUOTE, documentDate, labels, trackingPath, useTrackingResource } from './documentTracking.js'

const recordLink = 'font-semibold text-brand-600 hover:underline dark:text-brand-500'

const pluralLabels = {
  [DELIVERY]: 'Delivery receipts', [ACKNOWLEDGEMENT]: 'Acknowledgement receipts', [BILLING]: 'Billing statements', [QUOTE]: 'Quotes',
}

function BillingLink({ statement }) {
  return <Link to={`/documents/${statement.id}`} className={`${recordLink} whitespace-nowrap`}>{statement.number || 'Open statement'}</Link>
}

function DocumentStatus({ record }) {
  return <Badge tone={record.draft && !record.archivedAt ? 'warning' : undefined}>
    {record.archivedAt ? 'Archived' : record.draft ? 'Draft' : record.imported ? 'From workbook' : 'Active'}
  </Badge>
}

function documentColumns(showClient, reload) {
  const wideOnly = 'hidden md:table-cell'
  return [
    { key: 'number', label: 'Document', render: row => {
      const reference = row.number || row.sourceSheet
      const typeLabel = labels[row.type]
      return <div className="min-w-24 [overflow-wrap:anywhere] md:min-w-32">
        <Link to={`/documents/${row.id}`} className={recordLink}>{row.name || reference || typeLabel}</Link>
        {(row.name || reference) && <div className="mt-1 text-xs subtle">
          {row.name && reference ? `${typeLabel} · ${reference}` : typeLabel}
        </div>}
        {row.billingStatement && <div className="mt-1 text-xs"><span className="subtle">Billing </span><BillingLink statement={row.billingStatement} /></div>}
        <div className="mt-1 space-y-1 text-xs md:hidden">
          <div className="subtle">{documentDate(row)}</div>
          {row.totalCents != null && <div className="tabular-nums">{amount(row.totalCents, row.currency)}</div>}
          <DocumentStatus record={row} />
        </div>
      </div>
    } },
    ...(showClient ? [{ key: 'client', label: 'Client', render: row => <div className="min-w-24 break-words md:min-w-28">
      <Link to={`/documents/clients/${row.clientId}`} className={recordLink}>{row.clientName}</Link>
      {row.customerId && <div className="mt-1 text-xs subtle">{row.customerId}</div>}
    </div> }] : []),
    { key: 'date', label: 'Date', className: wideOnly, render: row => <span className="whitespace-nowrap">{documentDate(row)}</span> },
    { key: 'totalCents', label: 'Amount', className: wideOnly, render: row => <span className="whitespace-nowrap tabular-nums">{amount(row.totalCents, row.currency)}</span> },
    { key: 'status', label: 'Status', className: wideOnly, render: row => <DocumentStatus record={row} /> },
    { key: 'actions', label: <span className="sr-only">Actions</span>, render: row => <DocumentActions record={row} onChanged={reload} /> },
  ]
}

function SearchField({ label, value, onChange, placeholder }) {
  return <label className="block flex-1">
    <span className="mb-1.5 block text-xs font-semibold">{label}</span>
    <span className="relative block">
      <Search aria-hidden="true" size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 subtle" />
      <input className="field w-full !pl-9" type="search" value={value} onChange={event => onChange(event.target.value)} placeholder={placeholder} maxLength={120} />
    </span>
  </label>
}

function selectedType(query) {
  const type = query.get('type')
  return Object.hasOwn(pluralLabels, type) ? type : ''
}

function setDocumentQuery(setQuery, field, value) {
  setQuery(current => {
    const next = new URLSearchParams(current)
    if (value) next.set(field, value)
    else next.delete(field)
    if (field !== 'page') next.delete('page')
    next.delete('drPage')
    next.delete('blPage')
    return next
  }, { replace: true })
}

function DocumentFilters({ q, view, type, onChange }) {
  const typeId = useId()
  const statusId = useId()
  return <Card className="mb-5 flex flex-wrap items-end gap-3 px-4 py-3 sm:px-5">
    <SearchField label="Search documents" value={q} onChange={value => onChange('q', value)} placeholder="Document name, ID, or client" />
    <div>
      <label htmlFor={typeId} className="mb-1.5 block text-xs font-semibold">Document type</label>
      <select id={typeId} className="field min-w-36" value={type} onChange={event => onChange('type', event.target.value)}>
        <option value="">All types</option>
        {Object.entries(pluralLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    </div>
    <div>
      <label htmlFor={statusId} className="mb-1.5 block text-xs font-semibold">Status</label>
      <select id={statusId} className="field min-w-28" value={view} onChange={event => onChange('view', event.target.value)}>
        <option value="active">Active</option><option value="archived">Archived</option><option value="all">All records</option>
      </select>
    </div>
  </Card>
}

function DocumentRows({ clientId, type, q, view, page, onPage }) {
  const resource = useTrackingResource(trackingPath('/documents', { type, view, q, clientId, page }))
  if (resource.loading) return <LoadingSkeleton rows={5} />
  if (resource.error) return <DocumentError message={resource.error} onRetry={resource.reload} />
  const emptyTitle = `No ${pluralLabels[type]?.toLowerCase() || 'documents'} found`
  return <ServerTable rows={resource.data.data} columns={documentColumns(!clientId, resource.reload)} pagination={resource.data.pagination}
    onPage={onPage} emptyTitle={emptyTitle} emptyDescription="Change your filters to see other records." />
}

function FilteredDocumentList({ clientId }) {
  const [query, setQuery] = useSearchParams()
  const q = query.get('q') || ''
  const view = query.get('view') || (clientId ? 'all' : 'active')
  const type = selectedType(query)
  return <>
    <DocumentFilters q={q} view={view} type={type}
      onChange={(field, value) => setDocumentQuery(setQuery, field, value)} />
    <DocumentRows clientId={clientId} type={type} q={q} view={view} page={query.get('page') || '1'}
      onPage={value => setDocumentQuery(setQuery, 'page', value)} />
  </>
}

export function Documents() {
  const navigate = useNavigate()
  const [query] = useSearchParams()
  return <>
    <PageHeader title="Documents" actions={<>
      <Button icon={FileSignature} onClick={() => navigate('/documents/omnibus')}>Generate Omnibus</Button>
      <Button variant="secondary" icon={Users} onClick={() => navigate('/documents/clients')}>Clients</Button>
      <Button icon={Plus} onClick={() => navigate(trackingPath('/documents/new', { type: selectedType(query) }))}>New document</Button>
    </>} />
    <FilteredDocumentList />
  </>
}

export function DocumentQuotes() {
  const [query] = useSearchParams()
  const filters = new URLSearchParams(query)
  filters.set('type', QUOTE)
  return <Navigate to={`/documents?${filters}`} replace />
}

const clientColumns = [
  { key: 'name', label: 'Client', render: row => <Link to={`/documents/clients/${row.id}`} className={recordLink}>{row.name}</Link> },
  { key: 'customerCode', label: 'Customer ID' },
  { key: 'address', label: 'Address', render: row => <span className="whitespace-pre-line">{row.address || '—'}</span> },
  { key: 'documentCount', label: 'Documents' },
  { key: 'history', label: <span className="sr-only">History</span>, render: row => <Link to={`/documents/clients/${row.id}`} className={`inline-flex items-center gap-1 ${recordLink}`} aria-label={`View ${row.name} document history`}><span>View history</span><ArrowUpRight aria-hidden="true" size={14} /></Link> },
]

export function DocumentClients() {
  const [q, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const resource = useTrackingResource(trackingPath('/clients', { q, page }))
  const navigate = useNavigate()
  return <>
    <PageHeader title="Clients" subtitle="Find a client to see their document history."
      actions={<Button variant="secondary" icon={FileText} onClick={() => navigate('/documents')}>All documents</Button>} />
    <Card className="mb-4 px-4 py-3 sm:px-5"><div className="max-w-xl">
      <SearchField label="Search clients" value={q} placeholder="Name, customer ID, or address" onChange={value => { setSearch(value); setPage(1) }} />
    </div></Card>
    {resource.loading ? <LoadingSkeleton rows={5} /> : resource.error ? <DocumentError message={resource.error} onRetry={resource.reload} /> : (
      <ServerTable rows={resource.data.data} columns={clientColumns} pagination={resource.data.pagination} onPage={setPage}
        emptyTitle="No clients found" emptyDescription="Try another search or save a document for a new client." />
    )}
  </>
}

export function DocumentClient() {
  const { clientId } = useParams()
  const navigate = useNavigate()
  const resource = useTrackingResource(`/clients/${clientId}`)
  if (resource.loading) return <LoadingSkeleton rows={5} />
  if (resource.error) return <DocumentError message={resource.error} onRetry={resource.reload} />
  const client = resource.data.data
  return <>
    <Link to="/documents/clients" className="mb-4 inline-flex items-center gap-2 text-xs font-semibold subtle hover:text-brand-600"><ArrowLeft aria-hidden="true" size={15} />Clients</Link>
    <PageHeader title={client.name} subtitle={client.address || undefined}
      actions={<Button icon={Plus} onClick={() => navigate(`/documents/new?client=${client.id}`)}>New document</Button>} />
    <FilteredDocumentList clientId={client.id} />
  </>
}
