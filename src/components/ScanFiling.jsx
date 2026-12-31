import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, ChevronLeft, ChevronRight, FolderCheck, Search, ZoomIn, ZoomOut } from 'lucide-react'
import { Button, IconButton } from './ui.jsx'
import { labels } from '../pages/documents/documentTracking.js'
import { originalPdf } from '../lib/documentScan.js'
import { category, fileAttachment, findScanClients, prepareUpload } from '../lib/scanFiling.js'
import { recognizeScan } from '../lib/scanRecognition.js'
import ScanPagePreview from './ScanPagePreview.jsx'

const empty = { type:'', reference:'', date:'', customerId:'', clientName:'' }
const captions = { type:'document types', reference:'printed numbers', clientName:'client names', customerId:'customer IDs' }

function Source({ pages }) {
  const [index, setIndex] = useState(0)
  const [zoom, setZoom] = useState(false)
  return <div className="min-w-0 space-y-2">
    <div className="flex items-center justify-between gap-1">
      <span className="text-sm font-semibold">Page {index + 1} of {pages.length}</span>
      <div className="flex gap-1">
        <IconButton type="button" label="Previous scan page" icon={ChevronLeft} disabled={!index} onClick={() => setIndex(index-1)}/>
        <IconButton type="button" label="Next scan page" icon={ChevronRight} disabled={index === pages.length-1} onClick={() => setIndex(index+1)}/>
        <IconButton type="button" label={zoom ? 'Fit page' : 'Zoom in'} icon={zoom ? ZoomOut : ZoomIn} onClick={() => setZoom(!zoom)}/>
      </div>
    </div>
    <div className={'overflow-auto rounded-xl border divider bg-[var(--canvas)] p-3 ' +
      (zoom ? 'max-h-[55dvh] [&_canvas]:!max-h-none [&_canvas]:!max-w-none' : 'flex max-h-[24dvh] justify-center sm:max-h-[43dvh] [&_canvas]:!max-h-none')}>
      <ScanPagePreview page={pages[index]} number={index+1}/>
    </div>
    <p className="text-xs leading-5 subtle">{originalPdf(pages)
      ? 'The original PDF will be filed without changing its contents.'
      : 'All pages will be filed together as one PDF.'} Check the printed reference and client on every page.</p>
  </div>
}

export function ClientChoice({ client, selected, onSelect, fields }) {
  const wrongId = Boolean(fields.customerId.trim() && !client.idMatch)
  return <div className={'rounded-xl border px-3 py-2.5 text-sm ' + (selected ? 'border-brand-500 bg-brand-500/5' : 'divider')}>
    <label className="flex items-start gap-2">
      <input type="radio" name="scan-client" className="mt-1" checked={selected} disabled={!!client.duplicate || wrongId} onChange={onSelect}/>
      <span className="min-w-0 break-words">
        <strong>{client.name}</strong>
        <span className="block text-xs leading-5 subtle">{client.customerCode || 'No current ID'} {client.address && ' · ' + client.address}</span>
        {client.idMatch && <span className="block text-xs font-semibold text-emerald-700 dark:text-emerald-300">Customer ID matched</span>}
        {wrongId ? <span className="block text-xs text-amber-800 dark:text-amber-300">Different customer ID. Verify the paper and correct or clear the ID above.</span>
          : fields.clientName && !client.nameMatch && <span className="block text-xs text-amber-800 dark:text-amber-300">Check the organization name against the original.</span>}
      </span>
    </label>
    {client.tracked && <p className="mt-2 text-xs">Matching {client.tracked.archived ? 'archived ' : ''}record · <a className="underline" target="_blank" rel="noreferrer" href={'/documents/' + client.tracked.id}>View document</a></p>}
    {client.duplicate && <p className="mt-2 break-words text-xs font-semibold text-amber-800 dark:text-amber-300">
      Already filed{client.duplicate.archived ? ' (archived)' : ''} · {client.duplicate.fileName}. <a className="underline" target="_blank" rel="noreferrer" href={'/procurement/clients/' + client.id}>Check client attachments</a>
    </p>}
  </div>
}

export function ScanFields({ input }) {
  return <div className="grid grid-cols-2 gap-3 text-xs font-semibold">
    <label className="col-span-2">Document type<select {...input('type')}>
      <option value="">Select a type</option>
      {Object.keys(category).map(value => <option key={value} value={value}>{labels[value]}</option>)}
    </select></label>
    <label className="min-w-0">Printed number<input {...input('reference')} maxLength={64} placeholder="Required"/></label>
    <label className="min-w-0">Document date<input {...input('date')} type="date"/></label>
    <label className="col-span-2">Client name<input {...input('clientName')} maxLength={240} placeholder="Organization or school"/></label>
    <label className="col-span-2">Customer ID<input {...input('customerId')} maxLength={64} placeholder="If printed"/></label>
  </div>
}

export default function ScanFiling({ pages, clientId, initialConfidential = false, back, onFiled, setSaving }) {
  const [reading, setReading] = useState(1)
  const [fields, setFields] = useState(empty)
  const [warning, setWarning] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const [matches, setMatches] = useState(null)
  const [selected, setSelected] = useState(null)
  const [confirmed, setConfirmed] = useState(false)
  const [confidential, setConfidential] = useState(initialConfidential)
  const worker = useRef(null)
  const upload = useRef(null)
  const results = useRef(null)
  const confirmation = useRef(null)

  useEffect(() => {
    const controller = new AbortController()
    worker.current = controller
    recognizeScan(pages, controller.signal, setReading).then(({ fields, conflicts }) => {
      if (controller.signal.aborted) return
      setFields(fields)
      if (conflicts.length) setWarning('Pages show different ' + conflicts.map(key => captions[key]).join(', ') +
        '. Separate unrelated papers or correct the details before filing.')
      else if (!fields.clientName && !fields.customerId) setWarning('No clear client found. Enter the name under CLIENT or BILL TO, or look up the printed number.')
    }).catch(() => {
      if (!controller.signal.aborted) setWarning('Text recognition was unavailable. Enter the details from the page.')
    }).finally(() => { if (!controller.signal.aborted) setReading(0) })
    return () => controller.abort()
  }, [pages])

  function choose(client) {
    setSelected(client)
    setConfirmed(false)
    setError('')
    upload.current = null
    if (client) requestAnimationFrame(() => confirmation.current?.scrollIntoView({ block:'nearest' }))
  }

  function input(field) {
    return { className:'field mt-1', value:fields[field], onChange:event => {
      setFields({ ...fields, [field]:event.target.value })
      choose(null)
      setMatches(null)
    } }
  }

  async function search() {
    setPending(true)
    choose(null)
    setMatches(null)
    try {
      setMatches(await findScanClients(fields, clientId))
      requestAnimationFrame(() => results.current?.focus())
    } catch (failure) { setError(failure.message) }
    finally { setPending(false) }
  }

  async function file() {
    if (!confirmed || !selected || pending) return
    setPending(true)
    setSaving(true)
    setError('')
    try {
      upload.current ||= await prepareUpload(pages, fields, selected, matches.limit)
      await fileAttachment(upload.current, fields, selected, confidential)
      onFiled(selected)
    } catch (failure) { setError(failure.message) }
    finally { setPending(false); setSaving(false) }
  }

  return <fieldset className="min-w-0 space-y-3" disabled={pending}>
    <Button type="button" size="sm" variant="secondary" icon={ArrowLeft} onClick={back}>Edit pages</Button>
    <div className="grid min-w-0 gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(320px,1fr)] sm:gap-6">
      <Source pages={pages}/>
      {reading ? <div className="self-center space-y-3 text-center">
        <p role="status" className="text-sm font-semibold">Reading page {reading} of {pages.length} on this device…</p>
        <Button type="button" variant="secondary" onClick={() => { worker.current.abort(); setReading(0) }}>Enter manually</Button>
      </div> : <div className="min-w-0 space-y-3">
        <p className="text-sm font-semibold">Check the printed details</p>
        {warning && <p className="text-sm text-amber-800 dark:text-amber-300" role="alert">{warning}</p>}
        <ScanFields input={input}/>
        {!fields.date && <p className="text-xs subtle">Check the printed date. Leave it blank if the document is undated.</p>}
        <Button type="button" icon={Search} variant={matches ? 'secondary' : 'primary'} loading={pending && !selected}
          disabled={!fields.type || !fields.reference.trim()} onClick={search}>Find client</Button>
        {matches && <div tabIndex={-1} ref={results} className="space-y-2 outline-none" aria-live="polite">
          <p className="text-sm font-semibold">{matches.clients.length ? 'Choose the client to file under' : 'No matching client'}</p>
          {matches.clients.map(client => <ClientChoice key={client.id} fields={fields} client={client} selected={selected?.id === client.id} onSelect={() => choose(client)}/>)}
          {!clientId && <p className="text-xs leading-5 subtle">Missing the right client? Try a shorter name or <Link to="/procurement/clients" target="_blank" rel="noreferrer" className="underline">check Procuring Entities</Link>, then search again.</p>}
        </div>}
        {selected && <div ref={confirmation} className="space-y-3 border-t divider pt-3 text-sm">
          <label className="flex items-center gap-2"><input type="checkbox" checked={confidential} onChange={e => { setConfidential(e.target.checked); upload.current = null; setConfirmed(false) }}/>Confidential attachment</label>
          <label className="flex items-start gap-2"><input type="checkbox" className="mt-1" checked={confirmed} onChange={e => setConfirmed(e.target.checked)}/>
            <span className="break-words">I checked all pages of {labels[fields.type]} {fields.reference} for <strong>{selected.name}</strong>.</span>
          </label>
          <p className="text-xs leading-5 subtle">This saves a client attachment without issuing a new document. {confidential ? 'Only staff with confidential access can open it.' : 'Authorized staff across warehouses can open it.'}</p>
          <Button type="button" icon={FolderCheck} disabled={!confirmed} loading={pending} onClick={file}>File scan</Button>
        </div>}
        {error && <p role="alert" className="text-sm text-rose-600 dark:text-rose-300">{error}</p>}
      </div>}
    </div>
  </fieldset>
}
