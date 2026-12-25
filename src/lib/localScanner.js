import { apiOrigin, apiRequest } from './api.js'
import { batchBytes, pageLimit } from './documentScan.js'

const endpoint = '/document-tracking/scanners'
const localHosts = new Set(['localhost', '127.0.0.1', '[::1]'])
export const connections = {
  wia: 'Windows scanners (WIA)',
  twain: 'Manufacturer driver (TWAIN)',
  escl: 'Wi-Fi or network (eSCL)',
  apple: 'macOS scanners',
  sane: 'Linux scanners (SANE)',
}

export async function scannerDrivers(signal) {
  const { hostname, origin } = window.location
  if (!localHosts.has(hostname) || !localHosts.has(new URL(apiOrigin || origin, origin).hostname)) return []
  const { data } = await apiRequest(endpoint + '/drivers', { signal })
  return data.filter(driver => Object.hasOwn(connections, driver))
}

export async function scannerOptions(driver, id, signal) {
  const path = endpoint + '/' + driver + (id ? '/' + encodeURIComponent(id) : '')
  const { data } = await apiRequest(path, { timeoutMs: 30_000, signal })
  return data
}

export function scanLimit(source, remaining) {
  if (!Number.isInteger(remaining) || remaining < 1 || remaining > pageLimit) return 0
  if (source === 'flatbed') return 1
  if (source === 'duplex') return remaining - remaining % 2
  return source === 'feeder' ? remaining : 0
}

export async function scanFromPrinter({ driver, id, source, dpi }, remaining, signal) {
  const limit = scanLimit(source, remaining)
  if (!limit) throw new Error('Save the current pages before starting another scan.')
  const blob = await apiRequest(endpoint + '/' + driver + '/' + encodeURIComponent(id) + '/scan', {
    method: 'POST', body: { source, dpi, limit }, responseType: 'blob', timeoutMs: 170_000, signal,
  })
  if (blob.type !== 'application/pdf' || !blob.size || blob.size > batchBytes) {
    throw new Error('The scanner did not return a usable PDF. Try again with a lower resolution.')
  }
  return new File([blob], 'Printer scan.pdf', { type: blob.type })
}
