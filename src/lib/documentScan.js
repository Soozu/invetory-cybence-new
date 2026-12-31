import { pdfLines } from './scanFields.js'
import { pixelRatio, preparePdf } from '../pages/documents/pdfPreviewRenderer.js'

export const pageLimit = 12
export const batchBytes = 40 * 1024 * 1024
export const fullPage = { left: 0, top: 0, right: 1, bottom: 1 }
const maxEdge = 2200
const minCrop = 0.08
let nextId = 0

export function pdfName(input) {
  const name = input.trim().replace(/\.pdf$/i, '').replace(/[<>:"/\\|?*\x00-\x1f\x7f]/g, '-')
    .replace(/^[.\s]+|[.\s]+$/g, '').slice(0, 160)
  return (name || 'Scan') + '.pdf'
}

export function movePage(pages, index, offset) {
  const target = index + offset
  if (!pages[index] || !pages[target]) return pages
  const result = pages.slice()
  result.splice(target, 0, ...result.splice(index, 1))
  return result
}

// Crop coordinates belong to the rotated page, in fractions of its width and height.
export function rotatePage(page) {
  const { left, top, right, bottom } = page.crop
  const crop = page.crop === fullPage ? fullPage : { left: 1 - bottom, top: left, right: 1 - top, bottom: right }
  return { ...page, rotation: (page.rotation + 1) % 4, crop }
}

export function resizeCrop(crop, horizontal, vertical, x, y) {
  const bounded = (value, min, max) => Math.min(max, Math.max(min, value))
  return {
    ...crop,
    [horizontal]: horizontal === 'left' ? bounded(x, 0, crop.right - minCrop) : bounded(x, crop.left + minCrop, 1),
    [vertical]: vertical === 'top' ? bounded(y, 0, crop.bottom - minCrop) : bounded(y, crop.top + minCrop, 1),
  }
}

export function pageGeometry(width, height, rotation, crop, limit) {
  const [w, h] = rotation % 2 ? [height, width] : [width, height]
  const croppedWidth = w * (crop.right - crop.left)
  const croppedHeight = h * (crop.bottom - crop.top)
  const scale = Math.min(1, limit / Math.max(croppedWidth, croppedHeight))
  return {
    width: Math.max(1, Math.round(croppedWidth * scale)),
    height: Math.max(1, Math.round(croppedHeight * scale)),
    x: w * crop.left, y: h * crop.top, scale,
    origin: [[0, 0], [w, 0], [w, h], [0, h]][rotation],
  }
}

function jpeg(canvas, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Could not encode this page. Try a smaller image.')), 'image/jpeg', quality)
  })
}

function draw(canvas, image, { rotation = 0, crop = fullPage, grayscale = false }, limit) {
  const { width, height, x, y, scale, origin } = pageGeometry(image.width, image.height, rotation, crop, limit)
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, width, height)
  ctx.scale(scale, scale)
  ctx.translate(origin[0] - x, origin[1] - y)
  ctx.rotate(rotation * Math.PI / 2)
  ctx.drawImage(image, 0, 0)
  if (grayscale) {
    const pixels = ctx.getImageData(0, 0, width, height)
    const data = pixels.data
    for (let i = 0; i < data.length; i += 4) {
      const gray = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114
      data[i] = data[i + 1] = data[i + 2] = (gray - 128) * 1.22 + 128
    }
    ctx.putImageData(pixels, 0, 0)
  }
}

async function preparePage(image) {
  const canvas = document.createElement('canvas')
  try {
    // Normalize camera orientation, flatten transparency and drop photo metadata.
    draw(canvas, image, {}, maxEdge)
    const source = await jpeg(canvas, 0.93)
    draw(canvas, image, {}, 900)
    const preview = await jpeg(canvas, 0.86)
    return { id: ++nextId, source, preview, rotation: 0, crop: fullPage, grayscale: false }
  } finally {
    canvas.width = canvas.height = 0
  }
}

async function readPdf(file, remaining, signal, keepOriginal) {
  const loadPdf = await preparePdf(file)
  signal.throwIfAborted()
  const task = loadPdf()
  const cancel = () => { task.destroy().catch(() => {}) }
  signal.addEventListener('abort', cancel, { once: true })
  try {
    const pdf = await task.promise
    if (pdf.numPages > remaining) throw new Error('This PDF will exceed the ' + pageLimit + '-page limit.')
    const pages = []
    const original = keepOriginal ? { file, count:pdf.numPages } : null
    for (let number = 1; number <= pdf.numPages; number++) {
      signal.throwIfAborted()
      const page = await pdf.getPage(number)
      const size = page.getViewport({ scale: 1 })
      const scale = pixelRatio(size, Math.min(3, maxEdge / Math.max(size.width, size.height)))
      const viewport = page.getViewport({ scale })
      const canvas = document.createElement('canvas')
      try {
        canvas.width = Math.ceil(viewport.width)
        canvas.height = Math.ceil(viewport.height)
        await page.render({ canvas, viewport, background: '#fff' }).promise
        const prepared = await preparePage(canvas)
        // A damaged text layer must never prevent normal page scanning.
        const text = await page.getTextContent().then(({ items }) => pdfLines(items, viewport)).catch(() => '')
        pages.push({ ...prepared, text:text.slice(0,12000), original, originalIndex:number - 1 })
      } finally {
        canvas.width = canvas.height = 0
        page.cleanup()
      }
    }
    return pages
  } catch (error) {
    if (error.name === 'PasswordException') throw new Error('Unlock this PDF before adding it.')
    if (error.name === 'InvalidPDFException') throw new Error('This PDF could not be read. Check the file and try again.')
    throw error
  } finally {
    signal.removeEventListener('abort', cancel)
    await task.destroy().catch(() => {})
  }
}

export async function readScanFiles(files, existing, signal, fromPrinter = false) {
  if (files.length + existing.length > pageLimit) throw new Error('Use up to ' + pageLimit + ' pages per scan.')
  if (files.reduce((size, file) => size + file.size, 0) > batchBytes) throw new Error('Choose up to 40 MB of files at once.')
  const additions = []
  // Process one page at a time and commit only a complete selection.
  for (const file of files) {
    signal.throwIfAborted()
    const remaining = pageLimit - existing.length - additions.length
    if (!remaining) throw new Error('Use up to ' + pageLimit + ' pages per scan.')
    if (file.type === 'application/pdf' || (!file.type && /\.pdf$/i.test(file.name))) {
      const pages = await readPdf(file, remaining, signal, !existing.length && files.length === 1)
      // Only the local scanner helper produces trusted, image-only PDFs.
      // Keep its full resolution without retaining an unbounded set of originals.
      if (fromPrinter) {
        const originals = new Set(existing.map(page => page.printerFile).filter(Boolean))
        if ([...originals].reduce((size, pdf) => size + pdf.size, file.size) <= batchBytes) {
          for (const page of pages) page.printerFile = file
        }
      }
      additions.push(...pages)
    } else {
      if (!/^image\/(jpeg|png|webp)$/.test(file.type) && (file.type || !/\.(jpe?g|png|webp)$/i.test(file.name))) {
        throw new Error('Choose a JPEG, PNG, WebP or PDF file.')
      }
      let image
      try {
        image = await createImageBitmap(file)
        additions.push(await preparePage(image))
      } catch {
        throw new Error('Could not read ' + file.name + '. Try another photo or a smaller image.')
      } finally {
        image?.close()
      }
    }
    if ([...existing, ...additions].reduce((sum, page) => sum + page.source.size, 0) > batchBytes) {
      throw new Error('These pages exceed 40 MB. Save the current scan and start another one.')
    }
  }
  return additions
}

export async function drawPreview(canvas, page, thumbnail, signal) {
  const image = await createImageBitmap(page.preview)
  try {
    if (!signal.aborted) draw(canvas, image, page, thumbnail ? 144 : 900)
  } finally {
    image.close()
  }
}

export async function renderJpeg(page, compact = false) {
  if (!compact && !page.rotation && page.crop === fullPage && !page.grayscale) return page.source
  const canvas = document.createElement('canvas')
  const image = await createImageBitmap(page.source)
  try {
    draw(canvas, image, page, compact ? 1500 : maxEdge)
    return await jpeg(canvas, compact ? 0.73 : 0.9)
  } finally {
    image.close()
    canvas.width = canvas.height = 0
  }
}

export function originalPdf(pages) {
  const original = pages[0]?.original
  if (original && pages.length === original.count && pages.every((p, index) =>
    p.original === original && p.originalIndex === index && !p.rotation && !p.grayscale && p.crop === fullPage)) {
    return original.file
  }
  return null
}

export async function createScanPdf(pages, name, maxBytes = Infinity, signal) {
  if (!pages.length || pages.length > pageLimit) throw new Error('Choose between 1 and ' + pageLimit + ' pages.')
  const { PDFDocument, PageSizes, degrees } = await import('pdf-lib')
  const originals = new Map()
  for (const compact of [false, true]) {
    // Avoid adding the current timestamp to otherwise identical exports.
    // Re-importing the same images should trigger the exact-PDF duplicate check.
    const pdf = await PDFDocument.create({ updateMetadata:false })
    for (const page of pages) {
      signal.throwIfAborted()
      // Copy only the chosen pages. Cropped pages must be rendered to remove
      // excluded pixels, and the compact retry must reduce image size.
      if (!compact && page.printerFile && page.crop === fullPage && !page.grayscale) {
        const file = page.printerFile
        if (!originals.has(file)) originals.set(file, await PDFDocument.load(await file.arrayBuffer()))
        const [sheet] = await pdf.copyPages(originals.get(file), [page.originalIndex])
        sheet.setRotation(degrees((sheet.getRotation().angle + page.rotation * 90) % 360))
        pdf.addPage(sheet)
        continue
      }
      const blob = await renderJpeg(page, compact)
      const image = await pdf.embedJpg(await blob.arrayBuffer())
      const [short, long] = PageSizes.A4
      const sheet = pdf.addPage(image.width > image.height ? [long, short] : [short, long])
      const { width, height } = sheet.getSize()
      const fit = image.scaleToFit(width - 24, height - 24)
      sheet.drawImage(image, { ...fit, x: (width - fit.width) / 2, y: (height - fit.height) / 2 })
    }
    const bytes = await pdf.save()
    if (bytes.length <= maxBytes) return new File([bytes], pdfName(name), { type: 'application/pdf' })
  }
  throw new Error('This PDF exceeds the attachment limit even after compression. Remove pages or download it instead.')
}
