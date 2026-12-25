import { DateFilters, SortField } from './TrackingFilters.jsx'
import { supportsDocumentSortingAndDates } from '../../lib/apiFeatures.js'
import { useEffect, useId, useRef, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ChevronDown, ChevronLeft, ChevronRight, FileCheck2, FilePlus2, FileSignature, FileText, Files, Folder, LayoutGrid, List, MapPin, Plus, ReceiptText, Search, SlidersHorizontal, Truck } from 'lucide-react'
import ServerPagination from '../../components/ServerPagination.jsx'
import { Badge, Button, EmptyState, IconButton, LoadingSkeleton } from '../../components/ui.jsx'
import { DocumentActions, DocumentError } from './DocumentActions.jsx'
import { ACKNOWLEDGEMENT, amount, BILLING, DELIVERY, QUOTE, documentDate, labels, trackingPath, useTrackingResource } from './documentTracking.js'

const switchGroup = 'flex gap-0.5 rounded-xl border divider bg-[color-mix(in_srgb,var(--border)_62%,var(--surface-muted))] p-[3px] subtle'
const switchItem = 'inline-flex min-h-[34px] flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-lg text-[13px] font-semibold hover:text-[var(--text)]'
const activeSwitch = 'bg-[var(--surface)] text-[var(--accent)] shadow-sm'
const tab = 'inline-flex items-center justify-center gap-1.5 -mb-px border-b-2 border-transparent text-[13px] font-semibold subtle hover:text-[var(--text)] aria-pressed:!text-[var(--accent)] aria-pressed:border-current'
const countBadge = 'ml-1.5 inline-block rounded-md bg-[var(--hover)] px-1.5 py-px align-middle text-xs font-semibold tabular-nums subtle'
const pane = 'panel relative overflow-clip [container:files/inline-size] [--gutter:clamp(.9rem,2cqi,1.5rem)]'
const control = 'field h-10 py-1.5 pl-[34px] text-[13px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]'
const controlIcon = 'pointer-events-none absolute left-3 subtle'

const pluralLabels = {
  [DELIVERY]: 'Delivery receipts', [ACKNOWLEDGEMENT]: 'Acknowledgement receipts', [BILLING]: 'Billing statements', [QUOTE]: 'Quotes',
}

const folderTypes = [
  { type: '', label: 'All files', Icon: Files },
  { type: DELIVERY, label: 'Delivery', Icon: Truck },
  { type: BILLING, label: 'Billing', Icon: ReceiptText },
  { type: ACKNOWLEDGEMENT, label: 'Acknowledgements', Icon: FileCheck2 },
  { type: QUOTE, label: 'Quotes', Icon: FileSignature },
]
const typeIcons = Object.fromEntries(folderTypes.map(({ type, Icon }) => [type, Icon]))

function directoryFilters(query) {
  return {
    clientSort: supportsDocumentSortingAndDates ? query.get('clientSort') : null,
    clientQ: query.get('clientQ'), clientPage: query.get('clientPage'),
  }
}

function updateWorkspaceQuery(setQuery, update, state) {
  // The address bar changes before React finishes rendering a navigation.
  const next = new URLSearchParams(window.location.search)
  update(next)
  setQuery(next, { replace: true, state })
}

function documentReference(record) {
  const reference = record.number || record.sourceSheet
  const typeLabel = labels[record.type] || 'Document'
  return {
    title: record.name || reference || typeLabel,
    subtitle: record.name && reference ? <>{typeLabel} · <span className="inline-block max-w-full">{reference}</span></> : typeLabel,
  }
}

function BillingLink({ statement, navigationState }) {
  return <Link to={`/documents/${statement.id}`} state={navigationState} className="font-semibold text-[var(--accent)] hover:underline">{statement.number || 'Open statement'}</Link>
}

function DocumentStatus({ record }) {
  const status = record.archivedAt ? 'Archived' : record.draft ? 'Draft' : record.imported ? 'Imported' : 'Active'
  return <Badge tone={status === 'Draft' ? 'Pending' : status} className="document-status !px-2.5 !py-1 before:size-1.5 before:rounded-full before:bg-current">{status}</Badge>
}

function SearchField({ label, value, onChange, placeholder }) {
  return <label className="document-search relative flex min-w-0 flex-1 items-center">
    <Search aria-hidden="true" size={16} className={controlIcon} />
    <input className={`${control} pr-2 [@container_files_(width<21rem)]:pr-1 [@container_files_(width<21rem)]:text-xs`} aria-label={label} type="search" value={value} onChange={event => onChange(event.target.value)}
      placeholder={placeholder} maxLength={120} />
  </label>
}

function selectedType(query) {
  const type = query.get('type')
  return Object.hasOwn(pluralLabels, type) ? type : ''
}

export function Documents() {
  const navigate = useNavigate()
  const [query] = useSearchParams()
  const { pathname, search } = useLocation()
  const current = pathname + search
  const folderSelected = Boolean(query.get('folder'))
  const list = query.get('layout') === 'list' || (!folderSelected && ['q', 'type', 'view', 'page'].some(key => query.has(key)))
  const folderQuery = directoryFilters(query)
  const views = [
    { label: 'By client', icon: Folder, active: !list, path: trackingPath('/documents', folderQuery) },
    { label: 'All documents', icon: List, active: list, path: trackingPath('/documents', { ...folderQuery, layout: 'list' }) },
  ]
  return <div className="document-workspace-frame [container:library/inline-size]">
    <header className={`document-library-header mb-5 flex items-center gap-x-6 gap-y-3 [@container_library_(width<51rem)]:mb-4 [@container_library_(width<51rem)]:flex-wrap [@container_library_(width<51rem)]:gap-x-1.5 ${!list && folderSelected ? '[@container_library_(width<51rem)]:sr-only [@container_library_(width<51rem)]:[&>nav]:hidden [@container_library_(width<51rem)]:[&>div]:hidden' : ''}`}>
      <h1 className="font-display text-[29px] font-extrabold tracking-[-.04em] [@container_library_(width<51rem)]:text-[clamp(1.2rem,6.6cqi,1.625rem)]">Documents</h1>
      <nav aria-label="Document views" className={`${switchGroup} [@container_library_(width<51rem)]:order-1 [@container_library_(width<51rem)]:w-full`}>
        {views.map(({ label, icon: Icon, active, path }) => <Link key={label} to={active ? current : path}
          className={`${switchItem} px-3 [@container_library_(width<51rem)]:min-h-[38px] [@container_library_(width<51rem)]:px-1 ${active ? activeSwitch : ''}`} aria-current={active ? 'page' : undefined}>
          <Icon aria-hidden="true" size={16} />{label}
        </Link>)}
      </nav>
      <div className="ml-auto flex items-center gap-2.5 [@container_library_(width<51rem)]:gap-1 [@container_library_(width<51rem)]:[&>button]:h-[42px]">
        <Button variant="secondary" className="[@container_library_(width<31rem)]:w-[42px] [@container_library_(width<31rem)]:px-0" icon={FileSignature} title="Generate Omnibus" aria-label="Generate Omnibus" onClick={() => navigate('/documents/omnibus')}>
          <span className="[@container_library_(width<31rem)]:hidden">Generate Omnibus</span>
        </Button>
        <Button icon={Plus} className="[@container_library_(width<31rem)]:px-2.5 [@container_library_(width<31rem)]:gap-1 [@container_library_(width<31rem)]:text-xs" aria-label="New document" onClick={() => navigate(
          trackingPath('/documents/new', { type: selectedType(query) }), { state: { documentList: current } },
        )}>New document</Button>
      </div>
    </header>
    {list ? <div className={`document-folder-details ${pane}`}><DocumentBrowser /></div> : <ClientWorkspace />}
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
  const folderList = trackingPath('/documents', filters)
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
  const countLabel = `${client.documentCount} ${client.documentCount === 1 ? 'document' : 'documents'}`
  const folderLabel = `${client.name}, ${countLabel}${client.customerCode ? `, customer ID ${client.customerCode}` : ''}`

  return <li className={`flex items-center rounded-xl pr-1 transition-colors ${selected ? 'bg-[color-mix(in_srgb,var(--accent)_9%,var(--surface))] text-[var(--accent)]' : 'hover:bg-[var(--hover)] focus-within:bg-[var(--hover)]'}`}>
    <Link ref={linkRef} to={path} aria-label={folderLabel} aria-current={selected ? 'true' : undefined}
      className="document-directory-link group flex min-h-[60px] min-w-0 flex-1 items-center gap-3 rounded-xl py-2.5 pl-2.5 pr-1 focus-visible:outline-offset-[-2px]">
      <FolderArtwork hasDocuments={client.documentCount > 0} open={selected} />
      <span className="min-w-0">
        <span className="line-clamp-2 text-[13.5px] font-semibold leading-snug [overflow-wrap:anywhere]" title={client.name}>{client.name}</span>
        <span className="mt-0.5 block text-xs subtle">{countLabel}</span>
      </span>
    </Link>
  </li>
}

export function DocumentClients() {
  return <Navigate to="/documents" replace />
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
    <FolderArtwork large open hasDocuments={client.documentCount > 0} />
    <div className="[overflow-wrap:anywhere]">
      <h2 id="document-folder-title" ref={titleRef} tabIndex={-1} className="scroll-mt-24 font-display text-[clamp(1.2rem,3.25cqi,1.5rem)] font-extrabold leading-tight tracking-tight focus-visible:outline focus-visible:outline-[var(--accent)]">{client.name}</h2>
      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] font-medium leading-snug subtle">
        <span className="flex items-center gap-1.5"><Files aria-hidden="true" size={14} />{client.documentCount} {client.documentCount === 1 ? 'document' : 'documents'}</span>
        {client.customerCode && <span className="[@container_files_(min-width:24rem)]:border-l divider [@container_files_(min-width:24rem)]:pl-3">Customer ID {client.customerCode}</span>}
      </div>
      {client.address && <FolderAddress address={client.address} />}
    </div>
    <div className="document-folder-actions flex items-center gap-1 self-start [@container_files_(width<37rem)]:col-span-full [@container_files_(width<37rem)]:justify-end [@container_library_(width<51rem)]:absolute [@container_library_(width<51rem)]:right-[var(--gutter)] [@container_library_(width<51rem)]:top-2 [@container_library_(width<51rem)]:gap-0.5">
      <Button variant="secondary" icon={FilePlus2} onClick={onAdd} className="[@container_library_(width<51rem)]:min-h-[42px] [@container_library_(width<51rem)]:gap-1 [@container_library_(width<51rem)]:px-2.5 [@container_library_(width<51rem)]:text-xs [@container_files_(width<21rem)]:[&_svg]:hidden">Add to folder</Button>
    </div>
  </header>
}

const layoutKey = 'techstock-document-layout'
const displayModes = [
  { value: 'list', Icon: List, label: 'List view' },
  { value: 'grid', Icon: LayoutGrid, label: 'Grid view' },
]

function DocumentSelect({ label, icon: Icon, className, value, onChange, children }) {
  return <label className={`document-select relative min-w-0 items-center ${className}`}>
    <Icon aria-hidden="true" size={15} className={`${controlIcon} [@container_files_(width<24rem)]:hidden`} />
    <select aria-label={label} value={value} onChange={event => onChange(event.target.value)}
      className={`${control} cursor-pointer appearance-none pr-7 font-medium [@container_files_(width<24rem)]:pl-2 [@container_files_(width<24rem)]:text-xs [@container_files_(width<21rem)]:pr-5`}>
      {children}
    </select>
    <ChevronDown aria-hidden="true" size={15} className="pointer-events-none absolute right-2.5 subtle [@container_files_(width<21rem)]:right-1" />
  </label>
}

function DocumentFilters({ dates, sort, inFolder, q, type, view, onChange, display, onDisplay }) {
  return <>
    <div className="document-type-filters flex gap-[clamp(1.1rem,3.2cqi,2.2rem)] border-b divider px-[var(--gutter)] [@container_files_(width<37rem)]:hidden" role="group" aria-label="Document type">
      {folderTypes.map(({ type: value, label, Icon }) => <button key={value} type="button" aria-pressed={type === value}
        className={`${tab} min-h-12`} onClick={() => onChange({ type: value })}>
        <Icon size={16} aria-hidden="true" />{label}
      </button>)}
    </div>
    {supportsDocumentSortingAndDates && <div className="flex flex-wrap items-end gap-3 px-[var(--gutter)] pt-3">
      <DateFilters {...dates} onChange={(field, value) => onChange({ [field]: value })} />
      <SortField name={inFolder ? 'Document ID' : 'Client'} date="Document date" value={sort} onChange={sort => onChange({ sort })} />
      {(dates.from || dates.to) && <Button variant="ghost" onClick={() => onChange({ from: '', to: '' })}>Clear dates</Button>}
    </div>}
    <div className="document-toolbar flex items-center gap-2.5 px-[var(--gutter)] py-4 [@container_files_(width<37rem)]:grid [@container_files_(width<37rem)]:grid-cols-[minmax(0,1fr)_2.25rem_auto] [@container_files_(width<37rem)]:[&_.field]:h-11 [@container_files_(width<37rem)]:[&>label:first-child]:col-span-2 [@container_files_(width<24rem)]:!grid-cols-[minmax(0,1fr)_.6rem_auto] [@container_files_(width<21rem)]:!grid-cols-[minmax(0,1fr)_0_5.65rem] [@container_files_(width<21rem)]:gap-1.5">
      <SearchField label={inFolder ? 'Search this folder' : 'Search documents'} value={q} onChange={q => onChange({ q })}
        placeholder={inFolder ? 'Search this folder' : 'Name, ID or client'} />
      <DocumentSelect label="Document type" icon={Files} className="hidden [@container_files_(width<37rem)]:flex" value={type} onChange={type => onChange({ type })}>
        {folderTypes.map(({ type: value, label }) => <option key={value} value={value}>{label}</option>)}
      </DocumentSelect>
      <DocumentSelect label="Document status" icon={SlidersHorizontal} className="flex [@container_files_(width<37rem)]:col-span-2" value={view} onChange={view => onChange({ view })}>
        <option value="all">Any status</option>
        <option value="active">Active</option>
        <option value="archived">Archived</option>
      </DocumentSelect>
      <div className={`${switchGroup} !p-0.5 [@container_files_(width<37rem)]:col-start-3 [@container_files_(width<37rem)]:row-start-1`} role="group" aria-label="File layout">
        {displayModes.map(({ value, Icon, label }) => <button key={value} type="button" title={label} aria-label={label}
          className={`${switchItem} w-[34px] [@container_files_(width<37rem)]:min-h-[38px] [@container_files_(width<37rem)]:w-[38px] ${display === value ? activeSwitch : ''}`}
          aria-pressed={display === value} onClick={() => onDisplay(value)}><Icon size={17} aria-hidden="true" /></button>)}
      </div>
    </div>
  </>
}

function DocumentBrowser({ client, titleRef, folderList, onDocumentsChanged }) {
  const [query, setQuery] = useSearchParams()
  const { pathname, search, state } = useLocation()
  const navigate = useNavigate()
  const [display, setDisplay] = useState(() => localStorage.getItem(layoutKey) === 'grid' ? 'grid' : 'list')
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
      if (!Object.hasOwn(changes, 'page')) next.delete('page')
      for (const [key, value] of Object.entries(changes)) {
        if (!value || (key === 'view' && value === defaultView)) next.delete(key)
        else next.set(key, value)
      }
    }, client ? undefined : state)
  }

  function documentsChanged() {
    resource.reload()
    onDocumentsChanged?.()
  }

  function createDocument() {
    navigate(trackingPath('/documents/new', { client: client?.id, type }), { state: navigationState })
  }

  return <section aria-labelledby={client ? 'document-folder-title' : undefined} aria-label={client ? undefined : 'All documents'}>
    {client && <FolderHeading client={client} titleRef={titleRef} onAdd={createDocument} />}
    <DocumentFilters dates={dates} sort={sort} inFolder={Boolean(client)} q={q} type={type} view={view} onChange={changeFilters} display={display}
      onDisplay={mode => {
        setDisplay(mode)
        localStorage.setItem(layoutKey, mode)
      }} />
    <span className="sr-only" role="status">
      {pagination && `${pagination.total} ${pagination.total === 1 ? 'document' : 'documents'}`}
    </span>
    <div className="document-results" aria-busy={resource.loading}>
      {resource.loading ? <LoadingSkeleton rows={5} />
        : resource.error ? <DocumentError message={resource.error} onRetry={resource.reload} />
          : resource.data.data.length ? <DocumentFiles rows={resource.data.data} total={pagination.total}
            showClient={!client} display={display} navigationState={navigationState} onChanged={documentsChanged} />
            : <EmptyState icon={Files} title={filtered ? `No ${pluralLabels[type]?.toLowerCase() || 'documents'} found`
              : client ? 'This folder is empty' : 'No active documents'}
              action={filtered ? <Button variant="secondary" onClick={() => changeFilters({ q: '', type: '', view: '', from: '', to: '' })}>Clear filters</Button>
                : <Button icon={Plus} onClick={createDocument}>New document</Button>} />}
      {pagination && (pagination.totalPages > 1 || pagination.page > 1) && <ServerPagination pagination={pagination} page={pagination.page}
        onChange={value => changeFilters({ page: value === 1 ? '' : value })} />}
    </div>
  </section>
}

const fileTones = {
  [DELIVERY]: 'text-blue-700 bg-blue-100 dark:bg-blue-400/15 dark:text-blue-300',
  [BILLING]: 'text-orange-700 bg-orange-100 dark:bg-orange-400/15 dark:text-orange-300',
  [ACKNOWLEDGEMENT]: 'text-emerald-700 bg-emerald-100 dark:bg-emerald-400/15 dark:text-emerald-300',
  [QUOTE]: 'text-violet-700 bg-violet-100 dark:bg-violet-400/15 dark:text-violet-300',
}

function FileIcon({ type, grid }) {
  const Icon = typeIcons[type] || FileText
  const size = grid ? 'h-12 w-10' : 'h-[38px] w-8 [@container_files_(width<41rem)]:absolute [@container_files_(width<41rem)]:left-[var(--gutter)] [@container_files_(width<41rem)]:top-4'
  return <span aria-hidden="true" className={`relative grid shrink-0 place-items-center rounded-md pt-1.5 [clip-path:polygon(0_0,68%_0,100%_26%,100%_100%,0_100%)] ${size} ${fileTones[type] || 'bg-[var(--hover)]'}`}>
    <span className="absolute right-0 top-0 h-[26%] w-[32%] rounded-bl-[30%] bg-current opacity-40" />
    <Icon size={grid ? 21 : 17} />
  </span>
}

// Use the same grid for the headings and every list row, even with missing values.
const rowTracks = 'grid grid-cols-[var(--columns)] items-center gap-x-3 px-[var(--gutter)] [@container_files_(41rem<=width<54rem)]:gap-x-2'
const compactTracks = '[@container_files_(41rem<=width<54rem)]:[--columns:minmax(0,1fr)_5.5rem_7rem_5.5rem_3.25rem]'
const wideTracks = '[--columns:minmax(0,1fr)_6.5rem_8rem_6rem_3.5rem]'
const clientTracks = '[--columns:minmax(0,1fr)_21%_6rem_7.5rem_5.5rem_3.5rem]'

function DocumentFiles({ rows, total, showClient, display, navigationState, onChanged }) {
  const grid = display === 'grid'
  return <table className={`document-files block w-full text-left text-[13px] tabular-nums [overflow-wrap:anywhere] ${compactTracks} ${showClient ? clientTracks : wideTracks}`}
    data-display={display} aria-label={showClient ? 'All documents' : 'Documents in this folder'}>
    <thead className={grid ? 'sr-only' : 'block [@container_files_(width<41rem)]:sr-only'}>
      <tr className={`border-t divider bg-[var(--surface-muted)] py-2.5 text-xs subtle ${rowTracks}`}>
        <th scope="col">Document <span className={countBadge}>{total}</span></th>
        {showClient && <th scope="col" className="[@container_files_(41rem<=width<54rem)]:sr-only">Client</th>}
        <th scope="col">Date</th>
        <th scope="col" className="text-right">Amount</th>
        <th scope="col" className="pl-2">Status</th>
        <th scope="col"><span className="sr-only">Actions</span></th>
      </tr>
    </thead>
    <tbody className={grid ? 'grid grid-cols-[repeat(auto-fill,minmax(min(100%,15rem),1fr))] gap-3.5 px-[var(--gutter)] pb-[var(--gutter)] pt-0.5' : 'block'}>
      {rows.map(record => <DocumentRow key={record.id} record={record} grid={grid} showClient={showClient} navigationState={navigationState} onChanged={onChanged} />)}
    </tbody>
  </table>
}

const cardRow = 'grid grid-cols-[minmax(0,1fr)_auto] grid-rows-[auto_1fr_auto] items-start gap-1.5 rounded-xl border p-4 hover:border-brand-400'
const listRow = `${rowTracks} gap-y-1.5 border-t py-3.5 [@container_files_(width<41rem)]:flex [@container_files_(width<41rem)]:flex-wrap [@container_files_(width<41rem)]:pl-[calc(var(--gutter)+2.8rem)]`
const subtitleStyle = 'mt-0.5 text-xs font-normal leading-[1.45] subtle'
const compactTitle = '[@container_files_(width<41rem)]:w-full [@container_files_(width<41rem)]:pr-12'

function DocumentRow({ record, grid, showClient, navigationState, onChanged }) {
  const { title, subtitle } = documentReference(record)
  const date = documentDate(record)
  const secondary = grid ? 'relative z-10' : ''
  const hideEmpty = grid ? 'hidden' : '[@container_files_(width<41rem)]:hidden'
  const twoLines = !grid && showClient ? '[@container_files_(41rem<=width<54rem)]:row-span-2' : ''
  return <tr className={`relative divider transition-colors hover:bg-[var(--surface-muted)] focus-within:bg-[var(--surface-muted)] ${grid ? cardRow : listRow}`}>
    <td className={`min-w-0 ${grid ? 'col-span-full' : compactTitle}`}>
      <div className={`document-file-main flex min-w-0 gap-3 ${grid ? 'flex-col items-start' : 'items-center'}`}>
        <FileIcon type={record.type} grid={grid} />
        <div className="min-w-0 max-w-full">
          <Link to={`/documents/${record.id}`} state={navigationState}
            className={`text-sm font-bold hover:text-[var(--accent)] hover:underline hover:underline-offset-2 ${grid ? 'after:absolute after:inset-0 after:rounded-xl' : ''}`}>{title}</Link>
          {(record.name || record.number || record.sourceSheet) && <div className={subtitleStyle}>{subtitle}</div>}
          {record.billingStatement && <div className={subtitleStyle}>
            Billing <span className={secondary}><BillingLink statement={record.billingStatement} navigationState={navigationState} /></span>
          </div>}
        </div>
      </div>
    </td>
    {showClient && <td className={`document-file-client min-w-0 ${grid ? 'col-span-full' : `${compactTitle} [@container_files_(41rem<=width<54rem)]:col-start-1 [@container_files_(41rem<=width<54rem)]:row-start-2 [@container_files_(41rem<=width<54rem)]:pl-11`}`}>
      <Link to={`/documents/clients/${record.clientId}`} className={`font-semibold hover:text-[var(--accent)] hover:underline ${secondary}`}>{record.clientName}</Link>
      {record.customerId && <span className={`${subtitleStyle} ml-2 inline-block ${grid ? '' : '[@container_files_(min-width:54rem)]:ml-0 [@container_files_(min-width:54rem)]:block'}`}>{record.customerId}</span>}
    </td>}
    <td className={`subtle ${date === '—' ? hideEmpty : ''} ${grid ? 'col-start-1 row-start-3' : twoLines}`}>{date}</td>
    <td className={`text-right font-semibold ${record.totalCents == null ? hideEmpty : ''} ${grid ? 'col-start-2 row-start-3' : twoLines}`}>{amount(record.totalCents, record.currency)}</td>
    <td className={grid ? 'pointer-events-none absolute left-[4.2rem] top-6' : `pl-2 [@container_files_(width<41rem)]:pl-0 ${twoLines}`} title={record.imported ? 'From workbook' : undefined}>
      <DocumentStatus record={record} />
    </td>
    <td className={`text-right [&>button]:!px-2 [@container_files_(width<41rem)]:[&>button]:min-h-[42px] ${grid ? 'absolute right-3 top-4' : `[@container_files_(width<41rem)]:absolute [@container_files_(width<41rem)]:right-2 [@container_files_(width<41rem)]:top-3 ${twoLines}`}`}>
      <DocumentActions record={record} navigationState={navigationState} onChanged={onChanged} />
    </td>
  </tr>
}
