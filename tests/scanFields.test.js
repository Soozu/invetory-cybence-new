import { describe, expect, it } from 'vitest'
import { readFields, combineFields, pdfLines } from '../src/lib/scanFields.js'
import { originalPdf, fullPage } from '../src/lib/documentScan.js'

describe('client identification on paper copies', () => {
  it.each([
    ['QUOTE', 'QUOTE # 026-01', 'CLIENT\nPeña School', 'SALES_QUOTE'],
    ['DELIVERY RECEIPT', 'DR # 026-01', 'CLIENT\nPeña School', 'DELIVERY_RECEIPT'],
    ['BILLING STATEMENT', 'STATEMENT NO: 026-01', 'BILL TO: Peña School', 'BILLING_STATEMENT'],
  ])('reads the %s customer separately from the issuer, contact and PO', (title, number, header, type) => {
    expect(readFields(['Office Supply Co.', title, 'DATE 03/18/2026', number, 'CUSTOMER ID 25-04-09-01',
      header, '123 School Street', 'Client PO 0412', 'Received by: Fred'].join('\n'))).toEqual({
      type, reference:'026-01', customerId:'25-04-09-01', clientName:'Peña School', date:'2026-03-18',
    })
  })

  it('does not pick a signer, shipping address, seller or ambiguous date as the client', () => {
    expect(readFields('Demo Inc\nDR # 0042\nDATE 03/04/2026\nCustomer ID: 0023\nClient PO 001\nShip to: East\nReceived by: Anne'))
      .toMatchObject({ reference:'0042', clientName:'', date:'', customerId:'0023' })
  })

  it('leaves conflicting pages for manual review while allowing continuation pages', () => {
    const pages = ['CLIENT\nNorth School\nQUOTE # 0001', 'Page 2', 'CLIENT\nNorth School Annex\nQUOTE # 0002']
    const result = combineFields(pages.map(readFields))
    expect(result.fields).toMatchObject({ type:'SALES_QUOTE', reference:'', clientName:'' })
    expect(result.conflicts).toEqual(['clientName','reference'])
  })

  it('does not mistake an RFQ for an issued quotation or a due date for an issue date', () => {
    expect(readFields('Request for quotation No. 0123\nDue date 2026-02-18'))
      .toMatchObject({ type:'', reference:'', date:'' })
    expect(readFields('QUOTE # 0003\nPrepared for: Accounts\nCLIENT\nHarbor School\nExpires soon'))
      .toMatchObject({ type:'SALES_QUOTE', reference:'0003', clientName:'Harbor School' })
  })

  it('uses visible positions for out-of-order PDF runs', () => {
    const run = (str,x,y) => ({ str, transform:[1,0,0,1,x,y] })
    const viewport = { width:500, height:800, scale:1, convertToViewportPoint:(x,y)=>[x,y] }
    const text = pdfLines([run('Harbor School',120,131),run('BILL TO:',10,130),run('STATEMENT NO: 028',100,34),
      run('BILLING STATEMENT',110,90),run('Hidden seller',70,850)],viewport)
    expect(readFields(text)).toMatchObject({ type:'BILLING_STATEMENT', reference:'028', clientName:'Harbor School' })
  })

  it('keeps the original PDF bytes only if the complete document is untouched', () => {
    const source = { file:{ name:'Existing.pdf' }, count:2 }
    const pages = [0,1].map(originalIndex=>({ original:source, originalIndex, crop:fullPage, rotation:0, grayscale:false }))
    expect(originalPdf(pages)).toBe(source.file)
    expect(originalPdf(pages.slice(1))).toBeNull()
    expect(originalPdf([...pages].reverse())).toBeNull()
    expect(originalPdf([{...pages[0],rotation:1},pages[1]])).toBeNull()
    expect(originalPdf([{...pages[0],grayscale:true},pages[1]])).toBeNull()
    expect(originalPdf([{...pages[0],crop:{...fullPage,left:0.2}},pages[1]])).toBeNull()
  })
})
