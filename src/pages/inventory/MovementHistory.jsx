import { useEffect, useState } from 'react'
import { Download } from 'lucide-react'
import { Badge, Button, FilterBar, PageHeader, SearchInput, Select } from '../../components/ui.jsx'
import ServerTable from '../../components/ServerTable.jsx'
import { apiRequest } from '../../lib/api.js'
import { saveBlob } from '../../lib/export.js'

const movementTypes = ['STOCK_IN', 'STOCK_OUT', 'ADJUSTMENT', 'TRANSFER_OUT', 'TRANSFER_IN',
  'PURCHASE_RECEIVING', 'RETURN', 'DAMAGE', 'CORRECTION', 'OPENING_STOCK', 'ASSET_ASSIGNMENT',
  'ASSET_RETURN', 'RESERVATION_CREATED', 'RESERVATION_RELEASED', 'RESERVATION_EXPIRED',
  'SUPPLIER_RETURN', 'RETURN_HOLD', 'RETURN_RELEASE', 'CONDITION_CHANGED']
const label = value => value.toLowerCase().replaceAll('_', ' ').replace(/\b\w/g, character => character.toUpperCase())
const typeOptions = movementTypes.map(value => ({ value, label: label(value) }))
const columns = [
  { key: 'createdAt', label: 'Date (local)', render: row => new Date(row.createdAt).toLocaleString() },
  { key: 'referenceNumber', label: 'Reference' },
  { key: 'product', label: 'Product', render: row => row.product.name },
  { key: 'sku', label: 'SKU', render: row => row.product.sku },
  { key: 'type', label: 'Movement', render: row => <Badge>{label(row.type)}</Badge> },
  { key: 'quantity', label: 'Quantity' },
  { key: 'from', label: 'From', render: row => row.sourceWarehouse?.name ?? (row.quantity < 0 ? row.warehouse.name : '—') },
  { key: 'to', label: 'To', render: row => row.destinationWarehouse?.name ?? (row.quantity > 0 ? row.warehouse.name : '—') },
  { key: 'user', label: 'Processed by', render: row => row.user ? row.user.firstName + ' ' + row.user.lastName : 'System' },
  { key: 'notes', label: 'Notes' },
]
const productColumns = columns.filter(column => !['product', 'sku'].includes(column.key))
const initialQuery = { search: '', movementType: '', page: 1, sortBy: 'createdAt', sortOrder: 'desc' }
const sortOptions = columns.filter(column => !['from', 'to'].includes(column.key)).map(column => ({
  value: column.key, label: column.label,
}))

export default function MovementHistory({ productId }) {
  const [query, setQuery] = useState(initialQuery)
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [exportError, setExportError] = useState('')
  const [exporting, setExporting] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let active = true
    setResult(null)
    setError('')
    const path = productId ? '/products/' + productId + '/history' : '/inventory/movements'
    apiRequest(path, { params: query }).then(response => {
      if (active) setResult(response)
    }).catch(cause => { if (active) setError(cause.message) })
    return () => { active = false }
  }, [query, productId, attempt])
  const filter = (key, value) => setQuery(previous => ({ ...previous, [key]: value, page: 1 }))
  async function exportRows() {
    setExporting(true)
    setExportError('')
    try {
      const blob = await apiRequest('/inventory/movements/export', { params: query, responseType: 'blob', timeoutMs: 300000 })
      saveBlob(blob, 'techstock-stock-movement.csv')
    } catch (cause) { setExportError(cause.message) }
    finally { setExporting(false) }
  }
  return <>
    {!productId && <PageHeader eyebrow="Monitoring" title="Stock Movement" actions={
      <Button icon={Download} loading={exporting} disabled={exporting} onClick={exportRows}>Export CSV</Button>
    }/>}
    <FilterBar onReset={() => setQuery(initialQuery)}>
      <SearchInput value={query.search} onChange={value => filter('search', value)} placeholder="Search reference, product or SKU" className="w-full sm:w-[300px]"/>
      <Select aria-label="Movement type" value={query.movementType} onChange={value => filter('movementType', value)} options={typeOptions} placeholder="All movements" className="w-full sm:w-[200px]"/>
      <label className="flex items-center gap-2 text-xs subtle">Sort
        <select aria-label="Sort movements by" className="field" value={query.sortBy} onChange={event => filter('sortBy', event.target.value)}>
          {sortOptions.filter(option => !productId || !['sku','product'].includes(option.value)).map(option =>
            <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
      </label>
      <Button size="sm" variant="secondary" onClick={() => filter('sortOrder', query.sortOrder === 'desc' ? 'asc' : 'desc')}>
        {query.sortOrder === 'desc' ? 'Descending' : 'Ascending'}
      </Button>
    </FilterBar>
    {exportError && <p role="alert">{exportError}</p>}
    {error ? <div role="alert">{error} <Button size="sm" variant="secondary" onClick={() => setAttempt(value => value + 1)}>Retry</Button></div>
      : result ? <ServerTable rows={result.data} columns={productId ? productColumns : columns} pagination={result.pagination}
        onPage={page => setQuery(previous => ({ ...previous, page }))} emptyTitle="No matching stock movements"/>
        : <p role="status" className="p-4 text-sm subtle">Loading movements…</p>}
  </>
}
