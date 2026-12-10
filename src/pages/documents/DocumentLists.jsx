import { useEffect, useId, useRef } from 'react'
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ChevronRight, FileSignature, Folder, List, Plus, Search } from 'lucide-react'
import ServerPagination from '../../components/ServerPagination.jsx'
import ServerTable from '../../components/ServerTable.jsx'
import { Badge, Button, Card, EmptyState, LoadingSkeleton, PageHeader } from '../../components/ui.jsx'
import { DocumentActions, DocumentError } from './DocumentActions.jsx'
import { ACKNOWLEDGEMENT, amount, BILLING, DELIVERY, QUOTE, documentDate, labels, trackingPath, useTrackingResource } from './documentTracking.js'
import './documentFolders.css'

const recordLink = 'font-semibold text-brand-600 hover:underline dark:text-brand-500'

const pluralLabels = {
  [DELIVERY]: 'Delivery receipts', [ACKNOWLEDGEMENT]: 'Acknowledgement receipts', [BILLING]: 'Billing statements', [QUOTE]: 'Quotes',
}

function BillingLink({ statement, navigationState }) {
  return <Link to={`/documents/${statement.id}`} state={navigationState} className={`${recordLink} whitespace-nowrap`}>{statement.number || 'Open statement'}</Link>
}

function DocumentStatus({ record }) {
  return <Badge tone={record.draft && !record.archivedAt ? 'warning' : undefined}>
    {record.archivedAt ? 'Archived' : record.draft ? 'Draft' : record.imported ? 'From workbook' : 'Active'}
  </Badge>
}

function documentColumns(showClient, reload, navigationState) {
  const wideOnly = 'hidden md:table-cell'
  return [
    { key: 'number', label: 'Document', render: row => {
      const reference = row.number || row.sourceSheet
      const typeLabel = labels[row.type]
      return <div className="min-w-24 [overflow-wrap:anywhere] md:min-w-32">
        <Link to={`/documents/${row.id}`} state={navigationState} className={recordLink}>{row.name || reference || typeLabel}</Link>
        {(row.name || reference) && <div className="mt-1 text-xs subtle">
          {row.name && reference ? `${typeLabel} · ${reference}` : typeLabel}
        </div>}
        {row.billingStatement && <div className="mt-1 text-xs"><span className="subtle">Billing </span><BillingLink statement={row.billingStatement} navigationState={navigationState} /></div>}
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
    { key: 'actions', label: <span className="sr-only">Actions</span>, render: row => <DocumentActions record={row} onChanged={reload} navigationState={navigationState} /> },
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
  const { pathname, search, state } = useLocation()
  const resource = useTrackingResource(trackingPath('/documents', { type, view, q, clientId, page }))
  if (resource.loading) return <LoadingSkeleton rows={5} />
  if (resource.error) return <DocumentError message={resource.error} onRetry={resource.reload} />
  const emptyTitle = `No ${pluralLabels[type]?.toLowerCase() || 'documents'} found`
  const navigationState = { documentList: pathname + search, folderList: state?.folderList }
  return <ServerTable rows={resource.data.data} columns={documentColumns(!clientId, resource.reload, navigationState)} pagination={resource.data.pagination}
    onPage={onPage} emptyTitle={emptyTitle} emptyDescription="Change your filters to see other records." />
}

function FilteredDocumentList({ clientId }) {
  const [query, setQuery] = useSearchParams()
  const { state } = useLocation()
  const q = query.get('q') || ''
  const view = query.get('view') || (clientId ? 'all' : 'active')
  const type = selectedType(query)

  function changeFilter(field, value) {
    setQuery(current => {
      const next = new URLSearchParams(current)
      if (!clientId) next.set('layout', 'list')
      if (value) next.set(field, value)
      else next.delete(field)
      if (field !== 'page') next.delete('page')
      next.delete('drPage')
      next.delete('blPage')
      return next
    }, { replace: true, state })
  }

  return <>
    <DocumentFilters q={q} view={view} type={type} onChange={changeFilter} />
    <DocumentRows clientId={clientId} type={type} q={q} view={view} page={query.get('page') || '1'}
      onPage={value => changeFilter('page', value)} />
  </>
}

export function Documents() {
  const navigate = useNavigate()
  const [query] = useSearchParams()
  const { pathname, search } = useLocation()
  const current = pathname + search
  const list = query.get('layout') === 'list' || ['q', 'type', 'view', 'page'].some(key => query.has(key))
  const folderQuery = { clientQ: query.get('clientQ'), clientPage: query.get('clientPage') }
  const views = [
    { label: 'Client folders', icon: Folder, active: !list, path: trackingPath('/documents', folderQuery) },
    { label: 'All documents', icon: List, active: list, path: trackingPath('/documents', { ...folderQuery, layout: 'list' }) },
  ]
  return <>
    <PageHeader title="Documents" actions={<>
      <Button icon={FileSignature} onClick={() => navigate('/documents/omnibus')}>Generate Omnibus</Button>
      <Button icon={Plus} onClick={() => navigate(trackingPath('/documents/new', { type: selectedType(query) }), { state: { documentList: current } })}>New document</Button>
    </>} />
    <nav aria-label="Document views" className="mb-5 inline-flex max-w-full flex-wrap gap-1 rounded-xl border divider bg-[var(--surface-muted)] p-1">
      {views.map(({ label, icon: Icon, active, path }) => <Link key={label} to={active ? current : path} aria-current={active ? 'page' : undefined}
        className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-500 ${active
          ? 'bg-[var(--surface)] text-brand-600 shadow-sm dark:text-brand-400' : 'subtle hover:bg-[var(--hover)] hover:text-[var(--text)]'}`}>
        <Icon aria-hidden="true" size={17} />{label}
      </Link>)}
    </nav>
    {list ? <FilteredDocumentList /> : <ClientFolders />}
  </>
}

export function DocumentQuotes() {
  const [query] = useSearchParams()
  const filters = new URLSearchParams(query)
  filters.set('layout', 'list')
  filters.set('type', QUOTE)
  return <Navigate to={`/documents?${filters}`} replace />
}

function ClientFolders() {
  const [query, setQuery] = useSearchParams()
  const { pathname, search, state } = useLocation()
  const q = query.get('clientQ') || ''
  const page = query.get('clientPage') || '1'
  const resource = useTrackingResource(trackingPath('/clients', { q, page }))
  const returnFolder = useRef(null)

  useEffect(() => {
    returnFolder.current?.focus()
  }, [resource.data, state?.focusClientFolder])

  function showPage(term, nextPage = 1) {
    const next = new URLSearchParams()
    if (term) next.set('clientQ', term)
    if (nextPage > 1) next.set('clientPage', nextPage)
    setQuery(next, { replace: true })
  }

  return <>
    <Card className="mb-4 px-4 py-3 sm:px-5"><div className="max-w-xl">
      <SearchField label="Search client folders" value={q} placeholder="Client name, customer ID, or address" onChange={showPage} />
    </div></Card>
    {resource.loading ? <LoadingSkeleton rows={5} /> : resource.error ? <DocumentError message={resource.error} onRetry={resource.reload} /> : <>
      {resource.data.data.length ? <ul aria-label="Client folders" className="grid gap-x-4 gap-y-4 sm:grid-cols-2 xl:grid-cols-3">
        {resource.data.data.map(client => <li key={client.id} className="min-w-0">
          <ClientFolder client={client} folderList={pathname + search} linkRef={client.id === state?.focusClientFolder ? returnFolder : undefined} />
        </li>)}
      </ul> : <Card><EmptyState icon={Folder} title={q ? 'No matching client folders' : 'No client folders found'}
        description={q ? 'Try another name, customer ID, or address.' : 'Client folders appear when you save documents for a client.'} /></Card>}
      {(resource.data.pagination.totalPages > 1 || resource.data.pagination.page > 1) && <Card className="mt-4 overflow-hidden">
        <ServerPagination pagination={resource.data.pagination} page={resource.data.pagination.page} onChange={next => showPage(q, next)} />
      </Card>}
    </>}
  </>
}

function FolderArtwork({ hasDocuments = true, open = false }) {
  return <span className="document-folder-art" aria-hidden="true" data-open={open || undefined}>
    <span className="document-folder-art-back" />
    {hasDocuments && <span className="document-folder-art-paper" />}
    <span className="document-folder-art-front" />
  </span>
}

function ClientFolder({ client, folderList, linkRef }) {
  const countLabel = `${client.documentCount} ${client.documentCount === 1 ? 'document' : 'documents'}`
  const folderLabel = `${client.name}, ${countLabel}${client.customerCode ? `, customer ID ${client.customerCode}` : ''}`
  return <Link ref={linkRef} to={`/documents/clients/${client.id}`} state={{ folderList }} aria-label={folderLabel} className="document-folder-card">
    <span className="document-folder-face">
      <FolderArtwork hasDocuments={client.documentCount > 0} />
      <span className="min-w-0">
        <span className="document-folder-name">{client.name}</span>
        <span className="document-folder-meta">
          <span className="document-folder-count">{countLabel}</span>
          {client.customerCode && <span className="document-folder-code">{client.customerCode}</span>}
        </span>
      </span>
      <ChevronRight aria-hidden="true" size={17} className="document-folder-arrow" />
    </span>
  </Link>
}

export function DocumentClients() {
  return <Navigate to="/documents" replace />
}

export function DocumentClient() {
  const { clientId } = useParams()
  const { pathname, search, state } = useLocation()
  const [query] = useSearchParams()
  const navigate = useNavigate()
  const resource = useTrackingResource(`/clients/${clientId}`)
  const titleRef = useRef(null)
  const client = resource.data?.data

  useEffect(() => {
    titleRef.current?.focus({ preventScroll: true })
  }, [client?.id])

  if (resource.loading) return <LoadingSkeleton rows={5} />
  if (resource.error) return <DocumentError message={resource.error} onRetry={resource.reload} />
  return <>
    <Link to={state?.folderList || '/documents'} state={{ focusClientFolder: client.id }}
      className="mb-4 inline-flex items-center gap-2 text-xs font-semibold subtle hover:text-brand-600"><ArrowLeft aria-hidden="true" size={15} />Client folders</Link>
    <header className="document-folder-heading panel">
      <div className="flex min-w-0 items-start gap-3">
        <FolderArtwork open />
        <div className="min-w-0 [overflow-wrap:anywhere]">
          <h1 ref={titleRef} tabIndex={-1} className="font-display text-2xl font-extrabold tracking-tight sm:text-[29px]">{client.name}</h1>
          {client.address && <p className="mt-1 text-sm subtle">{client.address}</p>}
        </div>
      </div>
      <Button icon={Plus} onClick={() => navigate(trackingPath('/documents/new', { client: client.id, type: selectedType(query) }),
        { state: { documentList: pathname + search, folderList: state?.folderList } })}>New document</Button>
    </header>
    <FilteredDocumentList clientId={client.id} />
  </>
}
