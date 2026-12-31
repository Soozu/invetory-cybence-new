import { SortField } from './TrackingFilters.jsx'
import { pageLocation } from '../../lib/privateUrls.js'
import { supportsDocumentSortingAndDates, supportsReceiptRegister } from '../../lib/apiFeatures.js'
import { useEffect, useId, useRef, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ChevronDown, ChevronLeft, ChevronRight, FilePlus2, FileSignature, Files, Folder, Link2, List, MapPin, Plus, ReceiptText, ScanLine } from 'lucide-react'
import ServerPagination from '../../components/ServerPagination.jsx'
import ScanDocumentButton from '../../components/DocumentScanner.jsx'
import FiledScans from './FiledScans.jsx'
import { useInventory } from '../../context/InventoryContext.jsx'
import { Badge, Button, EmptyState, IconButton, LoadingSkeleton } from '../../components/ui.jsx'
import { DocumentActions, DocumentError } from './DocumentActions.jsx'
import { amount, QUOTE, documentDate, labels, trackingPath, useTrackingResource } from './documentTracking.js'
import { documentsByDate, libraryView, pluralLabels, selectedType, updateFilters, viewFilters } from './documentLibrary.js'
import { FileMark, LibraryTools, SearchField } from './LibraryTools.jsx'

const countBadge = 'ml-1.5 inline-block rounded-md bg-[var(--hover)] px-1.5 py-px align-middle text-xs font-semibold tabular-nums subtle'
const pane = 'panel relative overflow-clip [container:files/inline-size] [--gutter:clamp(.9rem,2cqi,1.5rem)]'
const layoutKey = 'techstock-document-layout'

function directoryFilters(query) {
  return {
    clientSort: supportsDocumentSortingAndDates ? query.get('clientSort') : null,
    clientQ: query.get('clientQ'), clientPage: query.get('clientPage'),
  }
}

function updateWorkspaceQuery(setQuery, update, state) {
  // The address bar changes before React finishes rendering a navigation.
  const next = new URLSearchParams(pageLocation().search)
  update(next)
  setQuery(next, { replace: true, state })
}

export function Documents() {
  const navigate = useNavigate()
  const { notify } = useInventory()
  const [query] = useSearchParams()
  const { pathname, search } = useLocation()
  const [scanRevision, setScanRevision] = useState(0)
  const view = libraryView(query)
  const current = pathname + search
  const folderSelected = view === 'clients' && query.get('folder')
  const folderQuery = directoryFilters(query)
  const views = [
    { key: 'list', label: 'Records', Icon: List },
    { key: 'clients', label: 'By client', Icon: Folder },
    { key: 'scans', label: 'Filed scans', Icon: ScanLine },
  ]
  return <div className="document-workspace-frame [container:library/inline-size]">
    <header className="library-header" data-in-folder={Boolean(folderSelected)}>
      <h1 className="font-display font-extrabold tracking-[-.04em]">Documents</h1>
      <nav aria-label="Document views">
        {views.map(({ key, label, Icon }) => {
          const path = trackingPath('/documents', { ...folderQuery, layout: key, ...viewFilters(query, key) })
          return <Link key={key} to={key === view ? current : path} aria-current={key === view ? 'page' : undefined}>
            <Icon size={16} aria-hidden="true" />{label}
          </Link>
        })}
        {supportsReceiptRegister && <Link to="/documents/receipts" title="Purchase receipts">
          <ReceiptText size={16} aria-hidden="true"/>Receipts
        </Link>}
      </nav>
      <div className="library-actions">
        <Button variant="ghost" icon={FileSignature} title="Generate Omnibus" aria-label="Generate Omnibus" onClick={() => navigate('/documents/omnibus')}>
          <span>Omnibus</span>
        </Button>
        <ScanDocumentButton compact allowPrinter onBatchFiled={(count, complete) => {
          notify(count + (count === 1 ? ' document filed.' : ' documents filed.'))
          setScanRevision(value => value + 1)
          if (complete) navigate('/documents?layout=scans')
        }} onFiled={client => {
          notify('Scan filed under ' + client.name + '.')
          setScanRevision(value => value + 1)
          navigate('/documents?layout=scans')
        }}/>
        <Button icon={Plus} aria-label="New document" title="New document" onClick={() => navigate(
          trackingPath('/documents/new', { type: selectedType(query) }), { state: { documentList: current } },
        )}><span>New<span className="[@container_library_(width<36rem)]:hidden"> document</span></span></Button>
      </div>
    </header>
    {view === 'scans' ? <FiledScans key={scanRevision} /> : view === 'clients' ? <ClientWorkspace />
      : <div className={pane}><DocumentBrowser /></div>}
  </div>
}

export function DocumentQuotes() {
  const [query] = useSearchParams()
  const filters = new URLSearchParams(query)
  filters.set('layout', 'list')
  filters.set('type', QUOTE)
  return <Navigate to={`/documents?${filters}`} replace />
}

function ClientWorkspace() {
  const [query, setQuery] = useSearchParams()
  const { state } = useLocation()
  const returnedFolder = useRef(null)
  const folderHeading = useRef(null)
  const folderBack = useRef(null)
  const details = useRef(null)
  const focusedFolder = useRef('')
  const folderId = query.get('folder') || ''
  const folder = useTrackingResource(folderId ? `/clients/${encodeURIComponent(folderId)}` : null)
  const filters = directoryFilters(query)
  const q = filters.clientQ || ''
  const page = filters.clientPage || '1'
  const resource = useTrackingResource(trackingPath('/clients', { q, page, sort: filters.clientSort }))
  const clients = resource.data?.data || []
  const client = folderId
    ? folder.data?.data || clients.find(row => row.id === folderId)
    : clients.find(row => row.documentCount > 0) || clients[0]
  const folderList = trackingPath('/documents', { ...filters, layout: 'clients' })
  const pathToFolder = id => trackingPath('/documents', { ...filters, folder: id })
  const pagination = resource.data?.pagination

  useEffect(() => {
    if (!folderId) {
      focusedFolder.current = ''
      return
    }
    if (client?.id === folderId && focusedFolder.current !== folderId) {
      focusedFolder.current = folderId
      if (!details.current?.contains(document.activeElement)) {
        const compact = Boolean(folderBack.current?.getClientRects().length)
        folderHeading.current?.focus({ preventScroll: compact })
        if (compact) window.scrollTo(0, 0)
      }
    }
  }, [folderId, client?.id])

  useEffect(() => {
    if (state?.focusClientFolder && !folderId && !resource.loading) {
      returnedFolder.current?.focus()
    }
  }, [state?.focusClientFolder, folderId, resource.loading])

  function changeDirectory(term, nextPage = 1) {
    updateWorkspaceQuery(setQuery, next => {
      if (!folderId) next.set('layout', 'clients')
      if (term) next.set('clientQ', term)
      else next.delete('clientQ')
      if (nextPage > 1) next.set('clientPage', nextPage)
      else next.delete('clientPage')
    })
  }

  return <div className="grid grid-cols-[clamp(16.75rem,26%,20rem)_minmax(0,1fr)] items-start gap-[clamp(.9rem,1.7cqi,1.4rem)] [@container_library_(width<51rem)]:grid-cols-1">
    <aside className={`panel [@container_library_(min-width:51rem)]:sticky [@container_library_(min-width:51rem)]:top-20 [@container_library_(width<51rem)]:[&_button]:min-h-[42px] ${folderId ? '[@container_library_(width<51rem)]:hidden' : ''}`} aria-labelledby="document-directory-title">
      <div className="px-2.5 pb-2.5 pt-3.5">
        <div className="grid gap-3 border-b divider px-2 pb-3.5">
          <h2 className="document-directory-title text-[15px] font-bold tracking-tight" id="document-directory-title">Client folders
            {pagination && <span className={countBadge}>{pagination.total}</span>}
          </h2>
          <SearchField label="Search client folders" value={q} placeholder="Search name, ID or address" onChange={changeDirectory} />
          {supportsDocumentSortingAndDates && <SortField name="Client" value={filters.clientSort || 'az'} onChange={value => updateWorkspaceQuery(setQuery, next => {
            next.set('clientSort', value)
            next.delete('clientPage')
          })} />}
        </div>
        <div aria-busy={resource.loading}>
          {resource.loading ? <LoadingSkeleton rows={4} />
            : resource.error ? <DocumentError message={resource.error} onRetry={resource.reload} />
              : clients.length ? <ul aria-label="Client folders" className="space-y-0.5 py-2 [@container_library_(min-width:51rem)]:max-h-[max(15rem,calc(100dvh-21.5rem))] [@container_library_(min-width:51rem)]:overflow-y-auto [scrollbar-width:thin]">
                {clients.map(row => <ClientFolder key={row.id} client={row} path={pathToFolder(row.id)}
                  selected={row.id === client?.id} linkRef={row.id === state?.focusClientFolder ? returnedFolder : undefined} />)}
              </ul> : <EmptyState icon={Folder} title={q ? 'No matching folders' : 'No client folders'}
                  description={!q ? 'Saving a document for a new client creates their folder.' : undefined}
                action={q && <Button size="sm" variant="secondary" onClick={() => changeDirectory('')}>Clear search</Button>} />}
        </div>
        {pagination && (pagination.totalPages > 1 || pagination.page > 1) && <nav className="mx-2 flex flex-wrap items-center justify-between gap-1 border-t divider pt-2 text-xs font-semibold subtle" aria-label="Client folder pages">
          <span>Page {pagination.page} of {Math.max(1, pagination.totalPages)}</span>
          <div className="flex items-center gap-1">
            <IconButton icon={ChevronLeft} label="Previous folder page" disabled={pagination.page <= 1}
              onClick={() => changeDirectory(q, pagination.page - 1)} />
            <IconButton icon={ChevronRight} label="Next folder page" disabled={pagination.page >= pagination.totalPages}
              onClick={() => changeDirectory(q, pagination.page + 1)} />
          </div>
        </nav>}
      </div>
    </aside>
    <div ref={details} className={`document-folder-details ${pane} ${folderId ? '' : '[@container_library_(width<51rem)]:hidden'}`}>
      {folderId && <Link ref={folderBack} to={folderList} state={{ focusClientFolder: folderId }} className="document-folder-back mx-[var(--gutter)] my-2 inline-flex min-h-11 items-center gap-1.5 text-[13px] font-semibold text-[var(--accent)] [@container_library_(min-width:51rem)]:hidden">
        <ArrowLeft aria-hidden="true" size={16} /> Client folders
      </Link>}
      {folderId && folder.error ? <DocumentError message={folder.error} onRetry={folder.reload} />
        : client ? <DocumentBrowser key={client.id} client={client} titleRef={folderHeading}
          folderList={folderList} onDocumentsChanged={() => {
            resource.reload()
            if (folderId) folder.reload()
          }} />
          : folder.loading || resource.loading ? <LoadingSkeleton rows={5} />
            : <div className="grid min-h-96 content-center justify-items-center gap-2.5 p-6 text-center">
              <FolderArtwork hasDocuments={false} large />
              <h2 className="font-display font-bold text-lg">Select a client folder</h2>
              <p className="max-w-xs subtle">Choose a folder to see its documents.</p>
            </div>}
    </div>
  </div>
}

function FolderArtwork({ hasDocuments = true, open = false, large = false }) {
  const gradientId = useId()
  return <svg viewBox="0 0 56 48" aria-hidden="true"
    className={`shrink-0 drop-shadow-sm ${large ? 'w-[58px] [@container_files_(width<37rem)]:w-11' : 'w-7'}`}>
    <defs>
      <linearGradient id={gradientId} x2="25%" y2="100%">
        <stop stopColor={hasDocuments ? '#80b6ff' : '#c4d2ed'} />
        <stop offset="1" stopColor={hasDocuments ? '#3972ec' : '#8fa5d2'} />
      </linearGradient>
    </defs>
    <path fill={hasDocuments ? '#2858cb' : '#6d81ad'} d="M2 13a6 6 0 0 1 6-6h10c5 0 6 6 11 6h17a6 6 0 0 1 6 6v19H2z" />
    {hasDocuments && <g className={`origin-center motion-safe:transition-transform ${open ? '-translate-y-1.5 -rotate-[9deg]' : 'group-hover:-translate-y-1 group-hover:-rotate-6'}`}>
      <rect x="18" y="12" width="27" height="29" rx="3.5" fill="white" />
      <path d="M24 19h15M24 24h10" stroke="#90aae1" strokeWidth="2" strokeLinecap="round" />
    </g>}
    <path fill={`url(#${gradientId})`} d="M2 27q0-6 6-6h40q7 0 6 6l-2 12q-1 5-7 5H9q-7 0-7-6z" />
  </svg>
}

function ClientFolder({ client, path, selected, linkRef }) {
  const countLabel = `${client.documentCount} ${client.documentCount === 1 ? 'document' : 'documents'}` +
    (client.scanCount ? ` · ${client.scanCount} ${client.scanCount === 1 ? 'scan' : 'scans'}` : '')
  const folderLabel = `${client.name}, ${countLabel}${client.customerCode ? `, customer ID ${client.customerCode}` : ''}`

  return <li className={`flex items-center rounded-xl pr-1 transition-colors ${selected ? 'bg-[color-mix(in_srgb,var(--accent)_9%,var(--surface))] text-[var(--accent)]' : 'hover:bg-[var(--hover)] focus-within:bg-[var(--hover)]'}`}>
    <Link ref={linkRef} to={path} aria-label={folderLabel} aria-current={selected ? 'true' : undefined}
      className="document-directory-link group flex min-h-[60px] min-w-0 flex-1 items-center gap-3 rounded-xl py-2.5 pl-2.5 pr-1 focus-visible:outline-offset-[-2px]">
      <FolderArtwork hasDocuments={client.documentCount > 0 || client.scanCount > 0} open={selected} />
      <span className="min-w-0">
        <span className="line-clamp-2 text-[13.5px] font-semibold leading-snug [overflow-wrap:anywhere]" title={client.name}>{client.name}</span>
        <span className="mt-0.5 block text-xs subtle">{countLabel}</span>
      </span>
    </Link>
  </li>
}

export function DocumentClients() {
  return <Navigate to="/documents?layout=clients" replace />
}

export function DocumentClient() {
  const { clientId } = useParams()
  const { state } = useLocation()
  const [query] = useSearchParams()
  const folderQuery = new URLSearchParams(state?.folderList?.split('?')[1])
  query.forEach((value, key) => folderQuery.set(key, value))
  folderQuery.set('folder', clientId)
  folderQuery.delete('layout')
  return <Navigate to={`/documents?${folderQuery}`} replace />
}

function FolderAddress({ address }) {
  const pin = <MapPin aria-hidden="true" size={14} className="mt-0.5 shrink-0" />
  const addressLine = 'mt-1.5 flex items-start gap-1.5 text-[13px] leading-snug'
  if (address.length > 90 || address.split('\n').length > 2) {
    return <details className="group">
      <summary className={`${addressLine} w-fit cursor-pointer font-semibold text-[var(--accent)]`}>{pin}Client address<ChevronDown aria-hidden="true" className="mt-0.5 group-open:rotate-180" size={14} /></summary>
      <p className="ml-5 mt-1 whitespace-pre-line text-[13px] subtle">{address}</p>
    </details>
  }
  return <p className={`${addressLine} subtle`}>{pin}<span className="whitespace-pre-line">{address}</span></p>
}

function FolderHeading({ client, titleRef, onAdd }) {
  return <header className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-4 bg-gradient-to-br from-brand-50/60 to-transparent px-[var(--gutter)] pb-4 pt-5 dark:from-brand-500/10 [@container_files_(width<37rem)]:grid-cols-[auto_minmax(0,1fr)] [@container_files_(width<37rem)]:items-start [@container_files_(width<37rem)]:gap-3 [@container_files_(width<37rem)]:py-3">
    <FolderArtwork large open hasDocuments={client.documentCount > 0 || client.scanCount > 0} />
    <div className="[overflow-wrap:anywhere]">
      <h2 id="document-folder-title" ref={titleRef} tabIndex={-1} className="scroll-mt-24 font-display text-[clamp(1.2rem,3.25cqi,1.5rem)] font-extrabold leading-tight tracking-tight focus-visible:outline focus-visible:outline-[var(--accent)]">{client.name}</h2>
      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] font-medium leading-snug subtle">
        <span className="flex items-center gap-1.5"><Files aria-hidden="true" size={14} />{client.documentCount} {client.documentCount === 1 ? 'document' : 'documents'}</span>
        {client.customerCode && <span className="[@container_files_(min-width:24rem)]:border-l divider [@container_files_(min-width:24rem)]:pl-3">Customer ID {client.customerCode}</span>}
        <Link to={trackingPath('/documents', { layout:'scans', clientId:client.id })} className="font-semibold text-[var(--accent)] hover:underline">Filed scans{client.scanCount ? ' (' + client.scanCount + ')' : ''}</Link>
      </div>
      {client.address && <FolderAddress address={client.address} />}
    </div>
    <div className="document-folder-actions flex items-center gap-1 self-start [@container_files_(width<37rem)]:col-span-full [@container_files_(width<37rem)]:justify-end [@container_library_(width<51rem)]:absolute [@container_library_(width<51rem)]:right-[var(--gutter)] [@container_library_(width<51rem)]:top-2 [@container_library_(width<51rem)]:gap-0.5">
      <Button variant="secondary" icon={FilePlus2} onClick={onAdd} className="[@container_library_(width<51rem)]:min-h-[42px] [@container_library_(width<51rem)]:gap-1 [@container_library_(width<51rem)]:px-2.5 [@container_library_(width<51rem)]:text-xs [@container_files_(width<21rem)]:[&_svg]:hidden">Add to folder</Button>
    </div>
  </header>
}

function DocumentBrowser({ client, titleRef, folderList, onDocumentsChanged }) {
  const [query, setQuery] = useSearchParams()
  const { pathname, search, state } = useLocation()
  const navigate = useNavigate()
  const [display, setDisplay] = useState(() => localStorage.getItem(layoutKey) === 'grid' ? 'grid' : 'list')
  const results = useRef(null)
  const type = selectedType(query)
  const q = query.get('q') || ''
  const defaultView = client ? 'all' : 'active'
  const view = query.get('view') || defaultView
  const page = query.get('page') || '1'
  const dates = supportsDocumentSortingAndDates ? { from: query.get('from') || '', to: query.get('to') || '' } : {}
  const sort = supportsDocumentSortingAndDates ? query.get('sort') || 'newest' : null
  const resource = useTrackingResource(trackingPath('/documents', { clientId: client?.id, type, q, view, page, sort, ...dates }))
  const pagination = resource.data?.pagination
  const filtered = Boolean(q || dates.from || dates.to || type || view !== defaultView)
  const navigationState = client ? {
    folderList,
    documentList: trackingPath('/documents', {
      ...directoryFilters(query), folder: client.id, type, q, sort, ...dates, view: view === 'all' ? '' : view, page: page === '1' ? '' : page,
    }),
  } : { documentList: pathname + search, folderList: state?.folderList }

  function changeFilters(changes) {
    updateWorkspaceQuery(setQuery, next => {
      if (client) next.set('folder', client.id)
      else {
        next.set('layout', 'list')
        next.delete('drPage')
        next.delete('blPage')
      }
      updateFilters(next, changes, defaultView)
    }, client ? undefined : state)
  }

  function documentsChanged() {
    resource.reload()
    onDocumentsChanged?.()
  }

  function createDocument() {
    navigate(trackingPath('/documents/new', { client: client?.id, type }), { state: navigationState })
  }

  return <section aria-labelledby={client ? 'document-folder-title' : 'document-list-title'}>
    {client ? <FolderHeading client={client} titleRef={titleRef} onAdd={createDocument} />
      : <h2 className="sr-only" id="document-list-title">{pluralLabels[type] || 'All documents'}</h2>}
    <LibraryTools counts={resource.data?.typeCounts} total={pagination?.total} dates={dates} sort={sort}
      inFolder={Boolean(client)} q={q} type={type} view={view} onChange={changeFilters} display={display}
      onDisplay={mode => {
        setDisplay(mode)
        localStorage.setItem(layoutKey, mode)
      }} />
    <div className="document-results scroll-mt-20" aria-busy={resource.loading} ref={results} tabIndex={-1}>
      {resource.loading ? <LoadingSkeleton rows={5} />
        : resource.error ? <DocumentError message={resource.error} onRetry={resource.reload} />
          : resource.data.data.length ? <DocumentFiles rows={resource.data.data} showActive={view === 'all'}
            showClient={!client} display={display} navigationState={navigationState} onChanged={documentsChanged} />
            : <EmptyState icon={Files} title={filtered ? `No ${pluralLabels[type]?.toLowerCase() || 'documents'} found`
              : client?.scanCount ? 'No issued documents or drafts' : client ? 'This folder is empty' : 'No active documents'}
              action={filtered ? <Button variant="secondary" onClick={() => changeFilters({ q: '', type: '', view: '', from: '', to: '' })}>Show all documents</Button>
                : <Button icon={Plus} onClick={createDocument}>New document</Button>} />}
      {pagination && (pagination.totalPages > 1 || pagination.page > 1) && <ServerPagination pagination={pagination} page={pagination.page}
        onChange={page => {
          changeFilters({ page })
          results.current.focus({ preventScroll: true })
          results.current.scrollIntoView({ behavior: 'instant' })
        }} />}
    </div>
  </section>
}

function DocumentFiles({ rows, showClient, showActive, display, navigationState, onChanged }) {
  const grid = display === 'grid'
  const row = record => <DocumentRow key={record.id} record={record} showClient={showClient} showActive={showActive} grid={grid}
    navigationState={navigationState} onChanged={onChanged} />
  if (grid) return <ul className="library-grid" aria-label="Document grid">{rows.map(row)}</ul>

  return documentsByDate(rows).map(group => <section key={group.label} className="library-day">
    <h3>{group.date ? <time dateTime={group.date}>
      <span className="library-date-inline">{group.label}</span>
      <span className="library-date-stack" aria-hidden="true">
        <strong>{group.date.slice(-2)}</strong>
        {new Date(group.date + 'T00:00:00').toLocaleDateString('en-PH', { month: 'short', year: 'numeric' })}
      </span>
    </time> : group.label}</h3>
    <ul>{group.rows.map(row)}</ul>
  </section>)
}

function DocumentRow({ record, showClient, showActive, grid, navigationState, onChanged }) {
  const reference = record.number || record.sourceSheet
  const kind = labels[record.type] || 'Document'
  const related = record.billingStatement || record.sourceDelivery
  const relatedLabel = record.billingStatement ? 'Billing' : 'DR'
  const title = record.name || kind
  const status = record.archivedAt ? 'Archived' : record.draft ? 'Draft' : record.imported ? 'Imported' : record.issuedAt ? 'Issued' : 'Active'
  const plain = !showActive && !grid && status === 'Active'
  return <li className={plain ? 'library-file library-plain' : 'library-file'} data-client={showClient}>
    <FileMark type={record.type} />
    <div className="library-identity">
      <Link to={'/documents/' + record.id} state={navigationState} className="library-open">
        <strong>{title}</strong>
        <span className="library-meta">
          {record.name && <span data-type={record.type}>{kind}</span>}
          {record.name && reference && ' · '}{reference && <span className="inline-block max-w-full">{reference}</span>}
        </span>
      </Link>
      {!grid && !record.date && record.dateLabel && <span className="library-meta">{record.dateLabel}</span>}
      {grid && <span className="library-meta">{documentDate(record)}</span>}
    </div>
    {showClient && <div className="library-client">
      <Link to={'/documents/clients/' + record.clientId} className="font-semibold hover:underline">{record.clientName}</Link>
      {record.customerId && <span className="library-meta">ID {record.customerId}</span>}
    </div>}
    <div className="library-value">
      {record.totalCents != null && <strong>{amount(record.totalCents, record.currency)}</strong>}
      {related && <Link to={'/documents/' + related.id} state={navigationState} className="library-related">
        <Link2 size={14} aria-hidden="true" />{relatedLabel} {related.number}
      </Link>}
    </div>
    {plain ? <span className="sr-only">Active</span> : <div className="library-status">
      <Badge tone={status === 'Draft' ? 'Pending' : status} title={record.imported ? 'From workbook' : undefined}>{status}</Badge>
    </div>}
    <div className="library-file-actions">
      <DocumentActions record={record} navigationState={navigationState} onChanged={onChanged} />
    </div>
  </li>
}
