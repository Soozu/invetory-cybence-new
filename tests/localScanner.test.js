import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { apiRequest } from '../src/lib/api.js'
import { scannerDrivers, scannerOptions, scanLimit, scanFromPrinter } from '../src/lib/localScanner.js'

vi.mock('../src/lib/api.js', () => ({ apiOrigin: 'http://localhost:5000', apiRequest: vi.fn() }))

describe('Printer scans', () => {
  const device = { driver: 'wia', id: 'a'.repeat(64), source: 'flatbed', dpi: 300 }
  const signal = new AbortController().signal
  beforeEach(() => {
    apiRequest.mockReset()
    vi.stubGlobal('window', { location: new URL('http://localhost:5173/documents') })
  })
  afterEach(() => vi.unstubAllGlobals())

  it('keeps remote browsers away from the scanner workstation', async () => {
    window.location = new URL('https://example.org')
    expect(await scannerDrivers(signal)).toEqual([])
    expect(apiRequest).not.toHaveBeenCalled()
  })

  it('offers supported connections and queries devices and settings without capturing', async () => {
    apiRequest.mockResolvedValueOnce({ data: ['wia', 'escl', 'unknown'] })
      .mockResolvedValueOnce({ data: [{ id: device.id, name: 'HP' }] })
      .mockResolvedValueOnce({ data: [{ source: 'flatbed', dpi: [100, 300] }] })
    expect(await scannerDrivers(signal)).toEqual(['wia', 'escl'])
    expect(await scannerOptions('wia', '', signal)).toEqual([{ id: device.id, name: 'HP' }])
    expect(await scannerOptions('wia', device.id, signal)).toEqual([{ source: 'flatbed', dpi: [100, 300] }])
    expect(apiRequest.mock.calls.every(([, options]) => !options.method && options.signal === signal)).toBe(true)
  })

  it('captures one page on the glass and returns a file for the existing PDF editor', async () => {
    apiRequest.mockResolvedValueOnce(new Blob(['%PDF-fixture'], { type: 'application/pdf' }))
    const file = await scanFromPrinter(device, 12, signal)
    expect(file.type).toBe('application/pdf')
    expect(file.name).toMatch(/\.pdf$/)
    expect(apiRequest).toHaveBeenCalledWith('/document-tracking/scanners/wia/' + device.id + '/scan',
      expect.objectContaining({ method: 'POST', body: { source: 'flatbed', dpi: 300, limit: 1 }, responseType: 'blob', signal }))
  })

  it('only requests complete sheets that fit into the remaining pages', async () => {
    expect(scanLimit('feeder', 9)).toBe(9)
    expect(scanLimit('duplex', 9)).toBe(8)
    expect(scanLimit('flatbed', 0)).toBe(0)
    await expect(scanFromPrinter({ ...device, source: 'duplex' }, 1, signal)).rejects.toThrow()
    expect(apiRequest).not.toHaveBeenCalled()
  })

  it('keeps an error page out of the editor', async () => {
    apiRequest.mockResolvedValueOnce(new Blob(['wrong'], { type: 'text/html' }))
    await expect(scanFromPrinter(device, 2, signal)).rejects.toThrow('usable PDF')
  })
})
