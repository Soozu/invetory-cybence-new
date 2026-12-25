import { expect, it } from 'vitest'
import { fullPage } from '../src/lib/documentScan.js'
import { receiptFields, receiptFile, receiptFilename, verifyReceiptDownload } from '../src/lib/purchaseReceipt.js'

it('reads the store, printed date, invoice reference and total for an old purchase', () => {
  const text = [
    'Harbor Office Supplies', 'SOLD TO: Cybence Trading', 'Sales Invoice No. 00009',
    'DATE: 29/02/2004', 'SUBTOTAL 1,040.50', 'VAT 160.00', 'TOTAL: PHP 1,200.50',
    'CASH 2,000.00', 'CHANGE 799.50',
  ].join('\n')
  expect(receiptFields(text)).toEqual({
    supplier:'Harbor Office Supplies', receiptNumber:'00009', date:'2004-02-29', amount:'1200.50',
  })
})

it('leaves ambiguous, missing and invalid details for manual review', () => {
  expect(receiptFields('SOLD TO: CYBENCE STORE\n03/04/2023\nSubtotal 300.00\nCash 500')).toEqual({
    supplier:'', receiptNumber:'', date:'', amount:'',
  })
  expect(receiptFields('Total 400\nAmount Due 450.00').amount).toBe('')
  expect(receiptFields('2023-02-29').date).toBe('')
  expect(receiptFields('Permit Date: 2022-01-01\nDue date: 2026-01-01').date).toBe('')
  expect(receiptFields('Date: 2024-11-10\nSale date: 2024-12-31').date).toBe('')
})

it('picks up labeled fields and printed month names, including dates before 2000', () => {
  expect(receiptFields('STORE: Riverside\nOR # 0036\nDATE: July 3, 1998\nGRAND TOTAL ₱500')).toEqual({
    supplier:'Riverside', receiptNumber:'0036', date:'1998-07-03', amount:'500.00',
  })
  expect(receiptFields('Invoice 1255\n23-Dec-2012').date).toBe('2012-12-23')
  expect(receiptFields('DATE: 12/31/2005').date).toBe('2005-12-31')
  expect(receiptFields('Supplier TIN 2000-11-12\nInvoice date: 26 May 2003').date).toBe('2003-05-26')
})

it('retains the original bytes for a complete, unedited PDF and names it by the purchase date', async () => {
  const fields = {date:'2012-05-31', supplier:'A/B Store', receiptNumber:'007'}
  const file = new File(['%PDF-1.7\nexample\n%%EOF'], 'receipt.pdf', {type:'application/pdf'})
  const original = {file, count:2}
  const pages = [0,1].map(originalIndex => ({original, originalIndex, crop:fullPage}))
  const saved = await receiptFile(pages, fields, file.size)
  expect(receiptFilename(fields)).toBe('2012-05-31 - A-B Store - 007.pdf')
  expect(saved.name).toBe(receiptFilename(fields))
  expect(await saved.text()).toBe(await file.text())
  expect(saved.type).toBe('application/pdf')
})

it('does not download a sign-in page or empty response as a receipt', async () => {
  await expect(verifyReceiptDownload(new Blob(['<html>'],{type:'text/html'}))).rejects.toThrow('receipt PDF')
  await expect(verifyReceiptDownload(new Blob([],{type:'application/pdf'}))).rejects.toThrow('receipt PDF')
  await expect(verifyReceiptDownload(new Blob(['%PDF-1.7'],{type:'application/pdf'}))).resolves.toBeUndefined()
})
