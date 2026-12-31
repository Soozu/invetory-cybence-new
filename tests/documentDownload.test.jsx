import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import DocumentDetail from '../src/pages/documents/DocumentDetail.jsx'
import { apiRequest } from '../src/lib/api.js'
import { useTrackingResource } from '../src/pages/documents/documentTracking.js'

vi.mock('../src/context/InventoryContext.jsx', () => ({ useInventory: () => ({ products: [], warehouses: [] }) }))
vi.mock('../src/lib/api.js', () => ({ apiRequest: vi.fn() }))
vi.mock('react-router-dom', () => ({
  useNavigate: () => vi.fn(), useLocation: () => ({}), useParams: () => ({ id: 'doc' }),
  Link: ({ children }) => <a>{children}</a>
}))
vi.mock('../src/pages/documents/documentTracking.js', async original => ({
  ...await original(), useTrackingResource: vi.fn()
}))

const click = vi.fn()
vi.mock('../src/components/ui.jsx', async original => ({
  ...await original(),
  Button: ({ children, onClick, ...props }) => {
    if (children === 'Download Excel') click.mockImplementation(onClick)
    return <button aria-haspopup={props['aria-haspopup']}>{children}</button>
  }
}))

it('downloads the workbook directly and keeps the preview dialog for PDF', async () => {
  const record = { id: 'doc', type: 'SALES_QUOTE', number: '123', currency: 'PHP', items: [], imported: true }
  useTrackingResource.mockReturnValue({ data: { data: record } })
  const markup = renderToStaticMarkup(<DocumentDetail />)
  expect(markup).toContain('<button>Download Excel</button>')
  expect(markup).toContain('<button aria-haspopup="dialog">Preview PDF</button>')
  const link = { click: vi.fn(), remove: vi.fn() }
  const createUrl = vi.spyOn(URL, 'createObjectURL')
  vi.stubGlobal('document', { createElement: () => link, body: { appendChild: vi.fn() } })
  vi.stubGlobal('window', { setTimeout: callback => callback() })
  try {
    apiRequest.mockResolvedValue({ data: { filename: 'QUOTE-123.xlsx', workbook: btoa('workbook') } })
    await click()
    expect(apiRequest).toHaveBeenCalledWith('/document-tracking/documents/doc/excel', expect.any(Object))
    expect(link.download).toBe('QUOTE-123.xlsx')
    expect(link.click).toHaveBeenCalledTimes(1)
    expect(await createUrl.mock.calls[0][0].text()).toBe('workbook')
  } finally {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  }
})
