import { expect, it } from 'vitest'
import { PDFDocument, PageSizes } from 'pdf-lib'
import { receiptFile } from '../src/lib/purchaseReceipt.js'
import {
  batchBytes, createScanPdf, fullPage, movePage, pageGeometry, pageLimit, pdfName, readScanFiles, resizeCrop, rotatePage,
} from '../src/lib/documentScan.js'

const page = { id: 'front', rotation: 0, crop: { left: 0.1, top: 0.2, right: 0.85, bottom: 0.9 } }

it('keeps the same portion of the original page after each clockwise turn', () => {
  let rotated = rotatePage(page)
  expect(rotated.rotation).toBe(1)
  expect(rotated.crop.left).toBeCloseTo(0.1)
  expect(rotated.crop.top).toBeCloseTo(0.1)
  expect(rotated.crop.right).toBeCloseTo(0.8)
  expect(rotated.crop.bottom).toBeCloseTo(0.85)
  for (let i = 0; i < 3; i++) rotated = rotatePage(rotated)
  expect(rotated.rotation).toBe(0)
  for (const key of Object.keys(fullPage)) expect(rotated.crop[key]).toBeCloseTo(page.crop[key])
})

it('keeps crop handles within the page and stops corners crossing', () => {
  const start = resizeCrop(fullPage, 'left', 'top', -1, 0.2)
  expect(start).toEqual({ left: 0, top: 0.2, right: 1, bottom: 1 })
  const shrunk = resizeCrop(start, 'right', 'bottom', 0, 0.1)
  expect(shrunk.right).toBeCloseTo(0.08)
  expect(shrunk.bottom - start.top).toBeCloseTo(0.08)
  expect(fullPage).toEqual({ left: 0, top: 0, right: 1, bottom: 1 })
})

it('converts the crop to image pixels before scaling the final page', () => {
  expect(pageGeometry(1200, 1600, 0, page.crop, 2200)).toEqual({
    width: 900, height: 1120, x: 120, y: 320, origin: [0, 0], scale: 1,
  })
  expect(pageGeometry(1200, 1600, 1, rotatePage(page).crop, 560)).toMatchObject({
    width: 560, height: 450, origin: [1600, 0], scale: 0.5,
  })
  expect(pageGeometry(1200, 1600, 2, fullPage, 2200).origin).toEqual([1200, 1600])
  expect(pageGeometry(1200, 1600, 3, fullPage, 2200).origin).toEqual([0, 1200])
})

it('moves a page with its edits intact without mutating the original list', () => {
  const pages = [page, { id: 'back' }, { id: 'extra' }]
  const moved = movePage(pages, 0, 1)
  expect(moved.map(item => item.id)).toEqual(['back', 'front', 'extra'])
  expect(moved[1]).toBe(page)
  expect(movePage(moved, 1, -1)).toEqual(pages)
  expect(movePage(pages, 0, -1)).toBe(pages)
  expect(movePage(pages, 2, 1)).toBe(pages)
})

it('uses a PDF file name accepted by the attachment service', () => {
  expect(pdfName('  ...Receipt / 15:00.PDF  ')).toBe('Receipt - 15-00.pdf')
  expect(pdfName('.pdf')).toBe('Scan.pdf')
  expect(pdfName('x'.repeat(240)).length).toBeLessThanOrEqual(180)
})

it('exports a readable PDF with A4 sheets oriented in scan order', async () => {
  // A white 1 × 2 JPEG. Swap its height and width to model a landscape scan.
  const portrait = Buffer.from(
    '/9j/4AAQSkZJRgABAQEAAAABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAACAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAf/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFAEBAAAAAAAAAAAAAAAAAAAAAP/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AL+AD//Z',
    'base64',
  )
  const landscape = Buffer.from(portrait)
  const height = landscape.indexOf(Buffer.from([0xff, 0xc0])) + 5
  landscape.writeUInt16BE(1, height)
  landscape.writeUInt16BE(2, height + 2)
  const pages = [landscape, portrait].map(bytes => ({ ...page, crop: fullPage, source: new Blob([bytes]) }))
  const file = await createScanPdf(pages, 'Purchase order', Infinity, new AbortController().signal)
  expect(file.name).toBe('Purchase order.pdf')
  expect(file.type).toBe('application/pdf')
  const pdf = await PDFDocument.load(await file.arrayBuffer(), { updateMetadata:false })
  expect(pdf.getCreationDate()).toBeUndefined()
  const again = await createScanPdf(pages, 'Same sheets', Infinity, new AbortController().signal)
  expect(await again.arrayBuffer()).toEqual(await file.arrayBuffer())
  // The visible copy must neither reuse the original nor copy hidden content
  // from a printer PDF. Only the reviewed images are used.
  const original = { file:new File(['private content'], 'original.pdf'), count:pages.length }
  const flattened = await receiptFile(pages.map((p,originalIndex) => ({
    ...p, original, originalIndex, printerFile:original.file,
  })), {date:'2011-01-01', supplier:'Shop'}, Infinity, true)
  expect(await flattened.arrayBuffer()).toEqual(await file.arrayBuffer())
  expect(pdf.getPages().map(sheet => [sheet.getWidth(), sheet.getHeight()])).toEqual([
    [...PageSizes.A4].reverse(), PageSizes.A4,
  ])
})

it('keeps the original printer page size, order and rotation without using preview images', async () => {
  const input = await PDFDocument.create()
  input.addPage([612, 842])
  input.addPage([420, 600])
  input.addPage([300, 400])
  const printerFile = new File([await input.save()], 'Printer scan.pdf', { type: 'application/pdf' })
  const pages = [2, 0].map(originalIndex => ({ printerFile, originalIndex, rotation: 0, crop: fullPage }))
  const result = await createScanPdf([rotatePage(pages[0]), pages[1]], 'Scanned pages', Infinity, new AbortController().signal)
  const pdf = await PDFDocument.load(await result.arrayBuffer())
  expect(pdf.getPages().map(sheet => [sheet.getWidth(), sheet.getHeight(), sheet.getRotation().angle]))
    .toEqual([[300, 400, 90], [612, 842, 0]])
})

it('rejects oversized batches and unsupported formats before decoding anything', async () => {
  const signal = new AbortController().signal
  await expect(readScanFiles([{ size: batchBytes + 1 }], [], signal)).rejects.toThrow('40 MB')
  await expect(readScanFiles([{ size: 1, type: 'text/plain' }], [], signal)).rejects.toThrow('JPEG')
  await expect(readScanFiles([{}], Array(pageLimit).fill(page), signal)).rejects.toThrow('12 pages')
  await expect(createScanPdf([], 'empty', Infinity, signal)).rejects.toThrow('between 1 and 12')
})
