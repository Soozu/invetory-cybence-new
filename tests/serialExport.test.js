import { beforeEach, expect, it, vi } from 'vitest'
import { apiRequest } from '../src/lib/api.js'
import { getSerialNumbers, serialExportPages } from '../src/services/inventoryService.js'

vi.mock('../src/lib/api.js', () => ({ apiRequest: vi.fn() }))

beforeEach(() => vi.resetAllMocks())

it('loads the serial list page with its server search and status filter', async () => {
  const params = { page: 2, search: 'switch', status: 'AVAILABLE', sortBy: 'serialNumber', sortOrder: 'asc' }
  apiRequest.mockResolvedValue({ data: [{ id: 'serial-1' }], pagination: { page: 2, totalPages: 3 } })
  await expect(getSerialNumbers(params)).resolves.toMatchObject({ pagination: { page: 2, totalPages: 3 } })
  expect(apiRequest).toHaveBeenCalledWith('/serial-numbers', { params })
})

it('exports each matching page on demand in stable serial order', async () => {
  apiRequest.mockResolvedValueOnce({ data: [{ id: 'a' }], pagination: { totalPages: 3 } })
    .mockResolvedValueOnce({ data: [{ id: 'b' }], pagination: { totalPages: 3 } })
    .mockResolvedValueOnce({ data: [{ id: 'c' }], pagination: { totalPages: 3 } })
  const pages = serialExportPages({ search: 'switch', status: 'FOR_REPAIR', page: 9 })
  expect(apiRequest).not.toHaveBeenCalled()
  const ids = []
  for await (const rows of pages) ids.push(...rows.map(row => row.id))
  expect(ids).toEqual(['a', 'b', 'c'])
  expect(apiRequest.mock.calls).toEqual([1, 2, 3].map(page => ['/serial-numbers', {
    params: { page, limit: 100, search: 'switch', status: 'FOR_REPAIR', sortBy: 'serialNumber', sortOrder: 'asc' }
  }]))
})
