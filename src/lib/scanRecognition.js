import { fullPage, renderJpeg } from './documentScan.js'
import { readFields, combineFields, pageSequence } from './scanFields.js'

async function startWorker() {
  const { createWorker } = await import('tesseract.js')
  const base = new URL(import.meta.env.BASE_URL + 'ocr/v7', window.location.origin).href
  return createWorker('eng', 1, {
    workerPath:base + '/worker.min.js', corePath:base, langPath:base, workerBlobURL:false,
    errorHandler: () => {}, // report failures in the scan dialog
  })
}

// One worker per review, even when a batch mixes file types. No document
// pixels or raw OCR text are sent to a recognition service.
export async function recognizePages(pages, signal, progress, extract = readFields) {
  let worker
  function stopWorker() {
    worker?.then(engine => engine.terminate()).catch(() => {})
    worker = null
  }
  async function waitFor(task) {
    let timer, cancel
    const interrupted = new Promise((_, reject) => {
      cancel = () => reject(new Error('Reading stopped. Enter details manually.'))
      signal.addEventListener('abort', cancel, { once:true })
      timer = setTimeout(cancel, 60000)
    })
    try { return await Promise.race([task, interrupted]) } finally {
      clearTimeout(timer)
      signal.removeEventListener('abort', cancel)
    }
  }
  const results = []
  try {
    for (const [index, page] of pages.entries()) {
      signal.throwIfAborted()
      progress(index + 1)
      const text = page.crop === fullPage && page.text
      const fields = extract(text || '')
      const result = { fields, sequence:pageSequence(text || '') }
      if (!text || (extract === readFields && (!fields.clientName || !fields.type || !fields.reference))) {
        try {
          worker ||= startWorker()
          const engine = await waitFor(worker)
          const image = await renderJpeg(page)
          signal.throwIfAborted()
          const { data } = await waitFor(engine.recognize(image))
          const ocr = extract(data.text)
          result.sequence ||= pageSequence(data.text)
          if (extract === readFields && combineFields([fields, ocr]).conflicts.length) result.uncertain = true
          for (const key in fields) fields[key] ||= ocr[key]
        } catch {
          signal.throwIfAborted()
          // One damaged page must not discard the rest of a feeder stack.
          result.failed = true
          stopWorker()
        }
      }
      results.push(result)
    }
    return results
  } finally {
    stopWorker()
  }
}

export async function recognizeScan(pages, signal, progress) {
  const results = await recognizePages(pages, signal, progress)
  if (results.some(result => result.failed)) throw Error('Text recognition was unavailable.')
  return combineFields(results.map(result => result.fields))
}
