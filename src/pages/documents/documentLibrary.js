import { ACKNOWLEDGEMENT, BILLING, DELIVERY, QUOTE, documentDate } from './documentTracking.js'

export const pluralLabels = {
  [QUOTE]: 'Quotes', [DELIVERY]: 'Delivery receipts', [BILLING]: 'Billing statements',
  [ACKNOWLEDGEMENT]: 'Acknowledgement receipts',
}

export function libraryView(query) {
  const layout = query.get('layout')
  if (layout === 'scans' || layout === 'list') return layout
  if (query.get('folder') || layout === 'clients') return 'clients'
  // Preserve older links to a directory search as well as direct links to a file search.
  if (['q', 'type', 'view', 'page'].some(key => query.has(key))) return 'list'
  return ['clientQ', 'clientPage', 'clientSort'].some(key => query.has(key)) ? 'clients' : 'list'
}

export function selectedType(query) {
  const type = query.get('type')
  if (type === ACKNOWLEDGEMENT && libraryView(query) === 'scans') return ''
  return Object.hasOwn(pluralLabels, type) ? type : ''
}

export function viewFilters(query, nextView) {
  if (nextView === 'clients' || libraryView(query) === 'clients') return {}
  const type = selectedType(query)
  return {
    q: query.get('q'),
    type: nextView === 'scans' && type === ACKNOWLEDGEMENT ? '' : type,
    view: query.get('view'),
  }
}

// Retain the current client and text search when changing categories, but start at page one.
export function updateFilters(next, changes, defaultView) {
  if (!Object.hasOwn(changes, 'page')) next.delete('page')
  for (const [key, value] of Object.entries(changes)) {
    if (!value || (key === 'view' && value === defaultView) || (key === 'page' && Number(value) === 1)) next.delete(key)
    else next.set(key, value)
  }
  return next
}

export function documentsByDate(rows) {
  const groups = []
  for (const record of rows) {
    const label = record.date ? documentDate(record) : 'Undated'
    if (groups.at(-1)?.label !== label) groups.push({ label, date: record.date, rows: [] })
    groups.at(-1).rows.push(record)
  }
  return groups
}
