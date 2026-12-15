import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Camera, Download, Eye, Folder, Printer, Trash2, Upload } from 'lucide-react'
import ServerTable from '../../components/ServerTable.jsx'
import { Button, Card, LoadingSkeleton, Modal, PageHeader } from '../../components/ui.jsx'
import { DocumentError } from './DocumentActions.jsx'
import ClientDocumentOverview from './ClientDocumentOverview.jsx'
import { downloadExport, trackingRequest, useTrackingResource } from './documentTracking.js'
import { SearchField, SortField } from './TrackingFilters.jsx'

const pageLimit = 12
const pageBytes = 10 * 1024 * 1024
const scanBytes = 40 * 1024 * 1024

function ScanCamera({ captured, close, full }) {
  const video = useRef(null)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')
  const [capturing, setCapturing] = useState(false)
  useEffect(() => {
    let stream
    let active = true
    async function start() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
          audio: false,
        })
        if (active) video.current.srcObject = stream
        else stream.getTracks().forEach(track => track.stop())
      } catch {
        if (active) setError('Camera unavailable. Check browser camera access or upload a scanned file.')
      }
    }
    start()
    return () => {
      active = false
      stream?.getTracks().forEach(track => track.stop())
    }
  }, [])

  function capture() {
    const frame = video.current
    const canvas = document.createElement('canvas')
    const scale = Math.min(1, 2000 / Math.max(frame.videoWidth, frame.videoHeight))
    canvas.width = Math.round(frame.videoWidth * scale)
    canvas.height = Math.round(frame.videoHeight * scale)
    canvas.getContext('2d').drawImage(frame, 0, 0, canvas.width, canvas.height)
    setCapturing(true)
    canvas.toBlob(blob => {
      setCapturing(false)
      if (blob) captured(new File([blob], 'Camera scan.jpg', { type: 'image/jpeg' }))
      else setError('The photo could not be captured. Try again.')
    }, 'image/jpeg', 0.85)
  }

  return <div className="space-y-2">
    {error && <DocumentError message={error} />}
    <video ref={video} autoPlay muted playsInline onLoadedData={() => setReady(true)}
      className={error ? 'hidden' : 'max-h-64 w-full rounded-lg bg-black'} aria-label="Camera preview" />
    <div className="flex gap-2">
      <Button type="button" disabled={!ready || full || capturing} onClick={capture}>Capture page</Button>
      <Button type="button" variant="secondary" onClick={close}>Close camera</Button>
    </div>
  </div>
}

function useScanPreview(file) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    const objectUrl = URL.createObjectURL(file)
    setUrl(objectUrl)
    return () => URL.revokeObjectURL(objectUrl)
  }, [file])
  return url
}

function ScanPreview({ page, index }) {
  const url = useScanPreview(page.file)
  return <figure id={`scan-preview-${page.id}`} className="overflow-hidden rounded-lg border divider bg-[var(--surface-muted)]">
    <figcaption className="border-b divider px-3 py-2 text-sm font-semibold">Page {index + 1} preview</figcaption>
    {url && <img src={url} alt={`Full preview of scanned page ${index + 1}`} className="mx-auto h-[min(44vh,420px)] w-full object-contain p-2" />}
  </figure>
}

function ScanPage({ page, index, remove, selected, select }) {
  const url = useScanPreview(page.file)
  return <li className="rounded-lg border divider p-2">
    <button type="button" onClick={select} aria-pressed={selected} aria-label={`Preview page ${index + 1}`}
      className={`block w-full rounded border ${selected ? 'border-brand-500' : 'border-transparent'}`}>
      {url && <img src={url} alt="" className="h-20 w-full rounded object-contain" />}
    </button>
    <div className="mt-1 flex flex-wrap items-center justify-between gap-1 text-xs">
      <span>Page {index + 1}</span>
      <button type="button" className="font-semibold text-brand-600" onClick={remove} aria-label={`Remove page ${index + 1}`}>Remove</button>
    </div>
  </li>
}

function PrinterScanner({ captured, remaining, onScanning, hasPages }) {
  const scanners = useTrackingResource('/archive/scanners')
  const [selection, setSelection] = useState('')
  const [source, setSource] = useState('flatbed')
  const [scanning, setScanning] = useState(false)
  const [error, setError] = useState('')
  const devices = scanners.data?.data || []
  const device = devices.find(item => item.id === selection)?.id || devices[0]?.id

  async function capture() {
    setScanning(true)
    onScanning(true)
    setError('')
    try {
      const settings = { method: 'POST', body: { device, source, limit: remaining } }
      if (source === 'feeder') {
        const { data } = await trackingRequest('/archive/scanners/page', { ...settings, timeoutMs: 270_000 })
        captured(data.pages.map((page, index) => new File(
          [Uint8Array.from(atob(page), character => character.charCodeAt(0))],
          `Feeder page ${index + 1}.jpg`, { type: 'image/jpeg' },
        )))
        if (data.interrupted) setError('The feeder stopped early. Captured pages are ready to review. Check the feeder before continuing.')
      } else {
        const blob = await trackingRequest('/archive/scanners/page', { ...settings, responseType: 'blob', timeoutMs: 95_000 })
        captured([new File([blob], 'Printer scan.jpg', { type: 'image/jpeg' })])
      }
    } catch (failure) { setError(failure.message) }
    finally { setScanning(false); onScanning(false) }
  }

  return <div className="space-y-3 rounded-lg border divider p-3">
    {scanners.loading ? <p className="text-sm subtle">Checking for Windows scanners…</p>
      : scanners.error ? <DocumentError message={scanners.error} onRetry={scanners.reload} />
      : devices.length ? <label className="block text-sm font-semibold">Printer scanner
        <select className="field mt-1 w-full" value={device} disabled={scanning} onChange={event => setSelection(event.target.value)}>
          {devices.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </label> : <p className="text-sm subtle">Windows found no scanners. Connect or turn on your printer scanner and install its Windows scan driver, then check again.</p>}
    {error && <DocumentError message={error} />}
    {device && <label className="block text-sm font-semibold">Paper source
      <select className="field mt-1 w-full" value={source} disabled={scanning} onChange={event => setSource(event.target.value)}>
        <option value="flatbed">Flatbed</option>
        <option value="feeder">Document feeder</option>
      </select>
    </label>}
    <div className="flex flex-wrap gap-2">
      <Button type="button" icon={Printer} onClick={capture} loading={scanning} disabled={!device || !remaining || scanners.loading}>{source === 'feeder' ? 'Scan feeder' : hasPages ? 'Scan next page' : 'Scan page'}</Button>
      <Button type="button" variant="secondary" disabled={scanning} onClick={scanners.reload}>Check again</Button>
    </div>
  </div>
}

function UploadDocument({ close, saved, folder }) {
  const [file, setFile] = useState(null)
  const [pages, setPages] = useState([])
  const [selectedPage, setSelectedPage] = useState(null)
  const [title, setTitle] = useState('')
  const [documentFolder, setDocumentFolder] = useState(folder || '')
  const [registerDetails, setRegisterDetails] = useState({})
  const [review, setReview] = useState(false)
  const [scanDate, setScanDate] = useState('')
  const [suggested, setSuggested] = useState(false)
  const [recognizedText, setRecognizedText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [camera, setCamera] = useState(false)
  const [printer, setPrinter] = useState(false)
  const [scanning, setScanning] = useState(false)
  const [year, month, day] = scanDate.split('-')
  const filename = scanDate && title.trim()
    ? `${month}.${day}.${year} ${title.trim().replace(/^\d{2}\.\d{2}\.\d{4}\s+/, '')}`.slice(0, 180)
      .replace(/[<>:"/\\|?*\x00-\x1f]/g, '-') + '.pdf'
    : ''

  function choose(selected) {
    if (!selected) return
    setFile(selected)
    setTitle(selected.name.replace(/\.[^.]+$/, '').slice(0, 180))
    setCamera(false)
    setPrinter(false)
  }

  function addPages(files) {
    if (!files.length) return
    if (files.some(page => page.size > pageBytes) || pages.length + files.length > pageLimit) {
      setError(`Add up to ${pageLimit} JPEG pages at 10 MB each.`)
      return
    }
    let size = pages.reduce((total, page) => total + page.file.size, 0)
    const fitting = []
    for (const file of files) {
      size += file.size
      if (size > scanBytes) break
      fitting.push(file)
    }
    setError(fitting.length < files.length ? 'The 40 MB PDF limit was reached. The pages shown were kept. Scan the remaining pages separately.' : '')
    if (!fitting.length) return
    const additions = fitting.map(file => ({ id: crypto.randomUUID(), file }))
    setSelectedPage(additions.at(-1).id)
    setPages(previous => [...previous, ...additions].slice(0, pageLimit))
  }

  async function reviewDetails() {
    setCamera(false)
    setPrinter(false)
    setError('')
    setBusy(true)
    let details = {}
    const text = []
    if (!suggested) {
      for (const page of pages.slice(0, 3)) {
        try {
          const body = new FormData()
          body.set('page', page.file)
          const { data } = await trackingRequest('/archive/scan-details', { method: 'POST', body, timeoutMs: 25_000 })
          for (const field of ['date', 'title', 'folder', 'documentNumber', 'quoteNumber', 'projectReference', 'company', 'amount']) {
            if (!details[field] && data[field]) details[field] = data[field]
          }
          if (data.recognizedText) text.push(data.recognizedText)
          if (details.date && details.title && details.folder) break
        } catch { break }
      }
      setSuggested(true)
      setRecognizedText(text.join('\n\n'))
    }
    setScanDate(previous => previous || details.date || '')
    setTitle(previous => (details.title || previous.trim()).slice(0, 169))
    if (details.folder) setDocumentFolder(details.folder)
    setRegisterDetails(previous => ({
      documentNumber: details.documentNumber || '', quoteNumber: details.quoteNumber || '',
      projectReference: details.projectReference || '', amount: details.amount || '',
      ...(details.company ? { company: details.company } : {}),
      ...previous,
    }))
    setReview(true)
    setBusy(false)
  }

  async function submit(event) {
    event.preventDefault()
    if (!file && !pages.length) { setError('Choose a file or capture at least one page.'); return }
    if (!file && !review) { await reviewDetails(); return }
    const body = new FormData(event.currentTarget)
    if (file) body.set('file', file)
    else pages.forEach(page => body.append('pages', page.file))
    setBusy(true)
    setError('')
    try {
      const { data } = await trackingRequest(file ? '/archive' : '/archive/scan', { method: 'POST', body, timeoutMs: 95_000 })
      saved(data)
    } catch (failure) { setError(failure.message) }
    finally { setBusy(false) }
  }

  return <Modal open title="Add company document" width="max-w-3xl" onOpenChange={open => { if (!open && !busy && !scanning) close() }}>
    <form className="space-y-4" onSubmit={submit}>
      {error && <DocumentError message={error} />}
      <fieldset disabled={busy} className="space-y-4">
        {!review && <div className="flex flex-wrap gap-3">
          {!pages.length && !camera && !printer && <label className="relative inline-flex cursor-pointer items-center gap-2 rounded-lg border divider px-3 py-2 text-sm font-semibold focus-within:ring-2 focus-within:ring-brand-500">
            <Upload size={16} aria-hidden="true" /> Upload file
            <input className="sr-only" type="file" accept=".pdf,.xlsx,.jpg,.jpeg,.png,.webp" onChange={event => choose(event.target.files?.[0])} />
          </label>}
          {!file && !camera && <Button type="button" variant="secondary" icon={Camera} disabled={scanning} onClick={() => { setPrinter(false); setCamera(true) }}>Scan with camera</Button>}
          {!file && !printer && <Button type="button" variant="secondary" icon={Printer} onClick={() => { setCamera(false); setPrinter(true) }}>Scan with printer</Button>}
          {!file && !scanning && <label className="relative inline-flex cursor-pointer items-center gap-2 rounded-lg border divider px-3 py-2 text-sm font-semibold focus-within:ring-2 focus-within:ring-brand-500">
            Add JPEG pages
            <input className="sr-only" type="file" accept="image/jpeg" multiple onChange={event => {
              addPages(Array.from(event.target.files || []))
              event.target.value = ''
            }} />
          </label>}
        </div>}
        {camera && <ScanCamera captured={page => addPages([page])} close={() => setCamera(false)} full={pages.length >= pageLimit} />}
        {printer && <PrinterScanner captured={addPages} remaining={pageLimit - pages.length} onScanning={setScanning} hasPages={pages.length > 0} />}
        {file && <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="break-all">{file.name}</span>
          <Button size="sm" type="button" variant="secondary" onClick={() => setFile(null)}>Remove file</Button>
        </div>}
        {!!pages.length && <>
          <div className="max-h-[56vh] space-y-3 overflow-y-auto rounded-lg border divider p-2" role="region" aria-label="All scanned pages" tabIndex={0}>
            {pages.map((page, index) => <ScanPreview key={page.id} page={page} index={index} />)}
          </div>
          <p className="text-xs subtle" role="status">{pages.length} of {pageLimit} pages. Pages are saved in the order shown.</p>
          <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {pages.map((page, index) => <ScanPage key={page.id} page={page} index={index}
              selected={page.id === selectedPage} select={() => {
                setSelectedPage(page.id)
                document.getElementById(`scan-preview-${page.id}`)?.scrollIntoView({ block: 'nearest' })
              }}
              remove={() => { setReview(false); setSuggested(false); setRecognizedText(''); setPages(previous => previous.filter(item => item.id !== page.id)) }} />)}
          </ol>
        </>}
        {review && <section className="space-y-2 rounded-lg border divider p-3">
          <h3 className="text-sm font-bold">Are these details correct?</h3>
          <p className="text-xs subtle">Check the date, document type, and client folder against the scan before saving.</p>
          <label className="block text-sm font-semibold">Document date<input className="field mt-1 w-full" name="scanDate" type="date" value={scanDate}
            onChange={event => setScanDate(event.target.value)} min="1901-01-01" max="9999-12-31" required /></label>
          {filename && <p className="break-all text-sm"><span className="subtle">Filename </span><strong>{filename}</strong></p>}
          {recognizedText && <details className="text-sm">
            <summary className="cursor-pointer font-semibold">Text read from the scan</summary>
            <p className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap text-xs subtle">{recognizedText}</p>
          </details>}
        </section>}
        <label className="block text-sm font-semibold">{review ? 'Document type or name' : 'Title'}<input className="field mt-1 w-full" name="title" value={title} onChange={event => setTitle(event.target.value)} required={review || Boolean(file)} maxLength={pages.length ? 169 : 180} /></label>
        <label className="block text-sm font-semibold">{review ? 'Client folder' : 'Folder'}<input className="field mt-1 w-full" name="folder" value={documentFolder} onChange={event => setDocumentFolder(event.target.value)} maxLength={240} placeholder="Client or department" /></label>
        {review && <div className="grid gap-3 sm:grid-cols-2">
          {[['documentNumber', 'Doc #', 255], ['quoteNumber', 'Quote #', 255], ['projectReference', 'Project reference', 1000],
            ['company', 'Company', 255], ['amount', 'Amount', 100]].map(([name, label, maxLength]) =>
            <label key={name} className="block text-sm font-semibold">{label}
              <input className="field mt-1 w-full" name={name} maxLength={maxLength}
                value={registerDetails[name] ?? (name === 'company' ? documentFolder : '')}
                onChange={event => setRegisterDetails(previous => ({ ...previous, [name]: event.target.value }))} />
            </label>)}
        </div>}
        <label className="block text-sm font-semibold">Search notes<textarea className="field mt-1 min-h-20 w-full py-2" name="notes" maxLength={1000} placeholder="Reference number, client, or keywords" /></label>
      </fieldset>
      <div className="flex justify-end gap-2">
        {review && <Button type="button" variant="secondary" disabled={busy} onClick={() => setReview(false)}>Back to scanning</Button>}
        <Button type="submit" loading={busy} disabled={scanning || (!file && !pages.length)}>
          {review ? 'Save PDF' : pages.length ? 'Review details' : 'Save document'}
        </Button>
      </div>
    </form>
  </Modal>
}

function FilePreview({ file, close }) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    const objectUrl = URL.createObjectURL(file.blob)
    setUrl(objectUrl)
    return () => URL.revokeObjectURL(objectUrl)
  }, [file])
  return <Modal open title={file.filename} width="max-w-6xl" onOpenChange={open => { if (!open) close() }}
    footer={<Button icon={Download} onClick={() => downloadExport(file)}>Download</Button>}>
    {url && (file.blob.type === 'application/pdf'
      ? <iframe title="Company document PDF" src={url} className="h-[65vh] w-full rounded-lg border divider bg-white" />
      : <img alt={file.filename} src={url} className="mx-auto max-h-[65vh] max-w-full object-contain" />)}
  </Modal>
}

function ArchiveFolders({ paths, folder, open }) {
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState('az')
  const children = new Map()
  const prefix = folder ? folder + '/' : ''
  for (const { path, count } of paths) {
    if (folder !== null && (!folder || !path.startsWith(prefix))) continue
    const name = path.slice(prefix.length).split('/')[0]
    if (name || folder === null) {
      const key = prefix + name
      children.set(key, (children.get(key) || 0) + count)
    }
  }
  if (!children.size) return folder === null ? <p className="text-sm subtle">No folders yet. Add a company document to get started.</p> : null
  const term = search.trim().toLowerCase()
  const folderName = path => path.split('/').at(-1) || 'Unfiled'
  const direction = sort === 'az' ? 1 : -1
  const matches = [...children].filter(([path]) => folderName(path).toLowerCase().includes(term))
    .sort(([a], [b]) => direction * folderName(a).localeCompare(folderName(b), undefined, { sensitivity: 'base' }))
  return <>
    <div className="mb-3 flex max-w-xl flex-wrap items-end gap-3">
      <SearchField label="Search folders" value={search} onChange={setSearch} placeholder="Folder name" />
      <SortField label="Sort folders by" name="Folder name" value={sort} onChange={setSort} />
    </div>
    {!matches.length && <p className="mb-5 text-sm subtle">No matching folders.</p>}
    <ul className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
    {matches.map(([path, count]) => <li key={path}>
      <button type="button" onClick={() => open(path)}
        className="flex w-full items-center gap-3 rounded-xl border divider bg-[var(--surface)] p-4 text-left transition hover:border-brand-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-500">
        <span className="rounded-lg bg-brand-50 p-2.5 text-brand-700 dark:bg-brand-500/20 dark:text-brand-100"><Folder size={20} aria-hidden="true" /></span>
        <span className="min-w-0">
          <strong className="block break-words text-sm">{folderName(path)}</strong>
          <span className="text-xs subtle">{count} {count === 1 ? 'file' : 'files'}</span>
        </span>
      </button>
    </li>)}
    </ul>
  </>
}

export default function CompanyArchive() {
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [format, setFormat] = useState('')
  const [sort, setSort] = useState('newest')
  const [page, setPage] = useState(1)
  const [folder, setFolder] = useState(null)
  const [view, setView] = useState('overview')
  const [overviewRevision, setOverviewRevision] = useState(0)
  const [upload, setUpload] = useState(false)
  const [preview, setPreview] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const folders = useTrackingResource('/archive/folders', 8_000)
  const filtered = Boolean(query || format)
  const showFiles = folder === null ? filtered : view === 'files'
  const fileParams = new URLSearchParams({ page, q: query, sort })
  if (format) fileParams.set('format', format)
  if (folder !== null) fileParams.set('folder', folder)
  const resource = useTrackingResource(showFiles ? `/archive?${fileParams}` : null)

  function clearFileFilters() {
    setSearch(''); setQuery(''); setFormat(''); setPage(1)
  }

  function openFolder(path) {
    setFolder(path)
    setView('overview')
    clearFileFilters()
  }

  async function openFile(row, showPreview) {
    setBusy(true)
    setError('')
    try {
      const blob = await trackingRequest(`/archive/${row.id}/file`, { responseType: 'blob', timeoutMs: 60_000 })
      const file = { filename: row.name, blob }
      if (showPreview) setPreview(file)
      else downloadExport(file)
    } catch (failure) { setError(failure.message) }
    finally { setBusy(false) }
  }

  async function deleteFile() {
    setDeleting(true)
    setDeleteError('')
    try {
      await trackingRequest(`/archive/${deleteTarget.id}`, { method: 'DELETE' })
      if (resource.data?.data.length === 1 && page > 1) {
        setPage(previous => previous - 1)
      }
      setDeleteTarget(null)
      setNotice('Document deleted.')
      setOverviewRevision(previous => previous + 1)
      resource.reload()
      folders.reload()
    } catch (failure) { setDeleteError(failure.message) }
    finally { setDeleting(false) }
  }

  const columns = [
    { key: 'title', label: 'Document', render: row => <div className="break-words"><strong>{row.title}</strong><div className="text-xs subtle">{row.name}</div></div> },
    { key: 'folder', label: 'Folder', render: row => row.folder || '—' },
    { key: 'actions', label: 'File', render: row => <div className="flex flex-wrap gap-2">
      {(row.mimeType === 'application/pdf' || row.mimeType.startsWith('image/')) &&
        <Button size="sm" variant="secondary" icon={Eye} disabled={busy} onClick={() => openFile(row, true)}>Preview</Button>}
      <Button size="sm" variant="secondary" icon={Download} disabled={busy} onClick={() => openFile(row, false)}>Download</Button>
      <Button size="sm" variant="secondary" icon={Trash2} disabled={busy} onClick={() => {
        setDeleteError('')
        setDeleteTarget(row)
      }}>Delete</Button>
    </div> },
  ]

  return <>
    <PageHeader title="Company archive" actions={<Button icon={Camera} onClick={() => setUpload(true)}>Scan or upload</Button>} />
    {(folder === null || view === 'files') && <Card className="mb-5 p-4">
      <form className="flex flex-wrap items-end gap-3" onSubmit={event => { event.preventDefault(); setPage(1); setQuery(search.trim()) }}>
        <SearchField label={folder === null ? 'Search company documents' : 'Search files in this folder'} value={search}
          onChange={setSearch} placeholder="Filename, folder, notes, or indexed text" />
        <label className="block text-xs font-semibold">File format
          <select className="field mt-1.5 block min-w-36" value={format} onChange={event => { setFormat(event.target.value); setPage(1) }}>
            <option value="">All formats</option><option value="pdf">PDF</option><option value="image">Image</option><option value="xlsx">Excel</option>
          </select>
        </label>
        <SortField label="Sort files by" name="Title" date="Date added" value={sort}
          onChange={value => { setSort(value); setPage(1) }} />
        <Button type="submit" variant="secondary">Search</Button>
        {(filtered || search) && <Button type="button" variant="ghost" onClick={clearFileFilters}>Clear filters</Button>}
      </form>
    </Card>}
    {error && <DocumentError message={error} />}
    {notice && <p role="status" className="mb-4 rounded-lg bg-brand-50 px-4 py-2 text-sm text-brand-700">{notice}</p>}
    <>
      {folder !== null && <div className="mb-4 flex flex-wrap items-center gap-3">
        <Button size="sm" variant="secondary" icon={ArrowLeft} onClick={() => openFolder(folder.includes('/') ? folder.slice(0, folder.lastIndexOf('/')) : null)}>Back</Button>
        <h2 className="break-all text-base font-bold">{folder || 'Unfiled'}</h2>
      </div>}
      {folder !== null && <div className="mb-4 flex gap-2" aria-label="Client folder view">
        <Button size="sm" variant={view === 'overview' ? 'primary' : 'secondary'} aria-pressed={view === 'overview'} onClick={() => setView('overview')}>Document Overview</Button>
        <Button size="sm" variant={view === 'files' ? 'primary' : 'secondary'} aria-pressed={view === 'files'} onClick={() => setView('files')}>Files</Button>
      </div>}
      {(!showFiles || !filtered) && (folders.loading ? <LoadingSkeleton rows={3} /> : folders.error
        ? <DocumentError message={folders.error} onRetry={folders.reload} />
        : <ArchiveFolders key={folder === null ? 'all' : `folder:${folder}`} paths={folders.data?.data || []} folder={folder} open={openFolder} />)}
    </>
    {folder !== null && view === 'overview' && <ClientDocumentOverview key={folder + ':' + overviewRevision} folder={folder} openFile={openFile} busy={busy} />}
    {showFiles && (resource.loading ? <LoadingSkeleton rows={5} /> : resource.error
      ? <DocumentError message={resource.error} onRetry={resource.reload} />
      : resource.data && <ServerTable rows={resource.data.data} columns={columns} pagination={resource.data.pagination}
        onPage={setPage} emptyTitle={filtered ? 'No matching files' : 'No files in this folder'} emptyDescription={filtered ? 'Try another search term or file format.' : 'Open a subfolder or add a document.'} />)}
    {upload && <UploadDocument folder={folder} close={() => setUpload(false)} saved={document => {
      setUpload(false)
      openFolder(document.folder)
      setOverviewRevision(previous => previous + 1)
      setNotice(document.pageCount
        ? `Saved ${document.pageCount} ${document.pageCount === 1 ? 'page' : 'pages'} as one PDF. OCR found text on ${document.recognizedPages}.`
        : 'Document saved.')
      folders.reload()
      resource.reload()
    }} />}
    {preview && <FilePreview file={preview} close={() => setPreview(null)} />}
    {deleteTarget && <Modal open title="Delete this document?" description="This permanently removes the file from Company Archive."
      onOpenChange={open => { if (!open && !deleting) setDeleteTarget(null) }}
      footer={<>
        <Button variant="secondary" disabled={deleting} onClick={() => setDeleteTarget(null)}>Cancel</Button>
        <Button variant="danger" icon={Trash2} loading={deleting} onClick={deleteFile}>Delete document</Button>
      </>}>
      <p className="break-all text-sm font-semibold">{deleteTarget.name}</p>
      {deleteError && <DocumentError message={deleteError} />}
    </Modal>}
  </>
}
