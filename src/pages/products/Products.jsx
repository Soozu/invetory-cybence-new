import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Archive, ArrowLeftRight, Download, Edit3, Eye, FileUp, HardDrive, Plus, SlidersHorizontal } from 'lucide-react'
import { useInventory } from '../../context/InventoryContext.jsx'
import Can from '../../components/Can.jsx'
import { downloadCsv, peso, productStatus } from '../../lib/format.js'
import { productAtWarehouse } from '../../lib/inventory.js'
import { ActionMenu, Badge, Button, DataTable, FilterBar, PageHeader, ProductCell, SearchInput, Select } from '../../components/ui.jsx'
import { ConfirmDialog, StockAdjustmentDialog, TransferDialog } from '../../components/InventoryDialogs.jsx'

export default function Products() {
  const navigate=useNavigate(),[params]=useSearchParams(),{products,categories,brands,suppliers,warehouses,stockBalances,serials,archiveProduct}=useInventory()
  const [search,setSearch]=useState(''),[filters,setFilters]=useState({category:params.get('category')||'',brand:params.get('brand')||'',supplier:'',warehouse:'',stock:'',status:''}),[action,setAction]=useState(null)
  const setFilter=(key,value)=>setFilters(f=>({...f,[key]:value}))
  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase()
    const serialMatches = new Set(query ? serials.filter(serial => serial.serial.toLowerCase().includes(query)).map(serial => serial.productId) : [])
    const rows = filters.warehouse
      ? products.map(product => productAtWarehouse(product, stockBalances[product.id], filters.warehouse)).filter(Boolean)
      : products
    return rows.filter(product => {
      const matchesSearch = !query || serialMatches.has(product.id) || [product.name, product.sku, product.model, product.barcode]
        .some(value => String(value || '').toLowerCase().includes(query))
      return matchesSearch && (!filters.category || product.category === filters.category)
        && (!filters.brand || product.brand === filters.brand) && (!filters.supplier || product.supplier === filters.supplier)
        && (!filters.stock || productStatus(product) === filters.stock) && (!filters.status || product.status === filters.status)
    })
  }, [products, search, filters, serials, stockBalances])
  const exportRows=()=>downloadCsv('techstock-products.csv',['Product','SKU','Category','Brand','Model','Stock','Unavailable','Available','Warehouse','Cost','Status'],filtered.map(p=>[p.name,p.sku,p.category,p.brand,p.model,p.stock,p.reserved,p.stock-p.reserved,p.warehouse,p.cost,productStatus(p)]))
  const columns=[
    {key:'name',label:'Product',render:p=><button className="text-left" onClick={()=>navigate(`/products/${p.id}`)}><ProductCell product={p}/></button>},
    {key:'sku',label:'SKU',render:p=><span className="font-medium subtle">{p.sku}</span>},
    {key:'category',label:'Category'}, {key:'brand',label:'Brand'}, {key:'model',label:'Model',render:p=><span className="subtle">{p.model}</span>},
    {key:'stock',label:'Stock',render:p=><span className="font-bold">{p.stock}</span>}, {key:'reserved',label:'Unavailable'}, {key:'available',label:'Available',sortValue:p=>p.stock-p.reserved,render:p=><span className="font-semibold">{Math.max(0,p.stock-p.reserved)}</span>},
    {key:'warehouse',label:filters.warehouse ? 'Warehouse' : 'Primary warehouse'}, {key:'cost',label:'Cost',render:p=>peso(p.cost)}, {key:'status',label:'Status',sortValue:productStatus,render:p=><Badge>{productStatus(p)}</Badge>},
    {key:'actions',label:'',sortable:false,pinned:true,render:p=><ActionMenu items={[{label:'View details',icon:Eye,onSelect:()=>navigate(`/products/${p.id}`)},{label:'Edit product',icon:Edit3,onSelect:()=>navigate(`/products/${p.id}/edit`)},{label:'Stock adjustment',icon:SlidersHorizontal,onSelect:()=>setAction({kind:'adjust',product:p})},{label:'Serial numbers',icon:HardDrive,onSelect:()=>navigate(`/products/${p.id}?tab=Serial%20Numbers`)},{label:'Transfer stock',icon:ArrowLeftRight,onSelect:()=>setAction({kind:'transfer',product:p})},{separator:true},{label:p.inactive?'Reactivate product':'Archive product',icon:Archive,danger:!p.inactive,onSelect:()=>setAction({kind:'archive',product:p})}]}/>}
  ]
  return <>
    <PageHeader eyebrow="Inventory" title="Products" subtitle="Manage all products and IT equipment stored in the inventory." actions={<><Can permission={{all:["products.CREATE","imports.VIEW","imports.CREATE"]}}><Button variant="secondary" icon={FileUp} onClick={()=>navigate("/imports?type=Products")}>Import</Button></Can><Button variant="secondary" icon={Download} onClick={exportRows}>Export</Button><Can permission="products.CREATE"><Button icon={Plus} onClick={()=>navigate('/products/new')}>Add Product</Button></Can></>}/>
    <FilterBar onReset={()=>{setSearch('');setFilters({category:'',brand:'',supplier:'',warehouse:'',stock:'',status:''})}}>
      <SearchInput value={search} onChange={setSearch} placeholder="Search products" label="Search name, SKU, barcode, model or serial" className="w-full lg:w-[300px]"/>
      <Select aria-label="Category filter" value={filters.category} onChange={v=>setFilter('category',v)} options={categories.map(c=>c.name)} placeholder="All categories" className="w-full sm:w-[155px]"/>
      <Select aria-label="Brand filter" value={filters.brand} onChange={v=>setFilter('brand',v)} options={brands.map(b=>b.name)} placeholder="All brands" className="w-full sm:w-[130px]"/>
      <Select aria-label="Supplier filter" value={filters.supplier} onChange={v=>setFilter('supplier',v)} options={suppliers.map(s=>s.name)} placeholder="All suppliers" className="w-full sm:w-[150px]"/>
      <Select aria-label="Warehouse filter" value={filters.warehouse} onChange={v=>setFilter('warehouse',v)} options={warehouses.map(w=>({label:w.name,value:w.id}))} placeholder="All warehouses" className="w-full sm:w-[165px]"/>
      <Select aria-label="Stock status" value={filters.stock} onChange={v=>setFilter('stock',v)} options={['In Stock','Low Stock','Out of Stock']} placeholder="Stock status" className="w-full sm:w-[145px]"/>
      <Select aria-label="Product status" value={filters.status} onChange={v=>setFilter('status',v)} options={['Active','Inactive','Archived'].map(label=>({label,value:label.toUpperCase()}))} placeholder="Product status" className="w-full sm:w-[145px]"/>
    </FilterBar>
    <DataTable rows={filtered} columns={columns} selectable emptyTitle="No products found" emptyDescription="Adjust your filters or add your first product." emptyAction={<Button icon={Plus} onClick={()=>navigate('/products/new')}>Add Product</Button>} bulkActions={(ids,clear)=><Button size="sm" variant="secondary" icon={Download} onClick={()=>{downloadCsv('techstock-selected-products.csv',['Product','SKU','Stock'],filtered.filter(p=>ids.includes(p.id)).map(p=>[p.name,p.sku,p.stock]));clear()}}>Export selected</Button>}/>
    <StockAdjustmentDialog key={`adjust-${action?.product?.id||''}`} open={action?.kind==='adjust'} onOpenChange={()=>setAction(null)} productId={action?.product?.id} warehouseId={filters.warehouse}/>
    <TransferDialog key={`transfer-${action?.product?.id||''}`} open={action?.kind==='transfer'} onOpenChange={()=>setAction(null)} productId={action?.product?.id} warehouseId={filters.warehouse}/>
    <ConfirmDialog open={action?.kind==='archive'} onOpenChange={()=>setAction(null)} title={action?.product?.inactive?'Reactivate product':'Archive product'} description={`Are you sure you want to ${action?.product?.inactive?'reactivate':'archive'} ${action?.product?.name||'this product'}?`} confirmLabel={action?.product?.inactive?'Reactivate':'Archive product'} danger={!action?.product?.inactive} onConfirm={()=>archiveProduct(action.product.id)}/>
  </>
}

