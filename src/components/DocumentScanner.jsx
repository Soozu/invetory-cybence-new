import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Camera, Check, Contrast, Crop, Download, FilePlus2, FolderCheck, Printer, RotateCcw, RotateCw, ScanLine, Trash2 } from 'lucide-react'
import { Button, IconButton, Modal } from './ui.jsx'
import ScanCamera from './ScanCamera.jsx'
import PrinterScanner from './PrinterScanner.jsx'
import { scannerDrivers } from '../lib/localScanner.js'
import { useUnsavedChanges } from '../hooks/useUnsavedScan.js'
import ScanPagePreview from './ScanPagePreview.jsx'
import ScanFiling from './ScanFiling.jsx'
import ScanBatch from './ScanBatch.jsx'
import { createScanPdf, fullPage, movePage, pageLimit, readScanFiles, rotatePage } from '../lib/documentScan.js'
import { downloadExport } from '../pages/documents/documentTracking.js'

function defaultName() {
  const now = new Date()
  return 'Scan ' + [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(part => String(part).padStart(2, '0')).join('-')
}

function PageStrip({ pages, selected, select }) {
  const current = useRef(null)
  useEffect(() => {
    current.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [selected, pages.length])
  return <ol className="flex min-w-0 gap-2 overflow-x-auto p-1" aria-label="PDF page order">
    {pages.map((page, index) => <li key={page.id}>
      <button type="button" aria-label={'Select page ' + (index + 1)} aria-pressed={index === selected}
        ref={index === selected ? current : null} onClick={() => select(index)}
        className="relative grid h-16 w-[72px] place-items-center rounded-lg border divider bg-[var(--surface-muted)] p-1.5 aria-pressed:border-brand-500 aria-pressed:ring-1 aria-pressed:ring-brand-500">
        <ScanPagePreview page={page} number={index + 1} thumbnail/>
        <span className={'absolute bottom-1 left-1 min-w-5 rounded px-1 text-[11px] font-bold leading-5 text-white ' + (index === selected ? 'bg-brand-600' : 'bg-slate-700')}>{index + 1}</span>
      </button>
    </li>)}
  </ol>
}

function ScanDialog({ close, onUse, maxBytes, onFiled, onBatchFiled, clientId, confidential, allowPrinter, onReceipts, singleReceipt }) {
  const [drivers, setDrivers] = useState([])
  const [discoveryFailed, setDiscoveryFailed] = useState(false)
  const [printer, setPrinter] = useState(false)
  const [previous, setPrevious] = useState(null)
  const [filing, setFiling] = useState(false)
  const [stack, setStack] = useState(null)
  const [saving, setSaving] = useState(false)
  const [pages, setPages] = useState([])
  const [selected, setSelected] = useState(0)
  const [camera, setCamera] = useState(false)
  const [crop, setCrop] = useState(null)
  const [name, setName] = useState(defaultName)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [saved, setSaved] = useState('')
  const [discard, setDiscard] = useState(false)
  const fileInput = useRef(null)
  const operation = useRef(null)
  const page = pages[selected]
  const full = pages.length >= pageLimit
  useUnsavedChanges(Boolean(pages.length && !saved))

  useEffect(() => () => operation.current?.abort(), [])
  useEffect(() => {
    if (!allowPrinter) return
    const controller = new AbortController()
    setDiscoveryFailed(false)
    scannerDrivers(controller.signal).then(list => {
      if (!controller.signal.aborted) setDrivers(list)
    }).catch(failure => {
      // Disabled installations return no drivers. Older hosts may omit the route.
      if (controller.signal.aborted || [401, 403, 404].includes(failure?.status)) return
      setDiscoveryFailed(true)
    })
    return () => controller.abort()
  }, [allowPrinter])

  function change(next, index = selected) {
    setPages(next)
    setSelected(index)
    setSaved('')
    setError('')
    setCrop(null)
  }

  function edit(replacement) {
    change(pages.map(item => item === page ? replacement : item))
  }

  async function run(label, action) {
    if (operation.current) return
    const controller = new AbortController()
    operation.current = controller
    setBusy(label)
    setError('')
    try {
      await action(controller.signal)
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure.message || 'This operation failed. Please try again.')
    } finally {
      operation.current = null
      if (!controller.signal.aborted) setBusy('')
    }
  }

  async function appendFiles(files, signal, fromPrinter = false) {
    const additions = await readScanFiles(files, pages, signal, fromPrinter)
    if (signal.aborted || !additions.length) return
    const next = [...pages, ...additions]
    change(next, next.length - 1)
    if (next.length === pageLimit) setCamera(false)
    return next
  }

  function add(files) {
    if (!files.length || crop || discard) return
    return run('Preparing pages…', signal => appendFiles(files, signal))
  }

  async function scanned(file, selection, signal, sort) {
    const next = await appendFiles([file], signal, true)
    if (!next || signal.aborted) return
    setPrevious(selection)
    setPrinter(false)
    if (sort && onBatchFiled) setStack(next)
  }

  function filedBatch(completed, count) {
    // Keep the reviewer's page numbers stable. Only unfiled pages return to the editor.
    const remaining = pages.filter(item => !completed.includes(item))
    if (remaining.length) change(remaining, 0)
    else close()
    onBatchFiled(count, !remaining.length)
  }

  function save(attach) {
    return run('Creating PDF…', async signal => {
      const file = await createScanPdf(pages, name, attach ? maxBytes : Infinity, signal)
      if (signal.aborted) return
      if (attach) {
        onUse(file)
        close()
      } else {
        downloadExport({ blob: file, filename: file.name })
        setSaved(file.name)
      }
    })
  }

  function requestClose() {
    if (busy || saving) return
    if (stack) { setStack(null); return }
    if (printer) { setPrinter(false); return }
    if (filing) { setFiling(false); return }
    if (discard) { setDiscard(false); return }
    if (!pages.length || saved) { close(); return }
    setCamera(false)
    setDiscard(true)
  }

  const printerAvailable = allowPrinter && drivers.length > 0
  const canSort = Boolean(onBatchFiled && pages.length > 1)
  function useReceipts(separate) {
    onReceipts(separate ? pages.map(item => [item]) : [pages])
    close()
  }
  const sourceButtons = <>
    {printerAvailable && <Button type="button" icon={Printer} variant={page ? 'secondary' : 'primary'} disabled={full}
      aria-label="Scan from printer" className={page ? 'max-sm:!px-2.5' : ''}
      onClick={() => { setError(''); setPrinter(true) }}>{page ? 'Printer' : 'Scan from printer'}</Button>}
    <Button type="button" icon={Camera} variant={page || printerAvailable ? 'secondary' : 'primary'} disabled={full} aria-label="Open camera"
      className={page ? 'max-sm:!px-2.5' : ''} onClick={() => { setError(''); setCamera(true) }}>
      {page ? <><span className="sm:hidden">Camera</span><span className="hidden sm:inline">Open camera</span></> : 'Open camera'}
    </Button>
    <Button type="button" icon={FilePlus2} variant="secondary" disabled={full} className={page ? 'max-sm:!px-2.5' : ''}
      onClick={() => fileInput.current.click()}>{page ? 'Add files' : 'Choose files'}</Button>
  </>

  return <Modal open title={stack ? 'Sort by client' : printer ? 'Scan from printer' : filing ? 'Review and file' : onReceipts ? 'Scan purchase receipts' : 'Scan document'}
    width={stack ? 'max-w-6xl' : !printer && (page || camera) ? 'max-w-4xl' : 'max-w-xl'}
    description={stack ? 'Check each suggested document and its client before filing.' : printer ? 'Review the scanned pages before saving or filing.' : onReceipts ? (singleReceipt ? 'All pages will be attached to this purchase.' : 'Scan one receipt or load a stack with one receipt per page.') : filing ? 'Confirm the client before uploading.' : onBatchFiled ? 'Scan one document or sort a stack of papers by client.' : onFiled ? 'Review the client before filing.' : onUse ? 'Review your scan before uploading it.' : 'Create a PDF on this device.'}
    onOpenChange={open => { if (!open) requestClose() }}>
    {stack ? <ScanBatch pages={stack} back={() => setStack(null)} onFiled={filedBatch} setSaving={setSaving}/>
      : printer && printerAvailable ? <PrinterScanner drivers={drivers} previous={previous} remaining={pageLimit - pages.length} allowBatch={Boolean(onBatchFiled)}
      back={() => setPrinter(false)} onScanned={scanned}/>
      : filing ? <ScanFiling pages={pages} clientId={clientId} initialConfidential={confidential} back={() => setFiling(false)} setSaving={setSaving}
      onFiled={client => { close(); onFiled(client) }}/> : discard ? <div className="space-y-4">
      <p className="text-sm" role="alert">Discard this scan? Unsaved pages and edits will be lost.</p>
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" autoFocus variant="secondary" onClick={() => setDiscard(false)}>Keep editing</Button>
        <Button type="button" variant="danger" onClick={close}>Discard scan</Button>
      </div>
    </div> : <fieldset className="min-w-0 space-y-3 sm:space-y-4" disabled={Boolean(busy)} onDragOver={event => event.preventDefault()}
      onDrop={event => { event.preventDefault(); if (!camera) add(Array.from(event.dataTransfer.files)) }}>
      <input ref={fileInput} hidden multiple type="file" aria-label="Scan files" accept="image/jpeg,image/png,image/webp,application/pdf"
        onChange={event => { add(Array.from(event.target.files)); event.target.value = '' }}/>
      {error && <p role="alert" className="break-words rounded-lg bg-rose-50 p-3 text-sm text-rose-800 dark:bg-rose-500/10 dark:text-rose-200">{error}</p>}
      {!page && !camera && <div className="flex flex-col items-center rounded-xl border border-dashed border-brand-400/60 bg-[var(--surface-muted)] px-4 py-8 text-center sm:py-10">
        <ScanLine size={44} strokeWidth={1.5} aria-hidden="true" className="mb-4 text-[var(--accent)]"/>
        <h3 className="font-display text-base font-bold">Add your first page</h3>
        <p className="mt-1 text-sm subtle">{printerAvailable ? 'Use a scanner, take a photo or drop files here.' : 'Take a photo or drop files here.'}</p>
        <div className="mt-5 flex flex-wrap justify-center gap-2 max-sm:[&>button]:w-full">{sourceButtons}</div>
        {allowPrinter && discoveryFailed && !printerAvailable && <p role="status" className="mt-3 max-w-sm text-xs leading-5 text-amber-800 dark:text-amber-200">
          We could not check for local scanners. Use the camera, choose files or reopen this window to try again.
        </p>}
        <p className="mt-5 text-xs leading-5 subtle">JPEG, PNG, WebP or PDF · Up to {pageLimit} pages · 40 MB per batch</p>
        <p className="text-xs leading-5 subtle">{onReceipts ? 'Each purchase gets its own PDF after review.' : 'PDF pages are imported as images.'}</p>
      </div>}
      {(page || camera) && <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold tabular-nums" aria-live="polite">
          {camera ? pages.length + ' of ' + pageLimit + ' pages captured' : 'Page ' + (selected + 1) + ' of ' + pages.length}
        </h3>
        {!camera && !crop && <div className="flex flex-wrap gap-2">{sourceButtons}</div>}
        {full && <span className="text-xs subtle">Page limit reached</span>}
      </div>}
      {camera ? <ScanCamera captured={file => add([file])} close={() => setCamera(false)} full={full} busy={Boolean(busy)} hasPages={!!page}/>
        : page && <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_13rem] sm:gap-4">
          <div className="min-w-0 space-y-2">
            <div className="flex min-h-[min(24dvh,220px)] items-center justify-center rounded-xl border divider bg-[var(--canvas)] p-5 sm:min-h-[min(33dvh,280px)] sm:p-6">
              <ScanPagePreview page={page} number={selected + 1} crop={crop} onCrop={setCrop}/>
            </div>
            {!crop && <PageStrip pages={pages} selected={selected} select={index => { setSelected(index); setError('') }}/>}
          </div>
          {crop ? <div className="space-y-3">
            <h3 className="text-sm font-bold">Crop page</h3>
            <p className="text-sm leading-5 subtle">Drag the corners around your document or use the arrow keys to adjust a selected corner.</p>
            <div className="flex flex-wrap gap-2 sm:flex-col">
              <Button type="button" icon={Check} onClick={() => edit({ ...page, crop })}>Apply crop</Button>
              <Button type="button" variant="secondary" onClick={() => setCrop(fullPage)}>Full page</Button>
              <Button type="button" variant="ghost" onClick={() => setCrop(null)}>Cancel</Button>
            </div>
          </div> : <div className="space-y-2 sm:space-y-4">
            <div className="grid grid-cols-[1fr_1fr_1fr_auto] gap-1 max-sm:[&>button]:px-1 sm:grid-cols-2 sm:gap-2">
              <Button type="button" icon={Crop} variant="secondary" onClick={() => setCrop(page.crop)}>Crop</Button>
              <Button type="button" icon={RotateCw} variant="secondary" onClick={() => edit(rotatePage(page))}>Rotate</Button>
              <Button type="button" icon={Contrast} variant={page.grayscale ? 'primary' : 'secondary'} aria-pressed={page.grayscale}
                className="sm:col-span-2" aria-label="High contrast black and white" onClick={() => edit({ ...page, grayscale: !page.grayscale })}>
                <span><span className="hidden sm:inline">High contrast </span>B&amp;W</span>
              </Button>
              <Button type="button" icon={RotateCcw} variant="ghost" className="max-sm:w-9 sm:col-span-2" aria-label="Reset page" title="Reset page"
                disabled={!page.rotation && !page.grayscale && page.crop === fullPage}
                onClick={() => edit({ ...page, rotation: 0, crop: fullPage, grayscale: false })}><span className="hidden sm:inline">Reset page</span></Button>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-1 sm:border-t divider sm:pt-3">
              <div className="flex items-center gap-1">
                <IconButton type="button" icon={ArrowLeft} label="Move page earlier" disabled={selected === 0}
                  onClick={() => change(movePage(pages, selected, -1), selected - 1)}/>
                <IconButton type="button" icon={ArrowRight} label="Move page later" disabled={selected === pages.length - 1}
                  onClick={() => change(movePage(pages, selected, 1), selected + 1)}/>
              </div>
              <Button type="button" variant="ghost" icon={Trash2} className="!px-2 !text-rose-600 dark:!text-rose-300"
                onClick={() => change(pages.filter(item => item !== page), Math.max(0, Math.min(selected, pages.length - 2)))}>Remove</Button>
            </div>
            <p className="hidden text-xs leading-5 subtle sm:block">Use the arrows to change the PDF page order.</p>
          </div>}
        </div>}
      {camera && page && <PageStrip pages={pages} selected={selected} select={index => { setSelected(index); setCamera(false) }}/>}
      {page && !camera && !crop && onReceipts && <div className="flex flex-wrap justify-end gap-2 border-t divider pt-4">
        {pages.length > 1 && !singleReceipt ? <>
          <Button type="button" variant="secondary" onClick={() => useReceipts(false)}>One receipt with {pages.length} pages</Button>
          <Button type="button" icon={Check} onClick={() => useReceipts(true)}>One receipt per page</Button>
        </> : <Button type="button" icon={Check} onClick={() => useReceipts(false)}>Use scan</Button>}
      </div>}
      {page && !camera && !crop && !onReceipts && <div className="flex flex-wrap items-end gap-2 border-t divider pt-3 sm:gap-3 sm:pt-4">
        <label className={'min-w-0 flex-1 text-xs font-semibold ' + (onUse || onFiled ? 'max-sm:basis-full' : '')}>{onFiled && !onUse ? 'Download filename' : 'PDF filename'}
          <input className="field mt-1" maxLength={160} value={name} onChange={event => { setName(event.target.value); setSaved('') }}/>
        </label>
        <Button type="button" variant={onUse || onFiled ? 'secondary' : 'primary'} className="!h-11" icon={Download} disabled={!name.trim()} onClick={() => save(false)}>Save PDF</Button>
        {onUse && <Button type="button" variant={onFiled ? 'secondary' : 'primary'} icon={Check} className="!h-11" disabled={!name.trim()} onClick={() => save(true)}>Use PDF</Button>}
        {onFiled && <Button type="button" icon={ScanLine} variant={canSort ? 'secondary' : 'primary'} className="!h-11 max-sm:!px-2.5" onClick={() => setFiling(true)}>
          {canSort ? 'File as one' : 'Read & file'}
        </Button>}
        {canSort && <Button type="button" icon={FolderCheck} className="!h-11 max-sm:w-full" onClick={() => setStack(pages)}>Sort by client</Button>}
      </div>}
      {busy && <p className="text-sm subtle" role="status">{busy}</p>}
      {saved && !busy && <p className="break-all text-sm subtle" role="status">Download started for {saved}</p>}
    </fieldset>}
  </Modal>
}

export default function ScanDocumentButton({ onUse, maxBytes, disabled, className = '', compact = false, onFiled, onBatchFiled, clientId, confidential, allowPrinter = false, onReceipts, singleReceipt = false }) {
  const [open, setOpen] = useState(false)
  const label = onReceipts ? (singleReceipt ? 'Add scan' : 'Scan receipts') : 'Scan document'
  return <>
    <Button type="button" icon={ScanLine} variant={onReceipts && !singleReceipt ? 'primary' : 'secondary'} disabled={disabled} className={className}
      aria-label={label} title={label} aria-haspopup="dialog" onClick={() => setOpen(true)}>
      {compact ? <span className="[@container_library_(width<20rem)]:hidden">Scan</span> : label}
    </Button>
    {open && <ScanDialog close={() => setOpen(false)} onUse={onUse} maxBytes={maxBytes} onFiled={onFiled} onBatchFiled={onBatchFiled} clientId={clientId} confidential={confidential} allowPrinter={allowPrinter} onReceipts={onReceipts} singleReceipt={singleReceipt}/>}
  </>
}
