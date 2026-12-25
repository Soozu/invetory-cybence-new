import { combineFields } from './scanFields.js'

const canonical = value => value.trim().normalize('NFKC').toUpperCase().replace(/\s+/g, ' ')
const same = (a, b) => Boolean(a && b && canonical(a) === canonical(b))

// start is inclusive and end is exclusive, in the original feeder order.
// A missing header alone is never evidence that a page belongs to a client.
export function scanGroup(readings, start, end) {
  const parts = readings.slice(start, end)
  const { fields, conflicts } = combineFields(parts.map(part => part.fields))
  const incomplete = parts.some(({ sequence }, i) => sequence &&
    (sequence.number !== i + 1 || sequence.total !== parts.length))
  const dates = new Set(parts.map(part => part.fields.date).filter(Boolean))
  let warning = ''
  if (conflicts.length || dates.size > 1) warning = 'Printed details disagree. Separate the pages or check the details before choosing a client.'
  else if (incomplete) warning = 'The printed page numbers suggest a missing or misplaced page.'
  else if (parts.some(item => item.failed || item.uncertain)) warning = 'Text recognition was inconclusive. Check the original before choosing a client.'
  return { start, end, fields, warning, matches: null, client: null }
}

function continues(group, previous, next) {
  const a = group.fields, b = next.fields
  if (previous.failed || previous.uncertain || next.failed || next.uncertain) return false
  if (Object.keys(a).some(key => a[key] && b[key] && !same(a[key], b[key]))) return false
  if (previous.sequence || next.sequence) {
    return previous.sequence?.total === next.sequence?.total &&
      next.sequence.number === previous.sequence.number + 1
  }
  return same(a.type, b.type) && same(a.reference, b.reference) &&
    (same(a.clientName, b.clientName) || same(a.customerId, b.customerId))
}

export function groupStack(readings) {
  const groups = []
  for (const [index, next] of readings.entries()) {
    const last = groups.at(-1)
    if (last && continues(last, readings[index - 1], next)) {
      groups[groups.length - 1] = scanGroup(readings, last.start, index + 1)
    } else groups.push(scanGroup(readings, index, index + 1))
  }
  return groups
}

// Re-splitting or joining invalidates both the previous client and any prepared upload.
export function regroup(groups, readings, start, join) {
  const index = groups.findIndex(item => item.start === start)
  const current = groups[index]
  if (!current || current.filed) return groups
  const result = groups.slice()
  if (join) {
    const prior = groups[index - 1]
    if (!prior || prior.filed) return groups
    const merged = scanGroup(readings, prior.start, current.end)
    merged.confidential = prior.confidential || current.confidential
    merged.excluded = prior.excluded || current.excluded
    if (prior.edited || current.edited) {
      const { fields, conflicts } = combineFields([prior.fields, current.fields])
      merged.fields = fields
      merged.edited = true
      if (conflicts.length) merged.warning = 'Check the conflicting details and choose a client for these pages.'
    }
    result.splice(index - 1, 2, merged)
  } else {
    result.splice(index, 1, ...readings.slice(start, current.end).map((_, i) => ({
      ...scanGroup(readings, start + i, start + i + 1), confidential:current.confidential, excluded:current.excluded,
    })))
  }
  return result
}

export function suggestClient({ fields, warning }, clients) {
  if (warning || !fields.type || !fields.reference.trim() ||
      !(fields.clientName.trim() || fields.customerId.trim())) return null
  const exact = clients.filter(client => (!fields.clientName.trim() || client.nameMatch) &&
    (!fields.customerId.trim() || client.idMatch))
  if (exact.length !== 1 || exact[0].duplicate || exact[0].tracked?.archived) return null
  if (clients.some(client => client.id !== exact[0].id &&
      (client.tracked || client.duplicate || client.idMatch || client.nameMatch))) return null
  return exact[0]
}

// Match the server's uniqueness rule, including references differing only by punctuation.
export function scanStatus(groups) {
  const key = group => !group.excluded && group.client && JSON.stringify([group.client.id, group.fields.type,
    canonical(group.fields.reference).replace(/[^\p{L}\p{N}]/gu, '')])
  const keys = groups.map(key)
  return groups.map((group, i) => {
    if (group.filed) return 'Filed'
    if (group.excluded) return 'Set aside'
    if (group.client && keys.indexOf(keys[i]) !== keys.lastIndexOf(keys[i])) return 'Repeated number'
    if (group.client && !group.client.duplicate) return 'Ready'
    if (group.matches?.clients.some(client => client.duplicate && (client.nameMatch || client.idMatch))) return 'Already filed'
    return 'Needs review'
  })
}

export function clientFolders(groups, statuses) {
  const folders = new Map()
  groups.forEach((group, index) => {
    const assigned = statuses[index] === 'Ready' || statuses[index] === 'Filed'
    const client = assigned ? group.client : null
    const key = client?.id || ''
    if (!folders.has(key)) folders.set(key, { key, name: client?.name || 'Needs review', items: [] })
    folders.get(key).items.push({ group, status: statuses[index] })
  })
  return [...folders.values()].sort((a, b) => !a.key ? -1 : !b.key ? 1 : a.name.localeCompare(b.name))
}
