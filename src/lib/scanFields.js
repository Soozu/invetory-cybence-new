const quote = 'SALES_QUOTE'
const delivery = 'DELIVERY_RECEIPT'
const billing = 'BILLING_STATEMENT'
const numberLabel = /\s*(?:number\b|no\b\.?|#|:)/.source
const formats = [
  [delivery, /\bdelivery\s+receipt\b/i, /(?:delivery\s+receipt|d\.?\s*r\.?)/.source],
  [billing, /\b(?:billing\s+statement|statement\s+of\s+account)\b/i, /(?:(?:billing\s+)?statement|billing|soa)/.source],
  [quote, /\b(?:quote|quotation)\b/i, /(?:quotation|quote)/.source],
]

function afterLabel(lines, label, value) {
  for (let i = 0; i < lines.length; i++) {
    const hit = lines[i].match(label)
    if (!hit) continue
    const rest = lines[i].slice(hit.index + hit[0].length).trim()
    const match = (rest || lines[i + 1] || '').match(value)
    if (match) return match[1].trim()
  }
  return ''
}

function printedDate(text) {
  const parts = text.replace(/\b(?:due|expiry|delivery) date\b/gi, '')
    .match(/\bdate\s*:?\s*(\d{1,4})[./-](\d{1,2})[./-](\d{1,4})\b/i)
  if (!parts) return ''
  const [, first, middle, last] = parts
  // Ambiguous day/month order must be checked on the original.
  if (first.length !== 4 && (last.length !== 4 || (+first <= 12 && +middle <= 12 && first !== middle))) return ''
  const [year, month, day] = first.length === 4 ? [first, middle, last]
    : +first > 12 ? [last, middle, first] : [last, first, middle]
  const date = [year, month.padStart(2, '0'), day.padStart(2, '0')].join('-')
  return new Date(date + 'T00:00:00Z').toJSON()?.slice(0,10) === date ? date : ''
}

const code = /^((?=[^\s]*\d)[\p{L}\p{N}][\p{L}\p{N}_./-]{0,63})/u
const otherField = /\s+(?:(?:customer\s*id|client\s+po|address|date|rfq|tel|attention|attn|statement\s+no)\b|(?:quote|dr)\s*#).*$/i
const excluded = /^(?:customer\s*id|client\s+po|address|date|delivered|received|ship\s*to|prepared|issued|authorized|signature|attention|attn|signed|unit|description|terms|rfq|no\.?\s|item|qty|salesperson|amount|page\s+\d)\b/i

export function readFields(text) {
  const lines = text.split(/\r?\n/).map(line => line.replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 38)
  const header = lines.join('\n')
  const identifiers = formats.map(([type, title, base]) => {
    if (type === quote && /\brequest\s+for\s+quotation\b/i.test(header)) return { type, titled:false, reference:'' }
    const label = new RegExp(String.raw`\b${base}${numberLabel}\s*[:#-]?\s*`, 'i')
    return { type, titled:title.test(header), reference:afterLabel(lines, label, code) }
  })
  const selected = identifiers.find(f => f.titled && f.reference) || identifiers.find(f => f.titled) || identifiers.find(f => f.reference)
  const customerId = afterLabel(lines, /\bcustomer\s*(?:id\b|code\b|#)\s*[:#-]?\s*/i, code)
  const billTo = /^bill(?:ed)?\s*to\b\s*[:.-]?\s*/i
  const client = /^client\b(?!\s*(?:id|po|code|address)\b)(?:\s+name)?\s*[:.-]?\s*/i
  const alternate = /^(?:sold\s+to|quoted?\s+to|quotation\s+to|customer\s+name|customer\s*:|prepared\s+for)\s*[:.-]?\s*/i
  const labels = selected?.type === billing ? [billTo, client, alternate] : [client, alternate, billTo]
  let clientName = ''
  for (const label of labels) {
    const value = afterLabel(lines, label, /^(.+)$/).replace(otherField, '').trim()
    if (value && /\p{L}/u.test(value) && !excluded.test(value) && value.length <= 240) { clientName = value; break }
  }
  return { type:selected?.type || '', reference:selected?.reference || '', clientName, customerId, date:printedDate(header) }
}

export function pageSequence(text) {
  const match = text.match(/\bpage\s*(\d{1,3})\s*(?:of|\/)\s*(\d{1,3})\b/i)
  if (!match || +match[1] < 1 || +match[1] > +match[2]) return null
  return { number: Number(match[1]), total: Number(match[2]) }
}

export function combineFields(pages) {
  const fields = {}
  const conflicts = []
  for (const key of ['type', 'clientName', 'customerId', 'reference', 'date']) {
    const values = pages.map(page => page[key]).filter(Boolean)
    const unique = new Set(values.map(value => value.toUpperCase().replace(/\s+/g, ' ')))
    if (unique.size > 1 && key !== 'date') conflicts.push(key)
    fields[key] = unique.size === 1 ? values[0] : ''
  }
  return { fields, conflicts }
}

// Group positioned PDF runs by baseline. Excel exports often emit text by
// column, so concatenating the raw stream can put a seller beside CLIENT.
export function pdfLines(items, viewport) {
  const lines = []
  const runs = items.filter(item => item.str?.trim()).map(item => {
    const [x, y] = viewport.convertToViewportPoint(item.transform[4], item.transform[5])
    return { x, y, text:item.str.trim() }
  }).filter(item => item.y >= 0 && item.y < viewport.height && item.x >= 0 && item.x < viewport.width)
    .sort((a,b) => a.y - b.y)
  for (const run of runs) {
    const last = lines.at(-1)
    if (last && Math.abs(run.y - last[0].y) <= 3 * viewport.scale) last.push(run)
    else lines.push([run])
  }
  return lines.map(line => line.sort((a,b) => a.x - b.x).map(run => run.text).join(' ')).join('\n')
}
