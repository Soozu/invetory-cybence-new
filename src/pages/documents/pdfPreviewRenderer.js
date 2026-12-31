import rendererUrl from 'pdfjs-dist/legacy/build/pdf.min.mjs?url'
import worker from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'

export async function preparePdf(file) {
  // Load the matching, pre-minified legacy build only when a PDF is opened.
  const [{ getDocument, GlobalWorkerOptions }, data] = await Promise.all([
    import(/* @vite-ignore */ rendererUrl), file.arrayBuffer()
  ])
  GlobalWorkerOptions.workerSrc = worker
  // Allow callers to check cancellation before starting the worker.
  return () => getDocument({ data: new Uint8Array(data), enableXfa: false, useWasm: false })
}

export function pixelRatio({ width, height }, requested) {
  return Math.min(requested, 8192 / Math.max(width, height), Math.sqrt(12_000_000 / (width * height)))
}

export async function printPdf(pdf, filename, signal) {
  const frame = document.createElement('iframe')
  frame.title = 'PDF print document'
  frame.tabIndex = -1
  frame.setAttribute('aria-hidden', 'true')
  frame.className = 'pointer-events-none fixed left-0 top-0 h-px w-px border-0 opacity-0'
  document.body.append(frame)

  const target = frame.contentWindow
  const urls = []
  let cleanupTimer
  const cleanup = () => {
    window.clearTimeout(cleanupTimer)
    frame.remove()
    urls.forEach(url => URL.revokeObjectURL(url))
  }

  try {
    if (!target?.print || !target.document.body) throw new Error('Printing is unavailable.')
    const printDocument = target.document
    printDocument.title = filename
    const stylesheet = printDocument.createElement('style')
    const pageStyles = [
      '@page { margin: 0; }',
      'body { margin: 0; background: #fff; }',
      'img { display: block; break-inside: avoid; }',
      'img + img { break-before: page; }',
    ]
    printDocument.head.append(stylesheet)

    for (let index = 1; index <= pdf.numPages; index += 1) {
      signal.throwIfAborted()
      const page = await pdf.getPage(index)
      signal.throwIfAborted()
      const dimensions = page.getViewport({ scale: 1 })
      const viewport = page.getViewport({ scale: pixelRatio(dimensions, 2.25) })
      const canvas = document.createElement('canvas')
      canvas.width = Math.ceil(viewport.width)
      canvas.height = Math.ceil(viewport.height)
      const render = page.render({ canvas, viewport, intent: 'print', background: '#fff' })
      const cancel = () => render.cancel()
      signal.addEventListener('abort', cancel, { once: true })
      let image
      try {
        await render.promise
        image = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'))
      } finally {
        signal.removeEventListener('abort', cancel)
        canvas.width = canvas.height = 0
      }
      signal.throwIfAborted()
      if (!image) throw new Error('Could not prepare a page for printing.')
      const url = URL.createObjectURL(image)
      urls.push(url)

      const sheet = printDocument.createElement('img')
      sheet.alt = `Page ${index}`
      sheet.src = url
      sheet.style.width = `${dimensions.width}pt`
      sheet.style.height = `${dimensions.height}pt`
      sheet.style.page = `sheet${index}`
      pageStyles.push(`@page sheet${index} { size: ${dimensions.width}pt ${dimensions.height}pt; }`)
      printDocument.body.append(sheet)
      await sheet.decode()
    }

    stylesheet.textContent = pageStyles.join('\n')
    signal.throwIfAborted()
    target.addEventListener('afterprint', () => {
      window.clearTimeout(cleanupTimer)
      cleanupTimer = window.setTimeout(cleanup, 1000)
    }, { once: true })
    cleanupTimer = window.setTimeout(cleanup, 120_000)
    target.focus()
    target.print()
  } catch (error) {
    cleanup()
    throw error
  }
}
