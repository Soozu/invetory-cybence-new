import AttachmentPanel from '../../components/AttachmentPanel.jsx'
import ScanInput from '../../components/ScanInput.jsx'
import { useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, Download, Eye, FilePlus2, PackageCheck, Plus, Truck, X } from 'lucide-react'
import { useInventory } from '../../context/InventoryContext.jsx'
import Can from '../../components/Can.jsx'
import { useReceiptAttempt } from '../../hooks/useReceiptAttempt.js'
import { errorText } from '../../lib/errors.js'
import { downloadCsv, peso, pesoAmount, shortDate } from '../../lib/format.js'
import { can } from '../../lib/permissions.js'
import { ActionMenu, Badge, Button, Card, DataTable, Field, FilterBar, InfoGrid, Modal, PageHeader, ProductCell, SearchInput, Select, Tabs } from '../../components/ui.jsx'
import { ApprovalDeadlineDialog, manilaStamp, splitSerials } from './ProjectUi.jsx'

function SupplierModal({open,onOpenChange}) { const {addSupplier,suppliers}=useInventory(),[form,setForm]=useState({name:'',contact:'',email:'',phone:'',address:'',taxId:'',terms:'Net 30',notes:''}),[error,setError]=useState(''); const set=(key,value)=>setForm(f=>({...f,[key]:value})); const submit=e=>{e.preventDefault();if(!form.name||!form.contact||!form.email){setError('Company, contact and email are required.');return}if(suppliers.some(s=>s.name.toLowerCase()===form.name.trim().toLowerCase())){setError('Supplier already exists.');return}addSupplier(form).then(result=>{if(result){onOpenChange(false);setForm({name:'',contact:'',email:'',phone:'',address:'',taxId:'',terms:'Net 30',notes:''});setError('')}})}; return <Modal open={open} onOpenChange={onOpenChange} title="Add supplier" description="Add a trusted vendor to your procurement network." width="max-w-2xl"><form onSubmit={submit} className="space-y-4"><div className="grid gap-4 sm:grid-cols-2"><Field label="Company name" required><input className="field" value={form.name} onChange={e=>set('name',e.target.value)} placeholder="Supplier company"/></Field><Field label="Contact person" required><input className="field" value={form.contact} onChange={e=>set('contact',e.target.value)} placeholder="Full name"/></Field><Field label="Email" required><input type="email" className="field" value={form.email} onChange={e=>set('email',e.target.value)} placeholder="contact@company.ph"/></Field><Field label="Phone"><input className="field" value={form.phone} onChange={e=>set('phone',e.target.value)} placeholder="+63"/></Field><Field label="Address"><input className="field" value={form.address} onChange={e=>set('address',e.target.value)} placeholder="City, province"/></Field><Field label="Tax ID"><input className="field" value={form.taxId} onChange={e=>set('taxId',e.target.value)} placeholder="TIN"/></Field><Field label="Payment terms"><Select value={form.terms} onChange={v=>set('terms',v)} options={['Due on receipt','Net 15','Net 30','Net 45','Net 60']} placeholder="Select terms"/></Field></div><Field label="Notes"><textarea rows="3" className="field resize-none" value={form.notes} onChange={e=>set('notes',e.target.value)} placeholder="Internal supplier notes..."/></Field>{error&&<p className="text-xs text-rose-600">{error}</p>}<div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={()=>onOpenChange(false)}>Cancel</Button><Button type="submit">Add supplier</Button></div></form></Modal> }

export function Suppliers() { const {suppliers}=useInventory(),navigate=useNavigate(),[params,setParams]=useSearchParams(),[search,setSearch]=useState(''),open=params.get('add')==='1'; const add=()=>setParams({add:'1'}); const close=()=>setParams({}); const rows=suppliers.filter(s=>`${s.name} ${s.contact} ${s.email}`.toLowerCase().includes(search.toLowerCase())); return <><PageHeader eyebrow="Procurement" title="Suppliers" subtitle="Keep supplier contacts and procurement relationships organized." actions={<Button icon={Plus} onClick={add}>Add Supplier</Button>}/><FilterBar><SearchInput value={search} onChange={setSearch} placeholder="Search suppliers or contacts..." className="w-full sm:w-[340px]"/></FilterBar><DataTable rows={rows} columns={[{key:'name',label:'Supplier',render:s=><button className="flex items-center gap-3 text-left font-semibold" onClick={()=>navigate(`/procurement/suppliers/${s.id}`)}><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-50 text-brand-600 dark:bg-brand-500/10"><Truck size={17}/></span>{s.name}</button>},{key:'contact',label:'Contact Person'},{key:'email',label:'Email'},{key:'phone',label:'Phone'},{key:'products',label:'Products Supplied'},{key:'orders',label:'Purchase Orders'},{key:'status',label:'Status',render:s=><Badge>{s.status}</Badge>},{key:'actions',label:'',sortable:false,render:s=><ActionMenu items={[{label:'View profile',icon:Eye,onSelect:()=>navigate(`/procurement/suppliers/${s.id}`)},{label:'Create purchase order',icon:FilePlus2,onSelect:()=>navigate(`/procurement/purchase-orders/new?supplier=${s.id}`)}]}/> }]} emptyTitle="No suppliers found" emptyDescription="Try a different search or add a supplier." emptyAction={<Button onClick={add}>Add Supplier</Button>}/><SupplierModal open={open} onOpenChange={close}/></> }

export function SupplierDetails() { const {id}=useParams(),navigate=useNavigate(),{user,suppliers,products,orders}=useInventory(),[tab,setTab]=useState('Overview'); const supplier=suppliers.find(s=>s.id===id); if(!supplier)return <><PageHeader title="Supplier not found"/><Button onClick={()=>navigate('/procurement/suppliers')}>Back to suppliers</Button></>; const supplied=products.filter(p=>p.supplier===supplier.name),purchaseOrders=orders.filter(o=>o.supplier===supplier.name); return <><button onClick={()=>navigate('/procurement/suppliers')} className="mb-5 flex items-center gap-2 text-xs font-semibold subtle hover:text-brand-600"><ArrowLeft size={14}/>Back to suppliers</button><PageHeader eyebrow="Supplier profile" title={supplier.name} subtitle={`${supplier.contact} · ${supplier.email}`} actions={<><Badge>{supplier.status}</Badge><Button icon={Plus} onClick={()=>navigate(`/procurement/purchase-orders/new?supplier=${id}`)}>Create PO</Button></>}/><Card className="mb-5 px-5"><Tabs items={['Overview','Products','Purchase Orders','Transactions',...(can(user,{all:['attachments.VIEW','suppliers.VIEW']})?['Documents']:[])]} active={tab} onChange={setTab}/></Card>{tab==='Overview'&&<div className="grid gap-5 lg:grid-cols-[1.5fr_1fr]"><Card className="p-6"><h2 className="mb-5 font-display text-base font-bold">Company information</h2><InfoGrid items={[["Company Name",supplier.name],["Address",supplier.address],["Contact Person",supplier.contact],["Phone",supplier.phone],["Email",supplier.email],["Tax ID",supplier.taxId],["Payment Terms",supplier.terms]]} columns="md:grid-cols-2"/><div className="mt-6 border-t divider pt-5"><div className="text-xs subtle">Internal notes</div><p className="mt-1 text-sm">{supplier.notes||'No notes added.'}</p></div></Card><Card className="p-6"><h2 className="font-display text-base font-bold">Supplier snapshot</h2><div className="mt-5 space-y-4"><div className="flex justify-between border-b divider pb-3"><span className="subtle">Catalog products</span><strong>{supplied.length||supplier.products}</strong></div><div className="flex justify-between border-b divider pb-3"><span className="subtle">Purchase orders</span><strong>{purchaseOrders.length||supplier.orders}</strong></div><div className="flex justify-between"><span className="subtle">Recent PO</span><strong>{purchaseOrders[0]?.number||'—'}</strong></div></div></Card></div>}{tab==='Products'&&<DataTable searchLabel="Search supplier products" rows={supplied} columns={[{key:'name',label:'Product',render:p=><ProductCell product={p}/>},{key:'sku',label:'SKU'},{key:'category',label:'Category'},{key:'stock',label:'Stock'},{key:'cost',label:'Cost',render:p=>peso(p.cost)}]} emptyTitle="No catalog products linked"/>}{(tab==='Purchase Orders'||tab==='Transactions')&&<DataTable searchLabel="Search supplier orders" rows={purchaseOrders} columns={[{key:'number',label:'PO Number',render:o=><button className="font-bold text-brand-600" onClick={()=>navigate(`/procurement/purchase-orders/${o.id}`)}>{o.number}</button>},{key:'date',label:'Order Date',render:o=>shortDate(o.date)},{key:'items',label:'Items'},{key:'amount',label:'Amount',render:o=>peso(o.amount)},{key:'status',label:'Status',render:o=><Badge>{o.status}</Badge>}]} emptyTitle="No purchase activity yet"/>}{tab==='Documents'&&<AttachmentPanel key={id} entityType="Supplier" entityId={id}/>}</> }

export function PurchaseOrders({history=false}) { const {orders}=useInventory(),navigate=useNavigate(),[search,setSearch]=useState(''),[status,setStatus]=useState(''); const rows=orders.filter(o=>(!history||o.status==='Received')&&(!search||`${o.number} ${o.supplier}`.toLowerCase().includes(search.toLowerCase()))&&(!status||o.status===status)); return <><PageHeader eyebrow="Procurement" title={history?'Purchase History':'Purchase Orders'} subtitle={history?'Review completed purchase orders and receiving history.':'Create, approve and track inventory purchases from suppliers.'} actions={<><Button variant="secondary" icon={Download} onClick={()=>downloadCsv('techstock-purchase-orders.csv',['PO Number','Supplier','Items','Amount','Order Date','Expected Delivery','Status'],rows.map(o=>[o.number,o.supplier,o.items,o.amount,o.date,o.expected,o.status]))}>Export CSV</Button>{!history&&<Can permission="purchasing.CREATE"><Button icon={Plus} onClick={()=>navigate('/procurement/purchase-orders/new')}>Create Purchase Order</Button></Can>}</>}/><div className="mb-5 grid gap-3 sm:grid-cols-4"><Card className="p-4"><div className="text-xs subtle">Total orders</div><div className="mt-2 font-display text-2xl font-extrabold">{orders.length}</div></Card><Card className="p-4"><div className="text-xs subtle">Pending approval</div><div className="mt-2 font-display text-2xl font-extrabold">{orders.filter(o=>o.status==='Pending Approval').length}</div></Card><Card className="p-4"><div className="text-xs subtle">In progress</div><div className="mt-2 font-display text-2xl font-extrabold">{orders.filter(o=>['Approved','Ordered','Partial'].includes(o.status)).length}</div></Card><Card className="p-4"><div className="text-xs subtle">Received</div><div className="mt-2 font-display text-2xl font-extrabold">{orders.filter(o=>o.status==='Received').length}</div></Card></div><FilterBar onReset={()=>{setSearch('');setStatus('')}}><SearchInput value={search} onChange={setSearch} placeholder="Search PO number or supplier..." className="w-full sm:w-[310px]"/><Select value={status} onChange={setStatus} options={['Draft','Pending Approval','Approved','Ordered','Partial','Received','Cancelled']} placeholder="All statuses" className="w-full sm:w-[170px]"/></FilterBar><DataTable rows={rows} columns={[{key:'number',label:'PO Number',render:o=><button className="font-bold text-brand-600" onClick={()=>navigate(`/procurement/purchase-orders/${o.id}`)}>{o.number}</button>},{key:'supplier',label:'Supplier'},{key:'items',label:'Items'},{key:'amount',label:'Amount',render:o=>peso(o.amount)},{key:'date',label:'Order Date',render:o=>shortDate(o.date)},{key:'expected',label:'Expected Delivery',render:o=>shortDate(o.expected)},{key:'status',label:'Status',render:o=><Badge>{o.status}</Badge>},{key:'createdBy',label:'Created By'},{key:'actions',label:'',sortable:false,render:o=><ActionMenu items={[{label:'View order',icon:Eye,onSelect:()=>navigate(`/procurement/purchase-orders/${o.id}`)},{label:'Receive items',icon:PackageCheck,disabled:!['Approved','Ordered','Partial'].includes(o.status),onSelect:()=>navigate(`/procurement/receiving/${o.id}`)}]}/> }]} emptyTitle="No purchase orders yet" emptyDescription="Create a purchase order when you are ready to procure inventory." emptyAction={<Button onClick={()=>navigate('/procurement/purchase-orders/new')}>Create Purchase Order</Button>}/></> }

export { default as CreatePurchaseOrder } from './PurchaseOrderForm.jsx'

export function PurchaseOrderDetails() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { orders,products,orderAction,user,refreshData,notify,isMutating } = useInventory()
  const [editingDeadline,setEditingDeadline] = useState(false)
  const [confirmCancel, setConfirmCancel] = useState(false)
  const order = orders.find(row=>row.id===id)
  if (!order) return <><PageHeader title="Purchase order not found"/><Button onClick={()=>navigate('/procurement/purchase-orders')}>Back to orders</Button></>
  const canSchedule = can(user,'purchasing.EDIT') && ['Draft','Pending Approval'].includes(order.status) && (!order.linkedProject ||
    can(user,{ all:['procurement_projects.VIEW','procurement_projects.EDIT'] }))
  return <>
    <button onClick={()=>navigate('/procurement/purchase-orders')} className="mb-5 flex items-center gap-2 text-xs font-semibold subtle hover:text-brand-600">
      <ArrowLeft size={14}/>Back to purchase orders
    </button>
    <PageHeader eyebrow="Purchase order" title={order.number} subtitle={`Created ${shortDate(order.date)} by ${order.createdBy}`} actions={<>
      <Badge>{order.status}</Badge>
      {order.status === 'Draft' && can(user, 'purchasing.EDIT') && (!order.linkedProject || can(user, { all: ['procurement_projects.EDIT','procurement_projects.SUPPLIER_PRICES'] })) &&
        <Button variant="secondary" onClick={() => navigate('/procurement/purchase-orders/' + id + '/edit')}>Edit draft</Button>}
      {order.status === 'Approved' && can(user, 'purchasing.EDIT') && <Button disabled={isMutating} onClick={() => orderAction(id,'order')}>Mark ordered</Button>}
      {['Draft','Pending Approval','Approved','Ordered','Partial'].includes(order.status) && can(user, 'purchasing.EDIT') &&
        <Button variant="secondary" disabled={isMutating} onClick={() => setConfirmCancel(true)}>Cancel order</Button>}
      {order.status === 'Draft' && can(user, 'purchasing.CREATE') && <Button disabled={isMutating} onClick={()=>orderAction(order.id,'submit')}>Submit for approval</Button>}
      {order.status === 'Pending Approval' && can(user, 'purchasing.APPROVE') && (!order.linkedProject || can(user, 'procurement_projects.APPROVE_PURCHASE')) && <Button disabled={isMutating} onClick={()=>orderAction(order.id,'approve')}>Approve order</Button>}
      {receivableOrderStatuses.includes(order.status) && canReceiveOrder(user, order) && <Button icon={PackageCheck}
        onClick={()=>navigate(`/procurement/receiving/${order.id}`)}>Receive items</Button>}
    </>}/>
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1.5fr)_330px]">
      <Card className="overflow-hidden">
        <div className="p-5 sm:p-6"><h2 className="font-display text-base font-bold">Ordered products</h2></div>
        <div className="overflow-x-auto"><table className="w-full min-w-[600px] text-left text-xs">
          <thead className="table-head"><tr>{['Product','SKU','Ordered','Received','Remaining','Unit Cost','Subtotal'].map(heading=>
            <th key={heading} className="px-4 py-3 text-[10px] font-bold uppercase tracking-[.07em]">{heading}</th>)}</tr></thead>
          <tbody>{order.lines.map(line=>{
            const product = products.find(row=>row.id===line.productId)
            return <tr key={line.productId} className="table-row border-t">
              <td className="px-4 py-3"><ProductCell product={product}/></td><td className="px-4 py-3">{product?.sku}</td>
              <td className="px-4 py-3">{line.quantity}</td><td className="px-4 py-3">{line.received}</td>
              <td className="px-4 py-3 font-bold">{line.quantity-line.received}</td><td className="px-4 py-3">{pesoAmount(line.cost)}</td>
              <td className="px-4 py-3 font-bold">{pesoAmount(line.subtotal)}</td>
            </tr>
          })}</tbody>
        </table></div>
      </Card>
      <Card className="p-5 sm:p-6">
        <h2 className="mb-5 font-display text-base font-bold">Order information</h2>
        <InfoGrid items={[
          ['Supplier',order.supplier], ['Warehouse',order.warehouse], ['Order date',shortDate(order.date)], ['Expected delivery',shortDate(order.expected)],
          ['Approval deadline',manilaStamp(order.approvalDeadline)], ['Reference',order.reference], ['Items',order.items], ['Subtotal',pesoAmount(order.subtotal)],
          ['Tax',pesoAmount(order.tax)], ['Shipping',pesoAmount(order.shipping)], ['Order total',pesoAmount(order.amount)],
        ]} columns="md:grid-cols-2"/>
        {canSchedule && <Button type="button" size="sm" variant="secondary" className="mt-4" onClick={()=>setEditingDeadline(true)}>Edit approval deadline</Button>}
        <div className="mt-5 border-t divider pt-4 text-xs subtle">{order.notes || 'No additional notes.'}</div>
      </Card>
    </div>
    <Modal open={confirmCancel} onOpenChange={setConfirmCancel} title={'Cancel ' + order.number + '?'} description="Cancelling closes this order to further receipts." footer={<>
      <Button variant="secondary" disabled={isMutating} onClick={() => setConfirmCancel(false)}>Keep order</Button>
      <Button disabled={isMutating} onClick={async () => { if (await orderAction(id, 'cancel')) setConfirmCancel(false) }}>Confirm cancellation</Button>
    </>}/>
    {editingDeadline && <ApprovalDeadlineDialog record={order} reference={order.number} path={'/purchase-orders/' + id}
      fulfillmentDate={order.expectedDelivery} onClose={()=>setEditingDeadline(false)} onSaved={()=>{
        setEditingDeadline(false)
        void refreshData().catch(()=>notify('Reload the order to see the saved deadline.', 'error'))
      }}/>}
  </>
}

const receivableOrderStatuses = ['Approved', 'Ordered', 'Partial']

function canReceiveOrder(user, order) {
  return can(user, 'purchasing.EDIT') && (!order.linkedProject || can(user, 'procurement_projects.RECEIVE'))
}

export function Receiving({ detail = false }) {
  const navigate = useNavigate()
  const { id } = useParams()
  const { orders, user } = useInventory()
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  if (detail) {
    const order = orders.find(row => row.id === id)
    if (!order) return <><PageHeader title="Purchase order not found"/><Button onClick={() => navigate('/procurement/receiving')}>Back to receiving</Button></>
    return <ReceiveOrderForm key={order.id} order={order}/>
  }
  const term = search.trim().toLowerCase()
  const openOrders = orders.filter(order => receivableOrderStatuses.includes(order.status)
    && (!status || order.status === status)
    && [order.number, order.supplier, order.warehouse].some(value => String(value ?? '').toLowerCase().includes(term)))
  return <>
    <PageHeader eyebrow="Procurement" title="Receiving" subtitle="Receive products against open purchase orders and update stock."/>
    <FilterBar onReset={() => { setSearch(''); setStatus('') }}>
      <SearchInput value={search} onChange={setSearch} placeholder="Search PO number, supplier or warehouse"/>
      <Select aria-label="Order status" value={status} onChange={setStatus} options={receivableOrderStatuses} placeholder="All open statuses"/>
    </FilterBar>
    <DataTable rows={openOrders} columns={[
      { key: 'number', label: 'PO Number', render: order => <span className="font-bold text-brand-600">{order.number}</span> },
      { key: 'supplier', label: 'Supplier' },
      { key: 'warehouse', label: 'Warehouse' },
      { key: 'items', label: 'Expected Items' },
      { key: 'expected', label: 'Expected Delivery', render: order => shortDate(order.expected) },
      { key: 'status', label: 'Status', render: order => <Badge>{order.status}</Badge> },
      { key: 'action', label: '', sortable: false, render: order => canReceiveOrder(user, order) &&
        <Button size="sm" onClick={() => navigate('/procurement/receiving/' + order.id)}>Receive</Button> },
    ]} emptyTitle={term || status ? 'No matching open orders' : 'All orders are received'}
      emptyDescription={term || status ? 'Try another search or status.' : 'New purchase orders will appear here when they are ready for receiving.'}/>
  </>
}

function ReceiveOrderForm({ order }) {
  const navigate = useNavigate()
  const { products, receiveOrder, isMutating, user } = useInventory()
  const [quantities, setQuantities] = useState({})
  const [serialInputs, setSerialInputs] = useState({})
  const [error, setError] = useState('')
  const receipt = useReceiptAttempt()
  const sending = useRef(false)
  const canPost = canReceiveOrder(user, order) && (receipt.uncertain || receivableOrderStatuses.includes(order.status))
  const editDisabled = !canPost || isMutating || receipt.uncertain

  async function receive(event) {
    event.preventDefault()
    if (sending.current || !canPost) return
    setError('')
    let payload
    if (!receipt.uncertain) {
      const lines = order.lines.map(line => ({ ...line, entered: Number(quantities[line.productId] || 0) }))
      if (lines.some(line => !Number.isInteger(line.entered) || line.entered < 0 || line.entered > line.quantity - line.received)) {
        setError('Enter whole quantities within the remaining units.')
        return
      }
      const items = lines.filter(line => line.entered > 0).map(line => ({
        purchaseOrderItemId: line.id, quantity: line.entered, expectedReceivedQuantity: line.received,
        serialNumbers: splitSerials(serialInputs[line.productId] || '')
      }))
      if (!items.length) { setError('Enter a quantity for at least one product.'); return }
      payload = { items }
    }

    sending.current = true
    try {
      await receipt.post(payload, body => receiveOrder(order.id, body))
      navigate('/procurement/receiving')
    } catch (failure) { setError(errorText(failure)) }
    finally { sending.current = false }
  }

  return <>
    <button onClick={() => navigate('/procurement/receiving')} className="mb-5 flex items-center gap-2 text-xs font-semibold subtle hover:text-brand-600"><ArrowLeft size={14}/>Back to receiving</button>
    <PageHeader eyebrow="Procurement" title="Receive Purchase Order" subtitle="Record delivered quantities and serial numbers before updating inventory." actions={<Badge>{order.status}</Badge>}/>
    <div className="mb-5 grid gap-3 sm:grid-cols-4">
      {[['PO Number', order.number], ['Supplier', order.supplier], ['Warehouse', order.warehouse], ['Expected Items', order.lines.length + ' product lines']].map(([label, value]) =>
        <Card className="p-4" key={label}><div className="text-xs subtle">{label}</div><div className="mt-2 text-sm font-bold">{value}</div></Card>)}
    </div>
    <Card className="overflow-hidden">
      <form onSubmit={receive}>
        <div className="p-5"><h2 className="font-display text-base font-bold">Items to receive</h2></div>
        <fieldset disabled={editDisabled}>
          <div className="overflow-x-auto"><table className="w-full min-w-[650px] text-left text-xs">
            <thead className="table-head"><tr>{['Product', 'Ordered', 'Previously Received', 'Receive Now', 'Remaining'].map(label =>
              <th key={label} className="px-5 py-3 text-[10px] font-bold uppercase tracking-[.07em]">{label}</th>)}</tr></thead>
            <tbody>{order.lines.map(line => {
              const product = products.find(row => row.id === line.productId)
              const remaining = line.quantity - line.received
              return <tr key={line.id} className="table-row border-t">
                <td className="px-5 py-4"><ProductCell product={product}/>
                  {product?.serialTracking && <div className="mt-3">
                    <span className="mb-1 block text-[11px] font-semibold subtle">Serial numbers (one per received unit)</span>
                    <ScanInput serial disabled={editDisabled || remaining === 0} label={'Scan received serial for ' + product.sku} onScan={value => {
                      const existing = splitSerials(serialInputs[line.productId] || '')
                      if (existing.includes(value)) { setError('Serial already scanned for this product.'); return }
                      setSerialInputs(previous => ({ ...previous, [line.productId]: [...existing, value].join('\n') }))
                      setQuantities(previous => ({ ...previous, [line.productId]: existing.length + 1 }))
                    }}/>
                    <textarea aria-label={'Serial numbers for ' + product.sku} rows="2" disabled={remaining === 0} className="field mt-2 max-w-xs resize-none !text-xs"
                      value={serialInputs[line.productId] || ''} onChange={event => setSerialInputs(previous => ({ ...previous, [line.productId]: event.target.value }))}
                      placeholder="Enter serial numbers for received units"/>
                  </div>}
                </td>
                <td className="px-5 py-4">{line.quantity}</td>
                <td className="px-5 py-4">{line.received}</td>
                <td className="px-5 py-4"><input aria-label={'Receive quantity for ' + (product?.sku || line.productId)} type="number" min="0" max={remaining}
                  disabled={remaining === 0} className="field !w-24" value={quantities[line.productId] ?? ''}
                  onChange={event => setQuantities(previous => ({ ...previous, [line.productId]: event.target.value }))} placeholder="0"/></td>
                <td className="px-5 py-4 font-semibold">{remaining}</td>
              </tr>
            })}</tbody>
          </table></div>
        </fieldset>
        <div className="flex flex-wrap items-center justify-end gap-3 border-t divider p-5">
          <div className="mr-auto space-y-1">
            {receipt.uncertain && <p role="status" className="text-xs subtle">No receipt response was confirmed. Retry the same receipt to check whether it was recorded.</p>}
            {error && <p role="alert" className="text-xs text-rose-600">{error}</p>}
          </div>
          <Button type="button" variant="secondary" disabled={isMutating} onClick={() => navigate('/procurement/receiving')}>Cancel</Button>
          {canPost && <Button type="submit" icon={PackageCheck} loading={isMutating}>{receipt.uncertain ? 'Retry receipt' : 'Receive Items'}</Button>}
        </div>
      </form>
    </Card>
  </>
}
