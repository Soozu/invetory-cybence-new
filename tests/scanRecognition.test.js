import { afterEach, describe, expect, it, vi } from 'vitest'
import { createWorker } from 'tesseract.js'
import { fullPage } from '../src/lib/documentScan.js'
import { recognizePages, recognizeScan } from '../src/lib/scanRecognition.js'
import { groupStack } from '../src/lib/scanBatch.js'

vi.mock('tesseract.js', () => ({ createWorker:vi.fn() }))

const quote = 'QUOTE # 3301\nCLIENT: New School\nCUSTOMER ID 123'
const image = { crop:fullPage, rotation:0, source:new Blob(['test']) }
const page = text => ({ ...image, text })
const controller = () => new AbortController()
afterEach(() => { vi.unstubAllGlobals(); vi.resetAllMocks() })

describe('Batch recognition', () => {
  it('uses text layers without OCR and retains the original one-document conflict check', async () => {
    const result = await recognizeScan([page(quote),page(quote.replace('3301','3302'))],controller().signal,vi.fn())
    expect(result.conflicts).toEqual(['reference'])
    expect(createWorker).not.toHaveBeenCalled()
  })

  it('reads the stack once and keeps successful results around an unreadable page', async () => {
    vi.stubGlobal('window',{location:{origin:'http://localhost'}})
    const first = {
      recognize:vi.fn().mockResolvedValueOnce({data:{text:quote + '\nPage 1 of 2'}})
        .mockResolvedValueOnce({data:{text:'Page 2 of 2'}}).mockRejectedValueOnce(new Error('bad image')),
      terminate:vi.fn(),
    }
    const second = {recognize:vi.fn().mockResolvedValue({data:{text:'DR # 3211\nCLIENT: East School'}}),terminate:vi.fn()}
    createWorker.mockResolvedValueOnce(first).mockResolvedValueOnce(second)
    const progress = vi.fn()
    const readings = await recognizePages([image,image,image,image],controller().signal,progress)
    const groups = groupStack(readings)
    expect(progress.mock.calls.flat()).toEqual([1,2,3,4])
    expect(groups.map(group => group.fields.reference)).toEqual(['3301','','3211'])
    expect(groups[1].warning).toContain('inconclusive')
    expect(first.terminate).toHaveBeenCalledTimes(1)
    expect(second.terminate).toHaveBeenCalledTimes(1)
  })

  it('stops OCR on cancel before submitting another page', async () => {
    vi.stubGlobal('window',{location:{origin:'http://localhost'}})
    const abort = controller()
    const worker = {recognize:vi.fn(), terminate:vi.fn()}
    createWorker.mockResolvedValueOnce(worker)
    worker.recognize.mockImplementation(() => {
      queueMicrotask(() => abort.abort())
      return new Promise(() => {})
    })
    await expect(recognizePages([image,image],abort.signal,vi.fn())).rejects.toMatchObject({name:'AbortError'})
    expect(worker.recognize).toHaveBeenCalledTimes(1)
    expect(worker.terminate).toHaveBeenCalledTimes(1)
  })
})
