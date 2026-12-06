import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ArrowUpRight, FileSignature, FileText, Plus, Search, Users } from 'lucide-react'
import ServerTable from '../../components/ServerTable.jsx'
import { Badge, Button, Card, LoadingSkeleton, PageHeader } from '../../components/ui.jsx'
import { DocumentActions, DocumentError } from './DocumentActions.jsx'
import { amount, BILLING, DELIVERY, QUOTE, documentDate, labels, trackingPath, useTrackingResource } from './documentTracking.js'

const recordLink = 'font-semibold text-brand-600 hover:underline dark:text-brand-500'

const pluralLabels = { [DELIVERY]: 'Delivery receipts', [BILLING]: 'Billing statements', [QUOTE]: 'Quotes' }

function BillingLink({ statement }) {
  return statement ? <Link to={`/documents/${statement.id}`} className={`${recordLink} whitespace-nowrap`}>{statement.number || 'Open statement'}</Link> : '—'
}

function DocumentStatus({ record }) {
  return <Badge tone={record.draft && !record.archivedAt ? 'warning' : undefined}>
    {record.archivedAt ? 'Archived' : record.draft ? 'Draft' : record.imported ? 'From workbook' : 'Active'}
  </Badge>
}

function documentColumns(showClient, reload, type) {
  const compact = showClient && (type === DELIVERY || type === BILLING)
  const wideOnly = compact ? 'hidden md:table-cell' : undefined
  return [
    { key: 'number', label: 'Document ID', render: row => <div className="min-w-24 md:min-w-32">
      <Link to={`/documents/${row.id}`} className={recordLink}>{row.number || row.sourceSheet || labels[row.type]}</Link>
      {!type && <div className="mt-1 text-xs subtle">{labels[row.type]}</div>}
      {compact && <div className="mt-1 space-y-1 text-xs md:hidden">
        <div className="subtle">{documentDate(row)}</div>
        {row.billingStatement && <div><BillingLink statement={row.billingStatement} /></div>}
        {row.totalCents != null && <div className="tabular-nums">{amount(row.totalCents, row.currency)}</div>}
        {(row.draft || row.archivedAt) && <DocumentStatus record={row} />}
      </div>}
    </div> },
    ...(showClient ? [{ key: 'client', label: 'Client', render: row => <div className="min-w-24 break-words md:min-w-28">
      <Link to={`/documents/clients/${row.clientId}`} className={recordLink}>{row.clientName}</Link>
      {row.customerId && <div className="mt-1 text-xs subtle">{row.customerId}</div>}
    </div> }] : []),
    { key: 'date', label: 'Date', className: wideOnly, render: row => <span className="whitespace-nowrap">{documentDate(row)}</span> },
    type === DELIVERY
      ? { key: 'billingStatement', label: 'Billing statement', className: wideOnly, render: row => <BillingLink statement={row.billingStatement} /> }
      : { key: 'totalCents', label: 'Amount', className: wideOnly, render: row => <span className="whitespace-nowrap tabular-nums">{amount(row.totalCents, row.currency)}</span> },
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

function setDocumentQuery(setQuery, field, value, resetPages = []) {
  setQuery(current => {
    const next = new URLSearchParams(current)
    if (value) next.set(field, value)
    else next.delete(field)
    for (const page of resetPages) next.delete(page)
    return next
  }, { replace: true })
}

function DocumentFilters({ q, view, type, onChange }) {
  return <Card className="mb-5 flex flex-wrap items-end gap-3 px-4 py-3 sm:px-5">
    <SearchField label="Search documents" value={q} onChange={value => onChange('q', value)} placeholder="Document ID, customer ID, or client" />
    {type !== undefined && <label>
      <span className="mb-1.5 block text-xs font-semibold">Document type</span>
      <select className="field min-w-36" value={type} onChange={event => onChange('type', event.target.value)}>
        <option value="">All types</option>
        {Object.entries(pluralLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    </label>}
    <label>
      <span className="mb-1.5 block text-xs font-semibold">Status</span>
      <select className="field min-w-28" value={view} onChange={event => onChange('view', event.target.value)}>
        <option value="active">Active</option><option value="archived">Archived</option><option value="all">All records</option>
      </select>
    </label>
  </Card>
}

function DocumentRows({ clientId, type, q, view, page, onPage }) {
  const resource = useTrackingResource(trackingPath('/documents', { type, view, q, clientId, page }))
  if (resource.loading) return <LoadingSkeleton rows={5} />
  if (resource.error) return <DocumentError message={resource.error} onRetry={resource.reload} />
  const emptyTitle = `No ${pluralLabels[type]?.toLowerCase() || 'documents'} found`
  return <ServerTable rows={resource.data.data} columns={documentColumns(!clientId, resource.reload, type)} pagination={resource.data.pagination}
    onPage={onPage} emptyTitle={emptyTitle} emptyDescription="Change your filters to see other records." />
}

function FilteredDocumentList({ clientId, fixedType }) {
  const [query, setQuery] = useSearchParams()
  const q = query.get('q') || ''
  const view = query.get('view') || (clientId ? 'all' : 'active')
  const type = fixedType || query.get('type') || ''
  return <>
    <DocumentFilters q={q} view={view} type={fixedType ? undefined : type}
      onChange={(field, value) => setDocumentQuery(setQuery, field, value, ['page'])} />
    <DocumentRows clientId={clientId} type={type} q={q} view={view} page={query.get('page') || '1'}
      onPage={value => setDocumentQuery(setQuery, 'page', value)} />
  </>
}

export function Documents() {
  const navigate = useNavigate()
  const [query, setQuery] = useSearchParams()
  const q = query.get('q') || ''
  const view = query.get('view') || 'active'
  const sections = [
    { type: DELIVERY, pageKey: 'drPage' },
    { type: BILLING, pageKey: 'blPage' },
  ]
  return <>
    <PageHeader title="Documents" actions={<>
      <Button icon={FileSignature} onClick={() => navigate('/documents/omnibus')}>Generate Omnibus</Button>
      <Button variant="secondary" icon={FileText} onClick={() => navigate('/documents/quotes')}>Quotes</Button>
      <Button variant="secondary" icon={Users} onClick={() => navigate('/documents/clients')}>Clients</Button>
    </>} />
    <DocumentFilters q={q} view={view} onChange={(field, value) => setDocumentQuery(setQuery, field, value, ['drPage', 'blPage'])} />
    <div className="space-y-7">
      {sections.map(({ type, pageKey }) => <section key={type} aria-labelledby={`${pageKey}-heading`}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 id={`${pageKey}-heading`} className="font-display text-lg font-extrabold">{pluralLabels[type]}</h2>
          <Button size="sm" variant={type === DELIVERY ? 'primary' : 'secondary'} icon={Plus}
            onClick={() => navigate(`/documents/new?type=${type}`)}>New {labels[type].toLowerCase()}</Button>
        </div>
        <DocumentRows type={type} q={q} view={view} page={query.get(pageKey) || '1'}
          onPage={value => setDocumentQuery(setQuery, pageKey, value)} />
      </section>)}
    </div>
  </>
}

export function DocumentQuotes() {
  const navigate = useNavigate()
  return <>
    <Link to="/documents" className="mb-4 inline-flex items-center gap-2 text-xs font-semibold subtle hover:text-brand-600"><ArrowLeft aria-hidden="true" size={15} />Documents</Link>
    <PageHeader title="Quotes" actions={<Button icon={Plus} onClick={() => navigate(`/documents/new?type=${QUOTE}`)}>New quote</Button>} />
    <FilteredDocumentList fixedType={QUOTE} />
  </>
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
