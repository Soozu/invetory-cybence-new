import { expect, it, vi } from 'vitest'
import { PDFDocument } from 'pdf-lib'
import { preparePdf } from '../src/pages/documents/pdfPreviewRenderer.js'
import { readScanFiles } from '../src/lib/documentScan.js'

// Node resolves the same two local distribution files by package name instead
// of the browser URLs emitted by Vite.
vi.mock('pdfjs-dist/legacy/build/pdf.min.mjs?url', () => ({ default: 'pdfjs-dist/legacy/build/pdf.min.mjs' }))
vi.mock('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url', () => ({ default: 'pdfjs-dist/legacy/build/pdf.worker.min.mjs' }))

it('loads a synthetic PDF with the matching legacy renderer and worker', async () => {
  const source = await PDFDocument.create()
  source.addPage([300, 500])
  const file = new Blob([await source.save()], { type: 'application/pdf' })
  const load = await preparePdf(file)
  const task = load()
  try {
    const pdf = await task.promise
    expect(pdf.numPages).toBe(1)
    const page = await pdf.getPage(1)
    expect(page.getViewport({ scale: 1 })).toMatchObject({ width: 300, height: 500 })
  } finally {
    await task.destroy()
  }
})

it('honors cancellation while reading a scan, before starting a PDF task', async () => {
  const controller = new AbortController()
  const file = {
    name: 'cancelled.pdf', type: 'application/pdf', size: 1,
    async arrayBuffer() {
      controller.abort()
      return new ArrayBuffer(1)
    }
  }
  await expect(readScanFiles([file], [], controller.signal)).rejects.toMatchObject({ name: 'AbortError' })
})
