import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Download, Eye, HardDrive } from 'lucide-react'
import ServerTable from '../../components/ServerTable.jsx'
import { ActionMenu, Badge, Button, FilterBar, LoadingSkeleton, PageHeader, ProductCell, SearchInput, Select } from '../../components/ui.jsx'
import { useInventory } from '../../context/InventoryContext.jsx'
import { errorText } from '../../lib/errors.js'
import { downloadCsv, shortDate } from '../../lib/format.js'
import { can } from '../../lib/permissions.js'
import { formatWarrantyEnd } from '../../lib/warranty.js'
import { getSerialNumbers, serialExportPages } from '../../services/inventoryService.js'

const statuses = {
  AVAILABLE: 'Available', ASSIGNED: 'Assigned', RESERVED: 'Reserved', QUARANTINE: 'Quarantine', DEFECTIVE: 'Defective',
  FOR_REPAIR: 'For Repair', RETURN_PENDING: 'Return Pending', RETURNED: 'Returned', DISPOSED: 'Disposed', MISSING: 'Missing', ISSUED: 'Issued'
}
const statusFilters = Object.entries(statuses).map(([value, label]) => ({ value, label }))
const availableChanges = ['AVAILABLE', 'RESERVED', 'DEFECTIVE', 'FOR_REPAIR', 'RETURNED']
const managedStatuses = ['ASSIGNED', 'DISPOSED', 'MISSING', 'ISSUED', 'RETURN_PENDING']
const sorts = [
  { value: 'serial-asc', label: 'Serial number (A–Z)', sortBy: 'serialNumber', sortOrder: 'asc' },
  { value: 'serial-desc', label: 'Serial number (Z–A)', sortBy: 'serialNumber', sortOrder: 'desc' },
  { value: 'created', label: 'Newest first', sortBy: 'createdAt', sortOrder: 'desc' },
  { value: 'status', label: 'Status', sortBy: 'status', sortOrder: 'asc' },
  { value: 'warranty', label: 'Warranty end date', sortBy: 'warrantyEnd', sortOrder: 'asc' }
]
const headers = ['Serial Number', 'Product', 'SKU', 'Warehouse', 'Purchase Order', 'Supplier', 'Warranty Start', 'Warranty End', 'Status', 'Assigned To']
const warehouseName = row => row.warehouse?.name || (row.asset ? 'Asset pool' : '—')
const orderNumber = row => row.purchaseOrderItem?.purchaseOrder?.poNumber
const assignedTo = row => row.asset?.assignments?.[0]?.assignedTo

function csvRow(row) {
  return [row.serialNumber, row.product?.name, row.product?.sku, warehouseName(row), orderNumber(row), row.supplier?.companyName,
    row.warrantyStart?.slice(0, 10), row.lifetimeWarranty ? 'Lifetime' : row.warrantyEnd?.slice(0, 10), statuses[row.status] || row.status, assignedTo(row)]
}

export default function SerialNumbers() {
  const { user, setSerialStatus, isMutating } = useInventory()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const search = params.get('search') || ''
  const requestedStatus = params.get('status') || ''
  const status = Object.hasOwn(statuses, requestedStatus) ? requestedStatus : ''
  const sort = sorts.find(option => option.value === params.get('sort')) || sorts[0]
  const page = Math.max(1, Number.parseInt(params.get('page'), 10) || 1)
  const [debouncedSearch, setDebouncedSearch] = useState(search.trim())
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState('')
  const [revision, setRevision] = useState(0)
  const searchPending = debouncedSearch !== search.trim()

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 250)
    return () => window.clearTimeout(timer)
  }, [search])

  useEffect(() => {
    if (searchPending) return
    let current = true
    setResult(null)
    setError('')
    getSerialNumbers({ page, search: debouncedSearch, status, sortBy: sort.sortBy, sortOrder: sort.sortOrder }).then(response => {
      if (!current) return
      const lastPage = Math.max(1, response.pagination.totalPages)
      if (page > lastPage) {
        setParams(previous => {
          const next = new URLSearchParams(previous)
          next.set('page', String(lastPage))
          return next
        }, { replace: true })
      } else setResult(response)
    }).catch(failure => { if (current) setError(errorText(failure)) })
    return () => { current = false }
  }, [page, debouncedSearch, searchPending, status, sort, revision, setParams])

  function changeFilter(name, value) {
    setExportError('')
    setParams(previous => {
      const next = new URLSearchParams(previous)
      if (value) next.set(name, value)
      else next.delete(name)
      if (name !== 'page') next.delete('page')
      return next
    }, { replace: true })
  }

  async function exportMatches() {
    setExporting(true)
    setExportError('')
    try {
      const rows = []
      for await (const matches of serialExportPages({ search: debouncedSearch, status })) rows.push(...matches.map(csvRow))
      downloadCsv('techstock-serial-numbers.csv', headers, rows)
    } catch (failure) { setExportError(errorText(failure)) }
    finally { setExporting(false) }
  }

  const columns = [
    { key: 'serialNumber', label: 'Serial Number', render: row => <Link className="font-bold text-brand-600 hover:underline" to={'/serial-numbers/' + row.id}>{row.serialNumber}</Link> },
    { key: 'product', label: 'Product', render: row => <ProductCell product={row.product}/> },
    { key: 'sku', label: 'SKU', render: row => row.product?.sku || '—' },
    { key: 'warehouse', label: 'Warehouse', render: warehouseName },
    { key: 'purchaseOrder', label: 'Purchase Order', render: row => orderNumber(row) || '—' },
    { key: 'supplier', label: 'Supplier', render: row => row.supplier?.companyName || '—' },
    { key: 'warrantyStart', label: 'Warranty Start', render: row => shortDate(row.warrantyStart?.slice(0, 10)) },
    { key: 'warrantyEnd', label: 'Warranty End (UTC)', render: row => row.lifetimeWarranty ? 'Lifetime' : formatWarrantyEnd(row.warrantyEnd) },
    { key: 'status', label: 'Status', render: row => <Badge>{statuses[row.status] || row.status}</Badge> },
    { key: 'assignedTo', label: 'Assigned To', render: row => assignedTo(row) || '—' },
    { key: 'actions', label: '', render: row => {
      const editable = can(user, 'inventory.EDIT') && row.warehouseId && !row.asset && !managedStatuses.includes(row.status)
      const items = [{ label: 'View lifecycle', icon: Eye, onSelect: () => navigate('/serial-numbers/' + row.id) }]
      if (can(user, 'products.VIEW')) items.push({ label: 'View product', icon: Eye, onSelect: () => navigate('/products/' + row.productId + '?tab=Serial%20Numbers') })
      if (editable) items.push({ separator: true }, ...availableChanges.filter(value => value !== row.status).map(value => ({
        label: 'Mark ' + statuses[value], icon: HardDrive, disabled: isMutating,
        onSelect: async () => { if (await setSerialStatus(row.id, value)) setRevision(previous => previous + 1) }
      })))
      return <ActionMenu items={items}/>
    } }
  ]

  return <>
    <PageHeader eyebrow="Inventory" title="Serial Numbers" subtitle="Track individual devices through warranty, assignment and service." actions={
      <Button variant="secondary" icon={Download} loading={exporting} disabled={searchPending || !result?.pagination.total} onClick={exportMatches}>Export matching CSV</Button>
    }/>
    <FilterBar onReset={() => { setExportError(''); setParams({}, { replace: true }) }}>
      <SearchInput value={search} onChange={value => changeFilter('search', value)} placeholder="Search serial number, product or SKU" className="w-full sm:w-[320px]"/>
      <Select aria-label="Serial status" value={status} onChange={value => changeFilter('status', value)} options={statusFilters} placeholder="All statuses"/>
      <Select aria-label="Sort serial numbers" value={sort.value} onChange={value => changeFilter('sort', value)} options={sorts} placeholder="Default sort"/>
    </FilterBar>
    {exportError && <p className="mb-4 text-sm text-rose-600" role="alert">{exportError}</p>}
    {searchPending ? <LoadingSkeleton/> : error ? <div className="panel space-y-3 p-5" role="alert">
      <p className="text-sm text-rose-600">{error}</p><Button variant="secondary" onClick={() => setRevision(previous => previous + 1)}>Retry serial list</Button>
    </div> : !result ? <LoadingSkeleton/> : <ServerTable rows={result.data} columns={columns} pagination={result.pagination}
      onPage={value => changeFilter('page', String(value))} emptyTitle="No serial numbers found" emptyDescription="Try a different search or receive serialized products through a purchase order."/>}
  </>
}
