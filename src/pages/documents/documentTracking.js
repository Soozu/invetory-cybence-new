import { useEffect, useState } from 'react'
import { apiRequest } from '../../lib/api.js'
import { pesoAmount } from '../../lib/format.js'

export const DELIVERY = 'DELIVERY_RECEIPT'
export const ACKNOWLEDGEMENT = 'ACKNOWLEDGEMENT_RECEIPT'
export const BILLING = 'BILLING_STATEMENT'
export const QUOTE = 'SALES_QUOTE'
export const labels = {
  [DELIVERY]: 'Delivery receipt', [ACKNOWLEDGEMENT]: 'Acknowledgement receipt', [BILLING]: 'Billing statement', [QUOTE]: 'Quote',
}
const prefixes = { [DELIVERY]: 'DR', [ACKNOWLEDGEMENT]: 'AR', [BILLING]: 'BL', [QUOTE]: 'QUOTE' }
export const documentList = type => trackingPath('/documents', { type: type === QUOTE ? QUOTE : '' })
export const maxItems = 100
export function amount(cents, currency = 'PHP') {
  if (cents == null) return '—'
  const units = Number(cents) / 100
  return currency === 'PHP' ? pesoAmount(units) : new Intl.NumberFormat('en-PH', {
    style: 'currency', currency, currencyDisplay: 'code', minimumFractionDigits: 2, maximumFractionDigits: 2,
  }).format(units)
}

function minorUnits(value, fractionDigits, pattern) {
  if (!value || !pattern.test(value)) return null
  const [whole, fraction = ''] = value.split('.')
  return BigInt((whole || '0') + fraction.padEnd(fractionDigits, '0'))
}

export function itemTotal(item) {
  const quantity = minorUnits(item.quantity, 3, /^\d{0,4}(?:\.\d{1,3})?$/)
  const price = minorUnits(item.unitPrice, 2, /^\d{0,7}(?:\.\d{1,2})?$/)
  return quantity === null || price === null ? null : (quantity * price + 500n) / 1000n
}

export function documentDate(record) {
  return record.date ? new Date(`${record.date}T00:00:00`).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' }) : record.dateLabel || '—'
}

export function trackingRequest(path, options) {
  return apiRequest(`/document-tracking${path}`, options)
}

export function trackingPath(path, params) {
  const query = new URLSearchParams(Object.entries(params).filter(([, value]) => Boolean(value)))
  return query.size ? `${path}?${query}` : path
}

export function useTrackingResource(path, refreshMs = 0) {
  const [result, setResult] = useState({ path: null, data: null, error: '' })
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!path) return
    let cancelled = false
    let requesting = false
    setResult({ path: null, data: null, error: '' })

    async function load(background = false) {
      if (requesting || (background && document.hidden)) return
      requesting = true
      try {
        const data = await trackingRequest(path)
        if (!cancelled) setResult({ path, data, error: '' })
      } catch (error) {
        if (!cancelled && !background) setResult({ path, data: null, error: error.message })
      } finally {
        requesting = false
      }
    }

    load()
    const refresh = () => load(true)
    const timer = refreshMs > 0 ? window.setInterval(refresh, refreshMs) : null
    if (timer !== null) window.addEventListener('focus', refresh)
    return () => {
      cancelled = true
      if (timer !== null) {
        window.clearInterval(timer)
        window.removeEventListener('focus', refresh)
      }
    }
  }, [path, attempt, refreshMs])
  const loading = Boolean(path) && result.path !== path
  return { data: loading ? null : result.data, error: loading ? '' : result.error, loading, reload: () => setAttempt(value => value + 1) }
}

export async function getExport(record, format) {
  const path = `/documents/${record.id}/${format}`
  if (format === 'pdf') {
    const blob = await trackingRequest(path, { responseType: 'blob', timeoutMs: 125_000 })
    const reference = [record.number, record.sourceSheet].filter(Boolean).join('-') || 'document'
    const prefix = prefixes[record.type]
    const name = reference.startsWith(`${prefix}-`) ? reference : `${prefix}-${reference}`
    return { blob, filename: `${name.replace(/[^A-Za-z0-9._-]+/g, '-')}.pdf` }
  }
  const { data } = await trackingRequest(path, { timeoutMs: 125_000 })
  const workbook = Uint8Array.from(atob(data.workbook), character => character.charCodeAt(0))
  return {
    filename: data.filename,
    html: data.html,
    blob: new Blob([workbook], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
  }
}

export function downloadExport({ blob, filename }) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000)
}
