import { expect, it } from 'vitest'
import { navigation } from '../src/layouts/DashboardLayout.jsx'
import { filterTableRows } from '../src/lib/tableSearch.js'

const records = [
  { id: '1', number: 'PO-120', supplier: { name: 'West Supply' }, units: 0 },
  { id: '2', number: 'PO-122', supplier: { name: 'East Supply' }, units: 4 },
]
const columns = [
  { key: 'number' },
  { key: 'supplier', sortValue: row => row.supplier.name },
  { key: 'units' },
]

it('matches all words across table columns, including formatted names and zero quantities', () => {
  expect(filterTableRows(records, columns, '  SUPPLY   Po-122 ')).toEqual([records[1]])
  expect(filterTableRows(records, columns, 'west 122')).toEqual([])
  expect(filterTableRows(records, [{ key: 'units' }], '0')).toEqual([records[0]])
})

it('keeps the full list when search is cleared and ignores fields outside the table', () => {
  expect(filterTableRows(records, columns, '  ')).toBe(records)
  expect(filterTableRows(records, [{ key: 'number' }], 'West')).toEqual([])
})

it('keeps the document library available without advertising unsupported pages', () => {
  const paths = navigation.flatMap(group => group.items.map(item => item.path))
  expect(paths).toContain('/documents')
  expect(paths).not.toContain('/documents/archive')
  expect(paths).not.toContain('/documents/receipts')
})
