const DAY_MS = 86_400_000
const utcDateFormat = new Intl.DateTimeFormat('en-PH', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })

function utcWarrantyDay(value) {
  return Date.parse((value?.slice(0, 10) || '') + 'T00:00:00.000Z')
}

export function formatWarrantyEnd(value) {
  const day = utcWarrantyDay(value)
  return Number.isFinite(day) ? utcDateFormat.format(day) : '—'
}

export function warrantyDates(coverageThrough, now = new Date()) {
  const end = utcWarrantyDay(coverageThrough)
  if (!Number.isFinite(end)) return { days: null, expired: false }
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  const days = (end - today) / DAY_MS
  return { days, expired: days < 0 }
}
