import { lazy, Suspense } from 'react'
import { useLocation } from 'react-router-dom'
import { LoadingSkeleton } from './ui.jsx'

const AttachmentPanel = lazy(() => import('./AttachmentPanel.jsx'))
const excludedIds = new Set(['new', 'assigned', 'maintenance', 'preventive-maintenance', 'warranties', 'warranty-claims'])
const detailTargets = [
  [/^\/procurement\/purchase-requests\/([^/]+)$/, 'PurchaseRequest'], [/^\/procurement\/rfqs\/([^/]+)\/quotations\/([^/]+)$/, 'SupplierQuotation', 2],
  [/^\/procurement\/rfqs\/([^/]+)$/, 'RFQ'], [/^\/procurement\/purchase-orders\/([^/]+)$/, 'PurchaseOrder'],
  [/^\/procurement\/supplier-returns\/([^/]+)$/, 'SupplierReturn'], [/^\/inventory\/transfers\/([^/]+)$/, 'StockTransfer'],
  [/^\/assets\/warranty-claims\/([^/]+)$/, 'WarrantyClaim'], [/^\/assets\/([^/]+)$/, 'Asset']
]

export function RecordAttachments() {
  const { pathname } = useLocation()
  for (const [pattern, type, group = 1] of detailTargets) {
    const id = pattern.exec(pathname)?.[group]
    if (!id || excludedIds.has(id)) continue
    return <Suspense fallback={<LoadingSkeleton rows={2}/>}>
      <AttachmentPanel key={`${type}-${id}`} entityType={type} entityId={id}/>
    </Suspense>
  }
  return null
}
