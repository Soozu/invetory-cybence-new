import { uploadAttachment } from '../services/attachmentService.js'
import { BILLING, DELIVERY, QUOTE, labels, trackingRequest } from '../pages/documents/documentTracking.js'
import { createScanPdf, originalPdf, pdfName } from './documentScan.js'

export const category = { [QUOTE]:'CUSTOMER_QUOTATION', [DELIVERY]:DELIVERY, [BILLING]:BILLING }

export async function findScanClients({ type, reference, clientName, customerId }, clientId, signal) {
  const result = await trackingRequest('/scans/review', {
    method:'POST', body:{ type, reference, clientName, customerId, clientId }, signal,
  })
  if (!result.policy.extensions.includes('pdf')) throw Error('The current attachment policy does not allow PDFs.')
  return { clients:result.data.filter(client => !clientId || client.id === clientId), limit:result.policy.maxBytes }
}

export async function prepareUpload(pages, fields, client, limit) {
  const name = pdfName([fields.date, labels[fields.type], fields.reference.trim(), client.name].filter(Boolean).join('_'))
  const original = originalPdf(pages)
  if (original?.size > limit) throw Error('The original PDF exceeds the attachment limit. Choose a smaller copy.')
  const pdf = original ? new File([original], name, { type:'application/pdf' })
    : await createScanPdf(pages, name, limit, new AbortController().signal)
  return { pdf, key:crypto.randomUUID() }
}

export function fileAttachment({ pdf, key }, fields, client, confidential) {
  return uploadAttachment('ProjectClient', client.id, pdf, key, {
    category:category[fields.type], scanReference:fields.reference.trim(), scanDate:fields.date, confidential,
  })
}
