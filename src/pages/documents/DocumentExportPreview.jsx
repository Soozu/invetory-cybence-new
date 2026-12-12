import { useEffect, useRef, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { ArrowDownToLine, ArrowUpRight, ChevronLeft, ChevronRight, FileSpreadsheet, FileText, LoaderCircle, Printer, X } from 'lucide-react'
import { Button, IconButton } from '../../components/ui.jsx'
import { downloadExport } from './documentTracking.js'

const zoomLevels = [50, 75, 100, 125, 150, 200]

function PreviewMessage({ children, loading = false, error = false }) {
  return <div className="flex min-h-36 flex-1 flex-col items-center justify-center gap-3 self-center rounded-xl bg-[var(--surface)] p-5 text-center text-sm subtle" role={error ? 'alert' : 'status'}>
    {loading && <LoaderCircle aria-hidden="true" size={22} className="motion-safe:animate-spin" />}
    {children}
  </div>
}

function ZoomSelect({ zoom, onZoom, fit = false }) {
  return <label className="inline-flex items-center">
    <span className="sr-only">Zoom</span>
    <select className="rounded-lg border divider bg-[var(--surface)] px-2 py-1.5 text-[13px] font-semibold" value={zoom} onChange={event => onZoom(event.target.value)}>
      {fit && <>
        <option value="fit">Fit width</option>
        <option value="page">Fit page</option>
      </>}
      {zoomLevels.map(level => <option value={level} key={level}>{level}%</option>)}
    </select>
  </label>
}

function openOriginal(blob) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.target = '_blank'
  link.rel = 'noopener noreferrer'
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

function PdfPage({ pdf, pageNumber, zoom, pixelRatio }) {
  const stage = useRef(null)
  const paper = useRef(null)
  const [bounds, setBounds] = useState({ width: 0, height: 0 })
  const [paint, setPaint] = useState(null)
  const fit = zoom === 'fit' || zoom === 'page'
  const scale = fit ? bounds.width : Number(zoom) / 75
  const fitHeight = zoom === 'page' ? bounds.height : Infinity
  const viewKey = `${pageNumber}:${zoom}:${scale}:${fitHeight}`

  useEffect(() => {
    const surface = stage.current
    const onResize = () => {
      const width = Math.max(surface.clientWidth - 48, 1)
      const height = Math.max(surface.clientHeight - 48, 1)
      setBounds(current => current.width === width && current.height === height ? current : { width, height })
    }
    const observer = new ResizeObserver(onResize)
    observer.observe(surface)
    onResize()
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!scale) return
    let active = true
    let render
    const canvas = paper.current
    async function draw() {
      const page = await pdf.getPage(pageNumber)
      if (!active) return
      const base = page.getViewport({ scale: 1 })
      const viewport = page.getViewport({ scale: fit ? Math.min(scale / base.width, fitHeight / base.height) : scale })
      const resolution = pixelRatio(viewport, Math.min(window.devicePixelRatio || 1, 2))
      canvas.width = Math.max(1, Math.round(viewport.width * resolution))
      canvas.height = Math.max(1, Math.round(viewport.height * resolution))
      canvas.style.width = `${viewport.width}px`
      canvas.style.height = `${viewport.height}px`
      render = page.render({
        canvas, viewport, background: '#fff',
        transform: [canvas.width / viewport.width, 0, 0, canvas.height / viewport.height, 0, 0],
      })
      await render.promise
      if (active) setPaint({ key: viewKey, ready: true })
    }
    draw().catch(() => {
      if (active) setPaint({ key: viewKey, ready: false })
    })
    return () => {
      active = false
      render?.cancel()
    }
  }, [fit, fitHeight, pageNumber, pdf, pixelRatio, scale, viewKey])

  useEffect(() => {
    stage.current.scrollTop = 0
    stage.current.scrollLeft = 0
  }, [pageNumber])

  const current = paint?.key === viewKey
  const ready = current && paint.ready
  return <div ref={stage} className="relative min-h-0 flex-1 overflow-auto bg-[#e4ebf5] [scrollbar-gutter:stable] focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-[var(--accent)] dark:bg-[#111c2b]" role="region" aria-label="PDF page preview" tabIndex={0}>
    <div className="flex min-h-full w-max min-w-full items-start justify-center p-6">
      <canvas ref={paper} className="flex-none bg-white shadow-[0_4px_20px_rgb(19_39_69/20%)]" hidden={!ready} aria-label={`Page ${pageNumber} of ${pdf.numPages}`} role="img" />
      {!ready && (current
        ? <PreviewMessage error>This page could not be rendered. Open the original PDF to view it.</PreviewMessage>
        : <PreviewMessage loading>Rendering page…</PreviewMessage>)}
    </div>
  </div>
}

export default function DocumentExportPreview({ preview, close, retry, restoreFocus, documentLabel }) {
  const { blob, filename, format, html, error } = preview
  const isPdf = format === 'pdf'
  const fileType = isPdf ? 'PDF' : 'Excel'
  const FileIcon = isPdf ? FileText : FileSpreadsheet
  const [page, setPage] = useState(1)
  const [zoom, setZoom] = useState(isPdf ? 'fit' : '100')
  const [renderer, setRenderer] = useState(null)
  const [renderError, setRenderError] = useState(false)
  const [printError, setPrintError] = useState(false)
  const [printing, setPrinting] = useState(false)
  const printJob = useRef(null)
  const title = useRef(null)

  useEffect(() => {
    if (!isPdf || !blob) return
    let active = true
    let task
    async function load() {
      const [module, data] = await Promise.all([import('./pdfPreviewRenderer.js'), blob.arrayBuffer()])
      if (!active) return
      task = module.loadPdf(data)
      const pdf = await task.promise
      if (active) setRenderer({ pdf, printPdf: module.printPdf, pixelRatio: module.pixelRatio })
    }
    load().catch(() => { if (active) setRenderError(true) })
    return () => {
      active = false
      printJob.current?.abort()
      task?.destroy().catch(() => {})
    }
  }, [isPdf, blob])

  async function print() {
    if (printJob.current || !renderer) return
    const job = new AbortController()
    printJob.current = job
    setPrinting(true)
    setPrintError(false)
    try {
      await renderer.printPdf(renderer.pdf, filename, job.signal)
    } catch {
      if (!job.signal.aborted) setPrintError(true)
    } finally {
      printJob.current = null
      if (!job.signal.aborted) setPrinting(false)
    }
  }

  const sheetScale = Number(zoom) / 100
  return <Dialog.Root open onOpenChange={open => { if (!open) close() }}>
    <Dialog.Portal>
      <Dialog.Overlay className="modal-overlay" />
      <Dialog.Content className="modal-content flex !h-[min(900px,calc(100dvh-36px))] !max-h-none !w-[min(1160px,calc(100vw-32px))] flex-col !overflow-hidden !rounded-2xl max-sm:!h-[calc(100dvh-16px)] max-sm:!w-[calc(100vw-16px)]" data-format={format}
        onOpenAutoFocus={event => { event.preventDefault(); title.current?.focus() }}
        onCloseAutoFocus={event => { event.preventDefault(); restoreFocus() }}>
        <header className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 border-b divider p-2.5 md:grid-cols-[auto_minmax(0,1fr)_auto_auto] md:gap-3 md:px-5 md:py-4">
          <span className={`grid size-10 place-items-center rounded-xl ${isPdf ? 'bg-rose-50 text-rose-700 dark:bg-rose-400/10 dark:text-rose-300' : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-400/10 dark:text-emerald-300'}`} aria-hidden="true"><FileIcon size={22} /></span>
          <div className="min-w-0">
            <Dialog.Title ref={title} tabIndex={-1} className="font-display text-base font-bold tracking-tight outline-none sm:text-lg">{fileType} preview</Dialog.Title>
            <Dialog.Description className="truncate text-[13px] subtle" title={filename || documentLabel}>{filename || documentLabel}</Dialog.Description>
          </div>
          <div className="col-span-full flex flex-wrap items-center gap-1.5 md:col-auto">
            {isPdf && <Button icon={Printer} variant="secondary" disabled={!renderer} loading={printing} onClick={print}>
              {printing ? 'Preparing PDF…' : 'Print PDF'}
            </Button>}
            {isPdf && <IconButton icon={ArrowUpRight} label="Open original PDF" disabled={!blob} onClick={() => openOriginal(blob)} />}
            <Button icon={ArrowDownToLine} disabled={!blob} onClick={() => downloadExport(preview)}>Download {fileType}</Button>
          </div>
          <Dialog.Close asChild><IconButton icon={X} label="Close preview" className="max-md:col-start-3 max-md:row-start-1" /></Dialog.Close>
        </header>

        {renderer && <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-b divider bg-[var(--surface-muted)] px-2.5 py-1.5 text-[13px] tabular-nums sm:px-5" role="group" aria-label="PDF view controls">
          <div className="flex items-center gap-1.5" role="group" aria-label="Page navigation">
            <IconButton icon={ChevronLeft} label="Previous page" disabled={page <= 1} onClick={() => setPage(page - 1)} />
            <span aria-live="polite">Page <strong>{page}</strong> of {renderer.pdf.numPages}</span>
            <IconButton icon={ChevronRight} label="Next page" disabled={page >= renderer.pdf.numPages} onClick={() => setPage(page + 1)} />
          </div>
          <ZoomSelect zoom={zoom} onZoom={setZoom} fit />
        </div>}
        {!isPdf && html && <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-b divider bg-[var(--surface-muted)] px-2.5 py-1.5 text-[13px] tabular-nums sm:px-5" role="group" aria-label="Excel view controls">
          <div className="inline-flex items-center gap-2 py-1.5 font-semibold"><FileSpreadsheet aria-hidden="true" size={16} /> Worksheet</div>
          <ZoomSelect zoom={zoom} onZoom={setZoom} />
        </div>}
        {printing && <span role="status" className="sr-only">Preparing PDF for printing.</span>}
        {printError && <p role="alert" className="border-b divider px-4 py-2.5 text-sm text-rose-700 dark:text-rose-300">Could not start printing. Open the original PDF to print from your browser.</p>}

        {error ? <PreviewMessage error>
          <p>{error}</p>
          <Button variant="secondary" onClick={retry}>Try again</Button>
        </PreviewMessage> : !blob || (isPdf && !renderer && !renderError) ? <PreviewMessage loading>Preparing {fileType} preview…</PreviewMessage>
          : renderError ? <PreviewMessage error>
            <p>This PDF could not be displayed in the preview.</p>
            <Button variant="secondary" icon={ArrowUpRight} onClick={() => openOriginal(blob)}>Open original PDF</Button>
          </PreviewMessage> : isPdf ? <PdfPage pdf={renderer.pdf} pageNumber={page} zoom={zoom} pixelRatio={renderer.pixelRatio} />
            : html ? <div className="flex min-h-0 flex-1 overflow-hidden bg-emerald-50 p-[clamp(8px,2vw,20px)] dark:bg-[#152726]">
              <div className="w-full overflow-hidden rounded-lg border divider bg-white shadow-sm">
                <iframe className="block origin-top-left border-0 bg-white" title="Excel worksheet" sandbox="" srcDoc={html} style={{
                  width: `${100 / sheetScale}%`, height: `${100 / sheetScale}%`, transform: `scale(${sheetScale})`,
                }} />
              </div>
            </div> : <PreviewMessage error>Worksheet preview is unavailable. Download the Excel file to view it.</PreviewMessage>}
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>
}
