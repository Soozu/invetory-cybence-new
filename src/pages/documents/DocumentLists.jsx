import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ArrowUpRight, FileText, Plus, Search, Users } from 'lucide-react'
import ServerTable from '../../components/ServerTable.jsx'
import { Badge, Button, Card, LoadingSkeleton, PageHeader } from '../../components/ui.jsx'
import { DocumentActions, DocumentError } from './DocumentActions.jsx'
import { amount, BILLING, DELIVERY, QUOTE, documentDate, labels, trackingPath, useTrackingResource } from './documentTracking.js'

const recordLink = 'font-semibold text-brand-600 hover:underline dark:text-brand-500'

function documentColumns(showClient, reload) {
  return [
    { key: 'number', label: 'Document', render: row => <div className="min-w-36">
      <Link to={`/documents/${row.id}`} className={recordLink}>{row.number || row.sourceSheet || labels[row.type]}</Link>
      <div className="mt-1 text-xs subtle">{labels[row.type]}</div>
    </div> },
    ...(showClient ? [{ key: 'client', label: 'Client', render: row => <Link to={`/documents/clients/${row.clientId}`} className={recordLink}>{row.clientName}</Link> }] : []),
    { key: 'date', label: 'Date', render: row => <span className="whitespace-nowrap">{documentDate(row)}</span> },
    { key: 'totalCents', label: 'Amount', render: row => <span className="whitespace-nowrap tabular-nums">{amount(row.totalCents, row.currency)}</span> },
    { key: 'status', label: 'Status', render: row => <Badge>{row.archivedAt ? 'Archived' : row.imported ? 'From workbook' : 'Active'}</Badge> },
    { key: 'actions', label: <span className="sr-only">Actions</span>, render: row => <DocumentActions record={row} onChanged={reload} /> },
  ]
}

function SearchField({label, value, onChange, placeholder}) {
  return <label className="block flex-1">
    <span className="mb-1.5 block text-xs font-semibold">{label}</span>
    <span className="relative block">
      <Search aria-hidden="true" size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 subtle" />
      <input className="field w-full !pl-9" type="search" value={value} onChange={event => onChange(event.target.value)} placeholder={placeholder} maxLength={120} />
    </span>
  </label>
}

function DocumentTable({ clientId }) {
  const [query, setQuery] = useSearchParams()
  const view = query.get('view') || (clientId ? 'all' : 'active')
  const type = query.get('type') || ''
  const q = query.get('q') || ''
  const page = query.get('page') || '1'
  const resource = useTrackingResource(trackingPath('/documents', { type, view, q, clientId, page }))
  function change(field, value) {
    const next = new URLSearchParams(query)
    if (value) next.set(field, value)
    else next.delete(field)
    if (field !== 'page') next.delete('page')
    setQuery(next, { replace: true })
  }

  return <>
    <Card className="mb-4 flex flex-wrap items-end gap-3 px-4 py-3 sm:px-5">
      <SearchField label="Search documents" value={q} onChange={value => change('q', value)} placeholder={clientId ? 'Document number' : 'Document number or client'} />
      <label>
        <span className="mb-1.5 block text-xs font-semibold">Document type</span>
        <select className="field min-w-36" value={type} onChange={event => change('type', event.target.value)}>
          <option value="">All types</option><option value={DELIVERY}>Delivery receipts</option><option value={BILLING}>Billing statements</option>
          <option value={QUOTE}>Quotes</option>
        </select>
      </label>
      <label>
        <span className="mb-1.5 block text-xs font-semibold">Status</span>
        <select className="field min-w-28" value={view} onChange={event => change('view', event.target.value)}>
          <option value="active">Active</option><option value="archived">Archived</option><option value="all">All records</option>
        </select>
      </label>
    </Card>
    {resource.loading ? <LoadingSkeleton rows={6} /> : resource.error ? <DocumentError message={resource.error} onRetry={resource.reload} /> : (
      <ServerTable rows={resource.data.data} columns={documentColumns(!clientId, resource.reload)} pagination={resource.data.pagination}
        onPage={value => change('page', value)} emptyTitle="No documents found" emptyDescription="Change your filters or create a document." />
    )}
  </>
}

export function Documents() {
  const navigate = useNavigate()
  return <>
    <PageHeader title="Documents" subtitle="Track delivery receipts, billing statements, and quotes in one list."
      actions={<><Button variant="secondary" icon={Users} onClick={() => navigate('/documents/clients')}>Clients</Button>
        <Button icon={Plus} onClick={() => navigate('/documents/new')}>New document</Button></>} />
    <DocumentTable />
  </>
}

const clientColumns = [
  { key: 'name', label: 'Client', render: row => <Link to={`/documents/clients/${row.id}`} className={recordLink}>{row.name}</Link> },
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
      <SearchField label="Search clients" value={q} placeholder="Name or address" onChange={value => { setSearch(value); setPage(1) }} />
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
    <DocumentTable clientId={client.id} />
  </>
}
