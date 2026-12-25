import { createScanPdf, originalPdf, pdfName } from './documentScan.js'

function receiptDate(text) {
  const months = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec']
  const numeric = text.match(/\b(\d{4}|\d{1,2})[.\/-](\d{1,2})[.\/-](\d{4}|\d{1,2})\b/)
  let year, month, day
  if (numeric) {
    const [, first, middle, last] = numeric
    if (first.length === 4) [year, month, day] = [first, middle, last]
    else if (last.length === 4 && (+middle > 12 || +first > 12 || +first === +middle)) {
      [year, month, day] = +first > 12 ? [last, middle, first] : [last, first, middle]
    }
  } else {
    const named = text.match(/\b(?:(\d{1,2})[ -])?(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember|t)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?[ -](?:(\d{1,2}),?[ -])?(\d{4})\b/i)
    if (!named || Boolean(named[1]) === Boolean(named[3])) return ''
    year = named[4]
    month = months.indexOf(named[2].slice(0,3).toLowerCase()) + 1
    day = named[1] || named[3]
  }
  if (!year || +year < 1900 || !month || !day) return ''
  const iso = [year, String(month).padStart(2,'0'), String(day).padStart(2,'0')].join('-')
  return new Date(iso+'T00:00:00Z').toJSON()?.slice(0,10) === iso ? iso : ''
}

// Suggestions only. A buyer, tax ID, cash tendered or change is not the seller or total.
export function receiptFields(text) {
  const lines = text.split(/\r?\n/).map(line => line.trim().replace(/\s+/g,' ')).filter(Boolean)
  const header = lines.slice(0,32).filter(line => !/\b(?:expiry|due date|valid until|permit date|date issued to printer)\b/i.test(line))
  const labeled = header.filter(line => /\bdate\b/i.test(line))
  const dateLines = labeled.length ? labeled : header.filter(line => !/\b(?:tin|tax id|permit|tel|phone|vat reg)\b/i.test(line))
  const dates = new Set(dateLines.map(receiptDate).filter(Boolean))
  const candidates = header.filter(line => !/^(?:sold to|bill to|buyer|customer|client)\b/i.test(line))
  const seller = candidates.map(line => line.match(/^(?:supplier|merchant|seller|vendor|store)(?: name)?\s*[:#-]\s*(.+)$/i)?.[1]).find(Boolean)
    || candidates.slice(0,4).find(line => /\b(?:inc|company|corp|corporation|trading|enterprises|store|supplies|supermarket|hardware|pharmacy|services)\b/i.test(line)
       && !/(?:invoice|tin\b|receipt|address|cybence|:\s*)/i.test(line))
  const reference = header.join('\n').match(/\b(?:receipt|invoice|o\.?r\.?|s\.?i\.?|transaction)\s*(?:no\.?|number|#|:)\s*[:#-]?\s*([A-Z0-9][A-Z0-9_.\/-]{0,99})/i)?.[1]
  const totals = lines.map(line => line.match(/^(grand total|total amount(?: due)?|amount due|net total|total due|total|total sales)\s*[:=-]?\s*(?:php|₱|p)?\s*((?:\d{1,3}(?:,\d{3})+|\d{1,12})(?:\.\d{1,2})?)$/i)).filter(Boolean)
  const primary = totals.filter(item => !/^total sales$/i.test(item[1]))
  const amounts = new Set((primary.length ? primary : totals).map(item => Number(item[2].replaceAll(',','')).toFixed(2)))
  return {
    supplier:seller?.slice(0,191) || '',
    receiptNumber:reference && /\d/.test(reference) ? reference : '',
    date:dates.size === 1 ? [...dates][0] : '',
    amount:amounts.size === 1 && !amounts.has('0.00') ? [...amounts][0] : '',
  }
}

export function receiptFilename(fields) {
  return pdfName([fields.date, fields.supplier, fields.receiptNumber || 'Receipt'].join(' - '))
}

export async function receiptFile(pages, fields, limit, imagesOnly = false) {
  const name = receiptFilename(fields)
  const original = originalPdf(pages)
  if (!imagesOnly && original && original.size <= limit) return new File([original], name, {type:'application/pdf'})
  const sheets = imagesOnly ? pages.map(page => ({ ...page, printerFile:null })) : pages
  return createScanPdf(sheets, name, limit, new AbortController().signal)
}

export async function verifyReceiptDownload(blob) {
  if (blob.type.split(';')[0] !== 'application/pdf' || await blob.slice(0,5).text() !== '%PDF-') {
    throw new Error('The server did not return a receipt PDF. Sign in again and retry.')
  }
}
