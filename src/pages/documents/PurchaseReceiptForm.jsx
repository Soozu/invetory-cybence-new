import { useEffect, useRef, useState } from 'react'
import { Check, ChevronLeft, ChevronRight, Trash2, ZoomIn, ZoomOut } from 'lucide-react'
import { Button, IconButton, Modal } from '../../components/ui.jsx'
import ScanDocumentButton from '../../components/DocumentScanner.jsx'
import ScanPagePreview from '../../components/ScanPagePreview.jsx'
import { useUnsavedChanges } from '../../hooks/useUnsavedScan.js'
import { originalPdf } from '../../lib/documentScan.js'
import { recognizePages } from '../../lib/scanRecognition.js'
import { receiptFields, receiptFile } from '../../lib/purchaseReceipt.js'
import { DocumentError } from './DocumentActions.jsx'
import { trackingRequest } from './documentTracking.js'

function Paper({ pages, remove }) {
  const [page, setPage] = useState(0)
  const [zoom, setZoom] = useState(false)
  return <div className="min-w-0 space-y-2">
    <div className="flex items-center justify-between">
      <span className="text-sm font-semibold">Page {page + 1} of {pages.length}</span>
      <div className="flex">
        {pages.length > 1 && <>
          <IconButton type="button" label="Previous page" disabled={!page} icon={ChevronLeft} onClick={() => setPage(page-1)}/>
          <IconButton type="button" label="Next page" disabled={page === pages.length-1} icon={ChevronRight} onClick={() => setPage(page+1)}/>
        </>}
        <IconButton type="button" label={zoom ? 'Fit page' : 'Zoom in'} icon={zoom ? ZoomOut : ZoomIn} onClick={() => setZoom(!zoom)}/>
        {remove && <IconButton type="button" label="Remove scan" icon={Trash2} onClick={remove}/>}
      </div>
    </div>
    <div className={'rounded-xl border divider bg-[var(--canvas)] p-3 ' + (zoom
      ? 'max-h-[46dvh] overflow-auto [&_canvas]:!max-h-none [&_canvas]:!max-w-none'
      : 'flex min-h-[20dvh] items-center justify-center')}>
      <ScanPagePreview page={pages[page]} number={page + 1}/>
    </div>
  </div>
}

export default function PurchaseReceiptForm({ item, saved, skip, close }) {
  const { row, batches, index, policy } = item
  const [pages, setPages] = useState(batches[index])
  const [edits, setEdits] = useState(row || {})
  const [suggestions, setSuggestions] = useState({})
  const [readState, setReadState] = useState('idle')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [discard, setDiscard] = useState('')
  const [imagesOnly, setImagesOnly] = useState(false)
  const [requestKey] = useState(() => crypto.randomUUID())
  const prepared = useRef(null)
  const saving = useRef(false)
  const multiple = batches.length > 1
  const more = index + 1 < batches.length
  const canScan = policy.extensions.includes('pdf')
  const values = { ...suggestions, ...edits }
  const original = pages && originalPdf(pages)
  const oversized = original?.size > policy.maxBytes
  const flatten = imagesOnly || oversized
  const dirty = Boolean(pages || (edits !== row && Object.keys(edits).length))
  useUnsavedChanges(dirty || busy)
  useEffect(() => {
    if (!pages || row) return
    const controller = new AbortController()
    setReadState('reading')
    recognizePages([pages[0]],controller.signal,() => {},receiptFields).then(([result]) => {
      if (controller.signal.aborted) return
      setSuggestions(result.fields)
      setReadState(result.failed ? 'failed' : 'ready')
    }).catch(() => {
      if (!controller.signal.aborted) setReadState('failed')
    })
    return () => controller.abort()
  }, [pages,row])

  function changeScan(next) {
    prepared.current = null
    setImagesOnly(false)
    setError('')
    setSuggestions({})
    setReadState('idle')
    setPages(next)
  }

  function field(name) {
    return { name, className:'field mt-1', value:values[name] ?? '', onChange:event => {
      const value = event.target.value
      setEdits(current => ({ ...current, [name]:value }))
      setError('')
    } }
  }

  function cancel() {
    if (saving.current) return
    if (discard) { setDiscard(''); return }
    if (dirty) setDiscard('close')
    else close()
  }

  async function submit(event) {
    event.preventDefault()
    if (saving.current) return
    const body = new FormData(event.currentTarget)
    body.set('amount', body.get('amount').replaceAll(',', ''))
    const fields = Object.fromEntries(body)
    if (!fields.supplier.trim()) return setError('Enter the supplier or store name.')
    if (!(Number(fields.amount) > 0)) return setError('Enter a positive purchase amount.')
    body.set('requestKey', requestKey)
    if (row) body.set('version',row.version)
    saving.current = true
    setBusy(true)
    setError('')
    try {
      if (pages) {
        const key = JSON.stringify([fields.date, fields.receiptNumber, fields.supplier, flatten])
        if (prepared.current?.key !== key) prepared.current = { key, file:await receiptFile(pages, fields, policy.maxBytes, flatten) }
        body.set('file',prepared.current.file)
      }
      const result = await trackingRequest('/receipts' + (row ? '/' + row.id : ''), {
        method:row ? 'PATCH' : 'POST', body, timeoutMs:60000,
      })
      if (!result.data?.id || (pages && !result.data.hasScan)) {
        throw new Error('The server did not confirm this receipt. Check the register before starting another entry.')
      }
      saved(result.data)
    } catch (failure) {
      setError(failure.status === 0 ? 'Save not confirmed. Retry here with the same details to avoid a duplicate.'
        : failure.errors?.[0]?.message || failure.message || 'Could not save the receipt.')
    } finally { saving.current = false; setBusy(false) }
  }

  const title = multiple ? 'Receipt ' + (index + 1) + ' of ' + batches.length : row ? 'Edit purchase receipt' : 'New purchase receipt'
  return <Modal open title={title} width={pages && !discard ? 'max-w-4xl' : 'max-w-lg'} onOpenChange={open => { if (!open) cancel() }}
    description={pages ? 'Check the supplier, printed date and total before saving.' : 'Record what Cybence bought. Stock levels stay unchanged.'}>
    {discard ? <div className="space-y-4">
      <p className="text-sm" role="alert">{discard === 'skip'
        ? 'Skip this receipt? Its scan and unsaved details will be discarded. You can still review the remaining pages.'
        : 'Discard unsaved details' + (pages ? ' and remaining scans' : '') + '? Previously saved receipts will stay in the register.'}</p>
      <div className="flex justify-end gap-2">
        <Button autoFocus variant="secondary" onClick={() => setDiscard('')}>Keep editing</Button>
        <Button variant="danger" onClick={discard === 'skip' ? skip : close}>{discard === 'skip' ? 'Skip receipt' : 'Discard'}</Button>
      </div>
    </div> : <form onSubmit={submit}>
      <fieldset disabled={busy} className="min-w-0 space-y-4">
        <div className={pages ? 'grid min-w-0 gap-5 sm:grid-cols-[minmax(0,1fr)_minmax(320px,1fr)]' : ''}>
          {pages && <div className="min-w-0 space-y-3">
            <Paper pages={pages} remove={multiple ? null : () => changeScan(null)}/>
            {original && <label className="flex items-start gap-2 text-xs leading-5 subtle">
              <input type="checkbox" className="mt-1" checked={flatten} disabled={oversized}
                onChange={event => { setImagesOnly(event.target.checked); setError('') }}/>
              {oversized ? 'The original exceeds the upload limit. Only the visible pages will be saved as images in a PDF.'
                : 'Save an image-only PDF to remove forms, links and embedded files.'}
            </label>}
          </div>}
          <div className="grid min-w-0 grid-cols-2 content-start gap-3 text-xs font-semibold">
            {pages && !row && <p role="status" className="col-span-2 text-[13px] font-normal subtle">
              {readState === 'reading' ? 'Reading the receipt on this device…'
                : readState === 'failed' ? 'We could not read the receipt automatically. Enter the details manually. The scan will stay attached.'
                : Object.values(suggestions).some(Boolean)
                ? 'Suggested details from the first page. Correct any misread numbers.'
                : 'Enter the printed details. The scan will be saved with this purchase.'}
            </p>}
            <label className="col-span-2">Supplier or store<input {...field('supplier')} required maxLength={191} placeholder="Where did Cybence buy it?"/></label>
            <label className="min-w-0">Purchase date<input {...field('date')} type="date" required min="1900-01-01" max="9999-12-31"/></label>
            <label className="min-w-0">Amount (PHP)<input {...field('amount')} required inputMode="decimal"
              pattern="([0-9]{1,12}|[0-9]{1,3}(,[0-9]{3}){1,3})([.][0-9]{1,2})?" placeholder="0.00"/></label>
            <label className="col-span-2">Receipt or invoice no. <span className="subtle font-normal">Optional</span>
              <input {...field('receiptNumber')} maxLength={100} placeholder="As printed"/>
            </label>
            <label className="col-span-2">What was purchased? <span className="subtle font-normal">Optional</span>
              <textarea {...field('details')} rows={2} maxLength={1000} placeholder="Items or services"/>
            </label>
            {row?.hasScan ? <p className="col-span-2 text-xs font-normal subtle">The stored PDF will stay attached.</p>
              : !pages && canScan && <div className="col-span-2 flex items-center gap-3">
                <ScanDocumentButton singleReceipt allowPrinter onReceipts={groups => changeScan(groups[0])}/>
                <span className="font-normal subtle">Printer, camera or files</span>
              </div>}
          </div>
        </div>
        {error && <DocumentError message={error}/>}
        <div className="flex flex-wrap justify-end gap-2 border-t divider pt-4">
          {more && <Button type="button" variant="ghost" onClick={() => setDiscard('skip')}>Skip this receipt</Button>}
          <Button type="button" variant="secondary" onClick={cancel}>Cancel</Button>
          <Button type="submit" icon={Check} loading={busy}>{more ? 'Save & next' : row ? 'Save changes' : 'Save receipt'}</Button>
        </div>
      </fieldset>
    </form>}
  </Modal>
}
