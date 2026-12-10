import { useState } from 'react'
import { Plus } from 'lucide-react'
import Can from '../../components/Can.jsx'
import { Button, Modal, SearchInput } from '../../components/ui.jsx'
import { useInventory } from '../../context/InventoryContext.jsx'
import { DocumentError } from './DocumentActions.jsx'

const resultLimit = 20

function ProductField({ label, children }) {
  return <label className="block min-w-0 text-xs font-semibold">
    <span className="mb-1.5 block">{label}</span>
    {children}
  </label>
}

export default function DocumentProductDialog({ description, unit, onChoose, onClose, onCloseAutoFocus }) {
  const { products, categories, brands, saveProduct } = useInventory()
  const [query, setQuery] = useState(() => description.trim().split(/\r?\n/, 1)[0])
  const [creating, setCreating] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const search = query.trim().toLowerCase()
  const matches = creating ? [] : products.filter(product => !product.inactive &&
    [product.name, product.sku, product.model, product.barcode].some(value => value?.toLowerCase().includes(search)))
  const activeCategories = categories.filter(category => category.status === 'Active')
  const activeBrands = brands.filter(brand => brand.status === 'Active')

  async function addProduct(event) {
    event.preventDefault()
    setError('')
    const data = new FormData(event.currentTarget)
    const product = {
      name: data.get('name').trim(),
      sku: data.get('sku').trim(),
      category: data.get('category'),
      brand: data.get('brand'),
      cost: data.get('cost'),
      unit: data.get('unit').trim(),
      min: '',
      serialTracking: data.has('serialTracking'),
    }
    if (!product.name || !product.sku || !product.unit) {
      setError('Enter a product name, SKU and unit.')
      return
    }
    if (products.some(existing => existing.sku.toLowerCase() === product.sku.toLowerCase())) {
      setError('This SKU already exists. Enter a unique SKU to add a product.')
      return
    }
    setSaving(true)
    try {
      await saveProduct(product, { propagateError: true })
      onChoose(product, true)
    } catch (failure) {
      setError(failure.message)
    } finally {
      setSaving(false)
    }
  }

  return <Modal
    open
    onOpenChange={open => { if (!open && !saving) onClose() }}
    onCloseAutoFocus={onCloseAutoFocus}
    title={creating ? 'Add to Products' : 'Choose a product'}
    description={creating ? 'Save a product with zero stock and use it on this document line.' : 'Use a product from your catalog or add a new one.'}
  >
    {creating ? <form onSubmit={addProduct} className="space-y-4">
      {error && <DocumentError message={error} />}
      <fieldset disabled={saving} className="grid min-w-0 gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <ProductField label="Product name"><input name="name" className="field" required maxLength={250} defaultValue={query.trim().slice(0, 250)} autoFocus /></ProductField>
        </div>
        <ProductField label="SKU"><input name="sku" className="field" required maxLength={100} /></ProductField>
        <ProductField label="Unit"><input name="unit" className="field" required maxLength={16} defaultValue={unit} /></ProductField>
        <ProductField label="Category">
          <select name="category" className="field" required defaultValue="">
            <option value="">Choose a category</option>
            {activeCategories.map(category => <option key={category.id} value={category.name}>{category.name}</option>)}
          </select>
        </ProductField>
        <ProductField label="Brand">
          <select name="brand" className="field" required defaultValue="">
            <option value="">Choose a brand</option>
            {activeBrands.map(brand => <option key={brand.id} value={brand.name}>{brand.name}</option>)}
          </select>
        </ProductField>
        <ProductField label="Purchase cost (PHP)"><input name="cost" type="number" className="field" required min="0" max="999999999999.99" step="0.01" /></ProductField>
        <label className="flex items-center gap-2 self-end pb-2 text-sm">
          <input type="checkbox" name="serialTracking" className="size-4 accent-brand-600" /> Track serial numbers
        </label>
      </fieldset>
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="secondary" disabled={saving} onClick={() => { setError(''); setCreating(false) }}>Back to search</Button>
        <Button type="submit" icon={Plus} loading={saving}>Save product and use</Button>
      </div>
    </form> : <div className="space-y-4">
      <SearchInput placeholder="Search name, SKU, model or barcode" value={query} onChange={setQuery} />
      {matches.length ? <ul aria-label="Matching products" className="max-h-64 divide-y divide-[var(--border)] overflow-auto rounded-xl border divider">
        {matches.slice(0, resultLimit).map(product => <li key={product.id}>
          <button type="button" className="w-full px-3 py-2.5 text-left hover:bg-[var(--hover)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-500" onClick={() => onChoose(product)}>
            <span className="block break-words text-sm font-semibold">{product.name}</span>
            <span className="block break-words text-xs subtle">{product.sku}</span>
          </button>
        </li>)}
      </ul> : <p role="status" className="text-sm subtle">No matching products.</p>}
      {matches.length > resultLimit && <p className="text-xs subtle">Showing the first {resultLimit} matches. Refine your search to see more.</p>}
      <Can permission="products.CREATE">
        <Button type="button" variant="secondary" icon={Plus} onClick={() => setCreating(true)}>Add to Products</Button>
      </Can>
    </div>}
  </Modal>
}
