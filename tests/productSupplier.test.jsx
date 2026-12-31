import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { useInventory } from '../src/context/InventoryContext.jsx'
import ProductForm from '../src/pages/products/ProductForm.jsx'
import { productSupplierId } from '../src/services/productService.js'

vi.mock('../src/context/InventoryContext.jsx', () => ({ useInventory: vi.fn() }))
vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn(), useParams: () => ({ id: 'p1' }) }))

const product = { id: 'p1', name: 'Cable', sku: 'CBL', supplier: 'North Supply' }
const products = [product]
const suppliers = [{ id: 's1', name: 'North Supply' }, { id: 's2', name: 'South Supply' }]

it('shows the current supplier read-only when the supplier list is unavailable', () => {
  useInventory.mockReturnValue({ products, suppliers: [], brands: [], categories: [] })
  const html = renderToStaticMarkup(<ProductForm/>)
  expect(html).toMatch(/<input [^>]*readonly=""[^>]*value="North Supply"/i)
})

it('omits an unchanged supplier from product updates even without supplier list access', () => {
  const edited = { ...product, name: 'Cable 2m' }
  expect(productSupplierId(edited, { products, suppliers: [] })).toBeUndefined()
  expect(productSupplierId(edited, { products, suppliers })).toBeUndefined()
})

it('resolves changed and new suppliers, permits explicit clearing and rejects unknown selections', () => {
  const workspace = { products, suppliers }
  expect(productSupplierId({ ...product, supplier: 'South Supply' }, workspace)).toBe('s2')
  expect(productSupplierId({ supplier: 'North Supply' }, workspace)).toBe('s1')
  expect(productSupplierId({ ...product, supplier: '' }, workspace)).toBe(null)
  expect(productSupplierId({}, workspace)).toBe(null)
  expect(() => productSupplierId({ ...product, supplier: 'Missing' }, workspace)).toThrow('Choose a valid supplier.')
})
