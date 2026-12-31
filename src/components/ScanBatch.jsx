import { ArrowLeft, Check, ChevronLeft, ChevronRight, Folder, FolderCheck, LoaderCircle, ZoomIn, ZoomOut } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { labels } from '../pages/documents/documentTracking.js'
import { Button, IconButton } from './ui.jsx'
import { ClientChoice, ScanFields } from './ScanFiling.jsx'
import ScanPagePreview from './ScanPagePreview.jsx'
import useScanBatch from './useScanBatch.js'

function pageRange({ start, end }) {
  return end === start + 1 ? 'Page ' + end : 'Pages ' + (start + 1) + '–' + end
}

function Folders({ batch }) {
  return <nav aria-label="Documents by client" className="min-w-0 max-h-48 space-y-4 overflow-auto pr-1 lg:max-h-[52dvh]">
    {batch.folders.map(folder => <section key={folder.key}>
      <h3 className="mb-1 flex items-start gap-2 text-sm font-bold">
        <Folder size={16} className={'mt-0.5 shrink-0 ' + (folder.key ? 'text-[var(--accent)]' : 'text-amber-600')}/>
        <span className="min-w-0 break-words">{folder.name}</span>
      </h3>
      {folder.items.map(({ group, status }) => <button key={group.start} type="button" aria-current={batch.group === group}
        onClick={() => batch.setPage(group.start)}
        className="mt-1 block w-full rounded-lg border border-transparent px-3 py-2 text-left text-[13px] hover:bg-[var(--hover)] aria-[current=true]:border-brand-400 aria-[current=true]:bg-brand-500/5">
        <span className="block break-words font-semibold">{labels[group.fields.type] || 'Unknown type'} {group.fields.reference}</span>
        <span className="mt-1 flex flex-wrap justify-between gap-x-2 text-xs subtle">
          <span>{pageRange(group)}</span>
          {group.fileError ? <span className="text-rose-600 dark:text-rose-300">Upload failed</span>
            : status === 'Ready' || status === 'Filed' ? <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300"><Check size={13}/>{status}</span>
            : <span>{batch.pending === group ? 'Matching…' : status}</span>}
        </span>
      </button>)}
    </section>)}
  </nav>
}

function Preview({ pages, batch }) {
  const { group, page, setPage, previous, arrange } = batch
  const [zoom, setZoom] = useState(false)
  return <div className="min-w-0 space-y-2">
    <div className="flex items-center justify-between gap-1">
      <span className="text-sm font-semibold">Page {page + 1} of {pages.length}</span>
      <div className="flex">
        <IconButton type="button" label="Previous page" icon={ChevronLeft} disabled={!page} onClick={() => setPage(page - 1)}/>
        <IconButton type="button" label="Next page" icon={ChevronRight} disabled={page === pages.length - 1} onClick={() => setPage(page + 1)}/>
        <IconButton type="button" label={zoom ? 'Fit page' : 'Zoom in'} icon={zoom ? ZoomOut : ZoomIn} onClick={() => setZoom(!zoom)}/>
      </div>
    </div>
    <div key={page} className={'rounded-xl border divider bg-[var(--canvas)] p-3 ' + (zoom
      ? 'max-h-[44dvh] overflow-auto [&_canvas]:!max-h-none [&_canvas]:!max-w-none'
      : 'flex min-h-[25dvh] items-center justify-center')}>
      <ScanPagePreview page={pages[page]} number={page + 1}/>
    </div>
    {!group.filed && <div className="flex flex-wrap gap-2">
      {previous && !previous.filed && <Button type="button" variant="secondary" size="sm" onClick={() => arrange(true)}>
        Join with {pageRange(previous).toLowerCase()}
      </Button>}
      {group.end - group.start > 1 && <Button type="button" variant="secondary" size="sm" onClick={() => arrange(false)}>Separate pages</Button>}
    </div>}
  </div>
}

function Details({ batch }) {
  const { group, status, update, input, pending } = batch
  const clients = group.matches?.clients
  if (group.filed) return <p className="break-words text-sm font-semibold">Filed under {group.client.name}.</p>
  return <div className="min-w-0 space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="text-sm font-bold">{pageRange(group)}</h3>
      {(group.client || group.excluded) && <button type="button" className="text-xs font-semibold text-[var(--accent)]" onClick={() => update({ excluded:!group.excluded })}>
        {group.excluded ? 'Include again' : 'Set aside'}
      </button>}
    </div>
    {group.warning && <p className="text-xs text-amber-800 dark:text-amber-300" role="alert">{group.warning}</p>}
    <ScanFields input={input}/>
    {group.lookupError ? <div className="space-y-2">
      <p className="text-sm text-rose-600 dark:text-rose-300" role="alert">{group.lookupError}</p>
      <Button type="button" size="sm" variant="secondary" onClick={() => update({ matches:null })}>Retry search</Button>
    </div> : clients ? <div className="space-y-2">
      <p className="text-xs font-semibold">{!clients.length ? 'No match. Check the spelling or try a shorter client name.'
        : group.client ? 'File under' : 'Check the paper and choose a client'}</p>
      {!clients.length && <div className="flex items-center gap-3 text-xs">
        <Link className="text-[var(--accent)] underline" to="/procurement/clients" target="_blank" rel="noreferrer">Check client directory</Link>
        <Button type="button" variant="secondary" size="sm" onClick={() => update({ matches:null })}>Search again</Button>
      </div>}
      <div className="max-h-48 space-y-2 overflow-auto">
        {clients.map(client => <ClientChoice key={client.id} client={client} fields={group.fields}
          selected={group.client?.id === client.id} onSelect={() => update({ client, excluded:false })}/>)}
      </div>
    </div> : <p className="text-xs subtle" role="status">{pending === group ? 'Finding the client…'
      : group.fields.type && group.fields.reference.trim() ? 'Waiting to match…' : 'Enter the type and printed number to find the client.'}</p>}
    {status === 'Repeated number' && <p role="alert" className="text-xs text-amber-800 dark:text-amber-300">
      Another document has the same client, type and number. Check the number or join pages from the same document.
    </p>}
    {group.client && <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" checked={Boolean(group.confidential)} onChange={event => update({ confidential:event.target.checked })}/>
      Confidential attachment
    </label>}
    {group.fileError && <p className="text-sm text-rose-600 dark:text-rose-300" role="alert">{group.fileError}</p>}
  </div>
}

export default function ScanBatch({ pages, back, onFiled, setSaving }) {
  const batch = useScanBatch(pages, setSaving, onFiled)
  const { progress, total, ready, filed, saving, pending, confirmed } = batch
  const held = total - ready - filed
  const count = ready + (ready === 1 ? ' PDF' : ' PDFs')
  return <fieldset className="min-w-0 space-y-4" disabled={Boolean(saving)}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <Button type="button" size="sm" variant="secondary" icon={ArrowLeft} onClick={back}>{filed ? 'Edit remaining pages' : 'Edit pages'}</Button>
      {!progress && <p className="text-sm font-semibold tabular-nums" role="status">
        {pending ? 'Finding clients…' : ready + ' ready'}{held > 0 && !pending ? ' · ' + held + ' for review' : ''}{filed ? ' · ' + filed + ' filed' : ''}
      </p>}
    </div>
    {progress ? <div className="flex flex-col items-center gap-4 py-10">
      <LoaderCircle className="animate-spin text-[var(--accent)]" size={24}/>
      <p className="text-sm font-semibold" role="status">Reading page {progress} of {pages.length} on this device…</p>
      <Button type="button" variant="secondary" onClick={batch.manual}>Sort manually</Button>
    </div> : <>
      <div className="grid min-w-0 gap-5 lg:grid-cols-[14rem_minmax(0,1fr)_19rem]">
        <Folders batch={batch}/>
        <div className="grid min-w-0 gap-5 sm:grid-cols-[minmax(0,1fr)_19rem] lg:contents">
          <Preview pages={pages} batch={batch}/>
          <Details batch={batch}/>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t divider pt-4">
        <div className="min-w-0 space-y-1 sm:flex-1">
          <label className="flex items-start gap-2 text-sm font-semibold">
            <input type="checkbox" className="mt-1" disabled={!ready || !!pending} checked={confirmed}
              onChange={event => batch.setConfirmed(event.target.checked)}/>
            I checked the pages, clients and numbers for all ready documents.
          </label>
          <p className="text-xs leading-5 subtle">Authorized staff across warehouses can open nonconfidential PDFs. {held > 0 && 'Other pages stay here for review.'}</p>
        </div>
        <Button type="button" icon={FolderCheck} loading={Boolean(saving)} disabled={!confirmed || !ready || !!pending} onClick={batch.save}>
          {saving ? 'Filing ' + saving + ' of ' + ready : ready ? 'File ' + count : 'File ready PDFs'}
        </Button>
      </div>
    </>}
  </fieldset>
}
