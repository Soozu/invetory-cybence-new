import { describe, expect, it, vi } from 'vitest'
import { readFields, pageSequence } from '../src/lib/scanFields.js'
import { clientFolders, groupStack, regroup, scanStatus, suggestClient } from '../src/lib/scanBatch.js'
import { fileAttachment, findScanClients } from '../src/lib/scanFiling.js'
import { uploadAttachment } from '../src/services/attachmentService.js'
import { trackingRequest } from '../src/pages/documents/documentTracking.js'

vi.mock('../src/services/attachmentService.js', () => ({ uploadAttachment:vi.fn() }))
vi.mock('../src/pages/documents/documentTracking.js', async original => ({ ...await original(), trackingRequest:vi.fn() }))

const quote = 'QUOTE # Q-101\nCLIENT: North School\nCUSTOMER ID 123'
const receipt = 'DELIVERY RECEIPT\nDR # 109\nCLIENT: West School\nCUSTOMER ID 987'
const bill = 'BILLING STATEMENT\nSTATEMENT NO: 440\nBILL TO: North School\nCUSTOMER ID 123'
const north = { id:'n', name:'North School', nameMatch:true, idMatch:true }
const west = { id:'w', name:'West School', nameMatch:true, idMatch:true }
const read = text => ({ fields:readFields(text), sequence:pageSequence(text) })
const stack = (...pages) => groupStack(pages.map(read))
const ranges = groups => groups.map(g => [g.start,g.end])

describe('Store feeder sorting', () => {
  it('keeps consecutive printed pages together and sorts document entries by client without reordering their pages', () => {
    const groups = stack(quote + '\nPage 1 of 2', 'Page 2 / 2', receipt, bill, 'Signature')
    expect(ranges(groups)).toEqual([[0,2],[2,3],[3,4],[4,5]])
    const matched = groups.map(g => ({ ...g, client:suggestClient(g, [g.fields.customerId === '123' ? north : west]) }))
    expect(scanStatus(matched)).toEqual(['Ready','Ready','Ready','Needs review'])
    expect(clientFolders(matched,scanStatus(matched)).map(f=>[f.name,f.items.map(({group})=>group.start)]))
      .toEqual([['Needs review',[4]],['North School',[0,3]],['West School',[2]]])
  })

  it('splits on type, reference, date, ID or name conflicts, even with consecutive page numbers', () => {
    for (const changed of [receipt, quote.replace('101','102'), quote.replace('123','111'), quote.replace('North','East')]) {
      const groups = stack(quote + '\nPage 1 of 2', changed + '\nPage 2 of 2')
      expect(groups).toHaveLength(2)
      expect(suggestClient(groups[0],[north])).toBeNull()
    }
    expect(stack(quote+'\nDATE 2026-01-01', quote+'\nDATE 2026-01-03')).toHaveLength(2)
    expect(stack(quote, quote, receipt, quote)).toHaveLength(3)
    expect(stack(quote, 'Page 2 of 3', '', bill)).toHaveLength(4)
    expect(stack(quote+'\nPage 1 of 1', quote+'\nPage 1 of 1')).toHaveLength(2)
  })

  it('requires explicit review of conflicting, incomplete, archived, duplicate, partial and ambiguous matches', () => {
    const [item] = stack(quote)
    for (const candidates of [
      [], [{...north, idMatch:false}], [{...north, nameMatch:false}], [{...north, duplicate:{}}],
      [{...north, tracked:{archived:true}}], [north, west],
      [north, {id:'other', tracked:{archived:false}}], [north, {id:'other',idMatch:true}],
    ]) expect(suggestClient(item, candidates)).toBeNull()
    expect(suggestClient(stack('DR # 22')[0], [north])).toBeNull()
    expect(suggestClient(stack('DR # 22\nCLIENT: North School')[0], [north])).toBe(north)
    expect(suggestClient(stack('DR # 22\nCUSTOMER ID 123')[0], [north])).toBe(north)
    expect(suggestClient(groupStack([{...read(quote),failed:true}])[0],[north])).toBeNull()
    expect(suggestClient(groupStack([{...read(quote),uncertain:true}])[0],[north])).toBeNull()
  })

  it('keeps a page in just one PDF after edits, clears stale choices and preserves confidentiality', () => {
    const readings = [quote, 'Second page', receipt].map(read)
    const groups = groupStack(readings)
    groups[0] = { ...groups[0], client:north, confidential:true, upload:{key:'stale'} }
    const merged = regroup(groups, readings, 1, true)
    expect(ranges(merged)).toEqual([[0,2],[2,3]])
    expect(merged[0]).toMatchObject({client:null, confidential:true})
    expect(merged[0].upload).toBeUndefined()
    const split = regroup(merged, readings, 0, false)
    expect(ranges(split)).toEqual(ranges(groups))
    expect(split[1].confidential).toBe(true)
    merged[0].filed = true
    expect(regroup(merged,readings,2,true)).toBe(merged)
    expect(regroup(merged,readings,0,false)).toBe(merged)
  })

  it('blocks the same client, category and normalized number in a batch or after a partial success', () => {
    const items = stack(quote, receipt, quote.replace('Q-101','Q101')).map(g=>({...g,client:north}))
    expect(scanStatus(items)).toEqual(['Repeated number','Ready','Repeated number'])
    items[0].excluded = true
    expect(scanStatus(items)).toEqual(['Set aside','Ready','Ready'])
    items[2].filed = true
    items[0].excluded = false
    expect(scanStatus(items)).toEqual(['Repeated number','Ready','Filed'])
    expect(scanStatus([{matches:{clients:[{...north,duplicate:{}}]}}])).toEqual(['Already filed'])
    expect(scanStatus([{matches:{clients:[{id:'other',duplicate:{}}]}}])).toEqual(['Needs review'])
  })

  it('only submits extracted matching fields for review and reuses the chosen upload key and categories', async () => {
    const signal = new AbortController().signal
    trackingRequest.mockResolvedValue({data:[north,west],policy:{extensions:['pdf'],maxBytes:1024}})
    expect(await findScanClients({...read(quote).fields, rawText:'private'},'n',signal)).toEqual({clients:[north],limit:1024})
    expect(trackingRequest).toHaveBeenCalledWith('/scans/review',{method:'POST',signal,body:{
      type:'SALES_QUOTE',reference:'Q-101',clientName:'North School',customerId:'123',clientId:'n',
    }})
    expect(uploadAttachment).not.toHaveBeenCalled()
    const upload = {pdf:new Blob(['test']),key:'stable'}
    for(const item of [quote,receipt,bill]) await fileAttachment(upload,read(item).fields,north,true)
    expect(uploadAttachment.mock.calls.map(([target,id,file,key,metadata])=>[target,id,key,metadata.category,metadata.confidential]))
      .toEqual(['CUSTOMER_QUOTATION','DELIVERY_RECEIPT','BILLING_STATEMENT'].map(category=>['ProjectClient','n','stable',category,true]))
  })
})
