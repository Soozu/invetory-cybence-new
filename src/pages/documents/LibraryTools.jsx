import { useId, useRef, useState } from 'react'
import { FileCheck2, FileSignature, Files, LayoutGrid, List, ReceiptText, Search, SlidersHorizontal, Truck, X } from 'lucide-react'
import { Button } from '../../components/ui.jsx'
import { supportsDocumentSortingAndDates } from '../../lib/apiFeatures.js'
import { ACKNOWLEDGEMENT, BILLING, DELIVERY, QUOTE } from './documentTracking.js'
import { DateFilters, SortField } from './TrackingFilters.jsx'
import './documentLibrary.css'

const categories = [
  { type: '', label: 'All documents', short: 'All', Icon: Files },
  { type: QUOTE, label: 'Quotes', Icon: FileSignature },
  { type: DELIVERY, label: 'Delivery receipts (DR)', short: 'DRs', Icon: Truck },
  { type: BILLING, label: 'Billing', Icon: ReceiptText },
]
const fileIcons = { ...Object.fromEntries(categories.map(({ type, Icon }) => [type, Icon])), [ACKNOWLEDGEMENT]: FileCheck2 }
const statusLabels = { active: 'Active', archived: 'Archived', all: 'Any status' }
const modes = [{ key: 'list', Icon: List, label: 'List view' }, { key: 'grid', Icon: LayoutGrid, label: 'Grid view' }]

export function FileMark({ type }) {
  const Icon = fileIcons[type] || Files
  return <span aria-hidden="true" className="library-mark" data-type={type}><Icon size={18} /></span>
}

export function SearchField({ label, value, onChange, placeholder }) {
  return <label className="relative flex min-w-0 flex-1 items-center">
    <Search aria-hidden="true" size={17} className="pointer-events-none absolute left-3 subtle" />
    <input className="field h-11 !pl-9 !pr-2 text-sm" aria-label={label} type="search"
      value={value} onChange={event => onChange(event.target.value)} placeholder={placeholder} maxLength={120} />
  </label>
}

function TypeShortcuts({ type, counts, onChange, scans }) {
  const start = useRef(null)
  const total = counts && Object.values(counts).reduce((sum, count) => sum + count, 0)
  function selectType(key) {
    // The shortcut bar can be pinned midway down a long page.
    if (start.current.getBoundingClientRect().top < 68) start.current.scrollIntoView({ behavior: 'instant' })
    onChange({ type: key })
  }
  return <>
    <div ref={start} aria-hidden="true" />
    <div className="library-types" role="group" aria-label={scans ? 'Scan type' : 'Document type'}>
      {categories.map(({ type: key, label, short, Icon }) => {
        const name = scans && !key ? 'All scans' : label
        const count = counts && (key ? counts[key] ?? 0 : total)
        return <button key={key} type="button" data-type={key} aria-pressed={type === key} title={name}
          onClick={() => selectType(key)}>
          <Icon size={20} aria-hidden="true" />
          <span className="library-type-name">{name}</span>
          <span className="library-type-short" aria-hidden="true">{short || label}</span>
          <span className="library-count">{count?.toLocaleString()}</span>
        </button>
      })}
    </div>
  </>
}

export function LibraryTools({ q, type, counts, total, view, inFolder, scans, dates = {}, sort, onChange, display, onDisplay, children }) {
  const [expanded, setExpanded] = useState(false)
  const controls = useId()
  const defaultView = inFolder ? 'all' : 'active'
  const acknowledgement = type === ACKNOWLEDGEMENT
  const filtered = q || acknowledgement || view !== defaultView || dates.from || dates.to
  const label = scans ? 'Search filed scans' : inFolder ? 'Search this folder' : 'Search documents'
  const placeholder = scans ? 'Client, ID or printed number' : inFolder ? 'Name or number' : 'Client, ID or number'
  return <>
    <TypeShortcuts type={type} counts={counts} onChange={onChange} scans={scans} />
    <div className="library-controls">
      <div className="flex items-center gap-2.5">
        <SearchField label={label} value={q} placeholder={placeholder} onChange={q => onChange({ q })} />
        <Button type="button" variant="secondary" className="library-filter-button" icon={SlidersHorizontal}
          aria-label="Filters" title="Filters" aria-expanded={expanded} aria-controls={controls} onClick={() => setExpanded(!expanded)}>
          <span>Filters</span>
        </Button>
      </div>
      <div id={controls} hidden={!expanded}>
        <div className="library-options">
          <label className="flex items-center gap-2 text-[13px] font-semibold">
            Status
            <select className="field h-11 !w-auto !py-1" aria-label={scans ? 'Scan status' : 'Document status'}
              value={view} onChange={event => onChange({ view: event.target.value })}>
              {Object.entries(statusLabels).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
            </select>
          </label>
          {!scans && <button type="button" className="library-receipts" aria-pressed={acknowledgement}
            onClick={() => onChange({ type: acknowledgement ? '' : ACKNOWLEDGEMENT })}>
            <FileCheck2 aria-hidden="true" size={17} />Acknowledgements
            {counts && <span className="tabular-nums">{counts[ACKNOWLEDGEMENT] || 0}</span>}
          </button>}
          {onDisplay && <div className="flex items-center gap-1" role="group" aria-label="File layout">
            {modes.map(({ key, Icon, label }) => <button type="button" className="library-layout" key={key}
              aria-pressed={display === key} aria-label={label} title={label} onClick={() => onDisplay(key)}>
              <Icon aria-hidden="true" size={18} />
            </button>)}
          </div>}
          {supportsDocumentSortingAndDates && !scans && <>
            <DateFilters {...dates} onChange={(field, value) => onChange({ [field]: value })} />
            <SortField name={inFolder ? 'Document ID' : 'Client'} date="Document date" value={sort} onChange={sort => onChange({ sort })} />
          </>}
        </div>
      </div>
      <div className={filtered || children ? 'library-applied' : 'sr-only'}>
        <span role="status" className="text-[13px] font-semibold subtle">
          {total != null && total.toLocaleString() + (total === 1 ? ' result' : ' results')}
        </span>
        {children}
        {acknowledgement && <button type="button" aria-label="Clear acknowledgements filter" onClick={() => onChange({ type: '' })}>Acknowledgements <X aria-hidden="true" size={14} /></button>}
        {view !== defaultView && <button type="button" onClick={() => onChange({ view: '' })}>
          <span className="sr-only">Clear status filter</span>{statusLabels[view]} <X aria-hidden="true" size={14} />
        </button>}
        {filtered && <button type="button" className="ml-auto text-[var(--accent)] hover:underline"
          onClick={() => onChange({ q: '', type: '', view: '', from: '', to: '' })}>Clear filters</button>}
      </div>
    </div>
  </>
}
