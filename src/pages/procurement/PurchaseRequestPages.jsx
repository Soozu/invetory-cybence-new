import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Plus, Trash2 } from 'lucide-react'
import { useInventory } from '../../context/InventoryContext.jsx'
import { can } from '../../lib/permissions.js'
import { pesoAmount as peso, shortDate } from '../../lib/format.js'
import { Badge, Button, Card, EmptyState, Field, FilterBar, LoadingSkeleton, Modal, PageHeader, SearchInput, Select } from '../../components/ui.jsx'
import ServerTable from '../../components/ServerTable.jsx'
import * as api from '../../services/purchaseRequestService.js'
import { ApprovalDeadlineDialog, manilaStamp } from './ProjectUi.jsx'

const label = value => value.toLowerCase().replaceAll('_',' ').replace(/^./, character => character.toUpperCase())
const newLine = () => ({ productId: '', description: '', quantity: 1, estimatedUnitCost: 0, notes: '' })
const dateInput = value => value ? value.slice(0, 10) : ''

export function PurchaseRequests() {
  const { user, warehouses } = useInventory(), [rows, setRows] = useState([]), [pagination, setPagination] = useState({ page: 1, total: 0, totalPages: 0 })
  const [page, setPage] = useState(1), [search, setSearch] = useState(''), [status, setStatus] = useState(''), [warehouse, setWarehouse] = useState(''), [loading, setLoading] = useState(true), [error, setError] = useState(''), [version, setVersion] = useState(0)
  useEffect(() => { let active = true; setLoading(true); setError(''); const timer = setTimeout(() => api.listRequests({ page, search, status, warehouse }).then(result => { if (active) { setRows(result.data); setPagination(result.pagination) } }).catch(err => { if (active) setError(err.message) }).finally(() => { if (active) setLoading(false) }), 200); return () => { active = false; clearTimeout(timer) } }, [page, search, status, warehouse, version])
  return <><PageHeader eyebrow="Procurement" title="Purchase Requests" subtitle="Request equipment, review the need, and approve before purchasing." actions={can(user, 'purchase_requests.CREATE') && <Link className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white" to="/procurement/purchase-requests/new">Create request</Link>}/><FilterBar onReset={() => { setSearch(''); setStatus(''); setWarehouse(''); setPage(1) }}><SearchInput value={search} onChange={value => { setSearch(value); setPage(1) }} placeholder="Search request or department..."/><Select aria-label="Request status" value={status} onChange={value => { setStatus(value); setPage(1) }} options={['DRAFT','SUBMITTED','APPROVED','REJECTED','CONVERTED','CANCELLED'].map(value=>({value,label:label(value)}))} placeholder="All statuses"/><Select aria-label="Request warehouse" value={warehouse} onChange={value=>{setWarehouse(value);setPage(1)}} options={warehouses.map(row=>({value:row.id,label:row.name}))} placeholder="All accessible warehouses"/></FilterBar>{loading ? <LoadingSkeleton rows={5}/> : error ? <Card><EmptyState title="Requests unavailable" description={error} action={<Button onClick={()=>setVersion(value=>value+1)}>Retry</Button>}/></Card> : <ServerTable rows={rows} pagination={pagination} onPage={setPage} emptyTitle="No purchase requests" emptyDescription="Create a request for catalog products or describe equipment that has not been cataloged." columns={[{key:'prNumber',label:'Request',render:row=><Link className="font-semibold text-brand-600" to={`/procurement/purchase-requests/${row.id}`}>{row.prNumber}</Link>},{key:'department',label:'Department'},{key:'warehouse',label:'Warehouse',render:row=>row.warehouse.name},{key:'requestedBy',label:'Requested by',render:row=>`${row.requestedBy.firstName} ${row.requestedBy.lastName}`},{key:'requiredDate',label:'Required',render:row=>shortDate(row.requiredDate)},{key:'items',label:'Items',render:row=>row.items.length},{key:'status',label:'Status',render:row=><Badge>{label(row.status)}</Badge>}]}/>}</>
}

export function PurchaseRequestForm() {
  const { id } = useParams(), navigate = useNavigate(), { products, warehouses, user, notify } = useInventory()
  const [form, setForm] = useState({ department: '', warehouseId: user?.defaultWarehouseId || '', requiredDate: '', justification: '', items: [newLine()] }), [loading, setLoading] = useState(Boolean(id)), [error, setError] = useState(''), [pending, setPending] = useState(false), [version, setVersion] = useState(0)
  useEffect(() => { if (!id) return; let active=true;setLoading(true);setError('');api.getRequest(id).then(result=>{if(active){if(result.data.status!=='DRAFT')throw Error('Only draft requests can be edited.');const row=result.data;setForm({expectedUpdatedAt:row.updatedAt,department:row.department,warehouseId:row.warehouseId,requiredDate:dateInput(row.requiredDate),justification:row.justification,items:row.items.map(item=>({...item,productId:item.productId||'',estimatedUnitCost:Number(item.estimatedUnitCost),notes:item.notes||''}))})}}).catch(err=>{if(active)setError(err.message)}).finally(()=>{if(active)setLoading(false)});return()=>{active=false} },[id,version])
  const set=(key,value)=>setForm(previous=>({...previous,[key]:value})), line=(index,key,value)=>setForm(previous=>({...previous,items:previous.items.map((item,i)=>i===index?{...item,[key]:value}:item)}))
  async function submit(event){event.preventDefault();setPending(true);setError('');try{const result=await api.saveRequest(id,{...form,requiredDate:form.requiredDate||null,items:form.items.map(item=>({productId:item.productId||null,description:item.description,quantity:Number(item.quantity),estimatedUnitCost:Number(item.estimatedUnitCost),notes:item.notes}))});notify(id?'Purchase request saved.':'Purchase request created.');navigate(`/procurement/purchase-requests/${result.data.id}`)}catch(err){setError(err.message)}finally{setPending(false)}}
  if(loading)return <LoadingSkeleton rows={5}/>
  if(id&&error&&!form.department)return <Card><EmptyState title="Request unavailable" description={error} action={<Button onClick={()=>setVersion(value=>value+1)}>Retry</Button>}/></Card>
  return <><PageHeader eyebrow="Procurement" title={id?'Edit Purchase Request':'Create Purchase Request'} subtitle="Enter the business need and estimated cost. The request does not change stock."/><form className="space-y-5" onSubmit={submit}><fieldset disabled={pending} className="space-y-5"><Card className="grid gap-5 p-5 sm:grid-cols-3"><Field label="Department" required><input aria-label="Request department" required maxLength={100} className="field" value={form.department} onChange={event=>set('department',event.target.value)}/></Field><Field label="Warehouse" required><Select aria-label="Request destination warehouse" required value={form.warehouseId} onChange={value=>set('warehouseId',value)} options={warehouses.map(row=>({value:row.id,label:row.name}))} placeholder="Select warehouse"/></Field><Field label="Required date"><input aria-label="Request required date" type="date" className="field" value={form.requiredDate} onChange={event=>set('requiredDate',event.target.value)}/></Field><Field label="Justification" required className="sm:col-span-3"><textarea aria-label="Request justification" required minLength={5} maxLength={4000} rows={3} className="field" value={form.justification} onChange={event=>set('justification',event.target.value)}/></Field></Card><Card className="p-5"><h2 className="mb-4 font-semibold">Requested items</h2><div className="space-y-4">{form.items.map((item,index)=><div key={index} className="grid gap-4 rounded-xl border divider p-4 sm:grid-cols-2 lg:grid-cols-4"><Field label={`Item ${index+1} · Catalog product`}><Select aria-label={`Item ${index+1} product`} value={item.productId} onChange={value=>{const product=products.find(row=>row.id===value);setForm(previous=>({...previous,items:previous.items.map((row,i)=>i===index?{...row,productId:value,description:product?.name||row.description}:row)}))}} options={products.filter(row=>!row.inactive).map(row=>({value:row.id,label:`${row.sku} · ${row.name}`}))} placeholder="Free-text requested item"/></Field><Field label="Description" required={!item.productId}><input aria-label={`Item ${index+1} description`} required={!item.productId} className="field" maxLength={500} value={item.description} onChange={event=>line(index,'description',event.target.value)}/></Field><Field label="Quantity" required><input aria-label={`Item ${index+1} quantity`} required type="number" min={1} max={1000000} step={1} className="field" value={item.quantity} onChange={event=>line(index,'quantity',event.target.value)}/></Field><Field label="Estimated unit cost"><input aria-label={`Item ${index+1} estimated cost`} type="number" min={0} step="0.01" className="field" value={item.estimatedUnitCost} onChange={event=>line(index,'estimatedUnitCost',event.target.value)}/></Field><Field label="Item notes" className="sm:col-span-2 lg:col-span-3"><input aria-label={`Item ${index+1} notes`} maxLength={4000} className="field" value={item.notes} onChange={event=>line(index,'notes',event.target.value)}/></Field><Button type="button" aria-label={`Remove item ${index+1}`} icon={Trash2} variant="secondary" disabled={form.items.length===1} onClick={()=>set('items',form.items.filter((_,i)=>i!==index))}>Remove</Button></div>)}</div><Button type="button" icon={Plus} className="mt-4" variant="secondary" disabled={form.items.length>=100} onClick={()=>set('items',[...form.items,newLine()])}>Add item</Button></Card></fieldset>{error&&<p role="alert" className="text-sm text-rose-600">{error}</p>}<div className="flex justify-end gap-3"><Button type="button" variant="secondary" disabled={pending} onClick={()=>navigate(id?`/procurement/purchase-requests/${id}`:'/procurement/purchase-requests')}>Cancel</Button><Button loading={pending} type="submit">Save draft request</Button></div></form></>
}

function ConversionDialog({ record, onClose, onConverted }) {
  const { suppliers, products }=useInventory(), [form,setForm]=useState({supplierId:'',expectedDelivery:record.requiredDate?dateInput(record.requiredDate):'',tax:0,shipping:0,notes:'',items:record.items.map(item=>({purchaseRequestItemId:item.id,productId:item.productId||'',unitCost:Number(item.estimatedUnitCost)}))}),[pending,setPending]=useState(false),[error,setError]=useState('')
  const set=(key,value)=>setForm(previous=>({...previous,[key]:value})), line=(index,key,value)=>setForm(previous=>({...previous,items:previous.items.map((item,i)=>i===index?{...item,[key]:value}:item)}))
  async function submit(event){event.preventDefault();setPending(true);setError('');try{const result=await api.requestAction(record.id,'convert',{...form,expectedUpdatedAt:record.updatedAt,expectedDelivery:form.expectedDelivery||null,tax:Number(form.tax),shipping:Number(form.shipping),items:form.items.map(item=>({...item,unitCost:Number(item.unitCost)}))});await onConverted(result.data)}catch(err){setError(err.message)}finally{setPending(false)}}
  return <Modal open onOpenChange={value=>!value&&!pending&&onClose()} title="Create draft purchase order" description={`Convert ${record.prNumber}. Approval and receiving remain separate actions.`} width="max-w-3xl"><form onSubmit={submit} className="space-y-4"><fieldset disabled={pending} className="space-y-4"><div className="grid gap-4 sm:grid-cols-2"><Field label="Supplier" required><Select aria-label="Conversion supplier" required value={form.supplierId} onChange={value=>set('supplierId',value)} options={suppliers.filter(row=>row.status==='Active').map(row=>({value:row.id,label:row.name}))} placeholder="Select supplier"/></Field><Field label="Expected delivery"><input aria-label="Conversion expected delivery" type="date" className="field" value={form.expectedDelivery} onChange={event=>set('expectedDelivery',event.target.value)}/></Field></div>{record.items.map((item,index)=><div key={item.id} className="rounded-xl border divider p-4"><p className="mb-3 text-sm font-semibold">{item.description} · {item.quantity} units</p><div className="grid gap-3 sm:grid-cols-2"><Field label="Catalog product" required><Select aria-label={`Conversion item ${index+1} product`} required disabled={Boolean(item.productId)} value={form.items[index].productId} onChange={value=>line(index,'productId',value)} options={products.filter(product=>!product.inactive).map(product=>({value:product.id,label:`${product.sku} · ${product.name}`}))} placeholder="Map to a catalog product"/></Field><Field label="Confirmed unit cost" required><input aria-label={`Conversion item ${index+1} cost`} required type="number" min={0} step="0.01" className="field" value={form.items[index].unitCost} onChange={event=>line(index,'unitCost',event.target.value)}/></Field></div></div>)}<div className="grid gap-4 sm:grid-cols-2">{['tax','shipping'].map(key=><Field key={key} label={label(key)}><input aria-label={`Conversion ${key}`} className="field" type="number" min={0} step="0.01" value={form[key]} onChange={event=>set(key,event.target.value)}/></Field>)}</div><Field label="PO notes"><textarea aria-label="Conversion notes" maxLength={4000} className="field" value={form.notes} onChange={event=>set('notes',event.target.value)}/></Field></fieldset><p className="text-xs subtle">Free-text items must be mapped to catalog products. Quantities come from the approved request.</p>{error&&<p role="alert" className="text-sm text-rose-600">{error}</p>}<div className="flex justify-end gap-2"><Button type="button" variant="secondary" disabled={pending} onClick={onClose}>Cancel</Button><Button type="submit" loading={pending}>Create draft PO</Button></div></form></Modal>
}

export function PurchaseRequestDetail() {
  const { id }=useParams(),navigate=useNavigate(),{user,notify,refreshData}=useInventory(),[record,setRecord]=useState(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),[version,setVersion]=useState(0),[decision,setDecision]=useState(null),[notes,setNotes]=useState(''),[pending,setPending]=useState(false),[converting,setConverting]=useState(false)
  const [editingDeadline,setEditingDeadline] = useState(false)
  useEffect(()=>{let active=true;setLoading(true);setError('');api.getRequest(id).then(result=>{if(active)setRecord(result.data)}).catch(err=>{if(active)setError(err.message)}).finally(()=>{if(active)setLoading(false)});return()=>{active=false}},[id,version])
  const choose=action=>{setDecision(action);setNotes('');setError('')}
  async function act(event){event.preventDefault();setPending(true);setError('');try{const result=await api.requestAction(id,decision,{notes,expectedUpdatedAt:record.updatedAt});setRecord(result.data);setDecision(null);notify('Purchase request updated.')}catch(err){setError(err.message)}finally{setPending(false)}}
  if(loading)return <LoadingSkeleton rows={5}/>
  if(!record)return <Card><EmptyState title="Purchase request unavailable" description={error} action={<Button onClick={()=>setVersion(value=>value+1)}>Retry</Button>}/></Card>
  const editable = can(user,'purchase_requests.EDIT')
  const canSchedule = editable && ['DRAFT','SUBMITTED'].includes(record.status) && (!record.clientOrderId ||
    can(user,{ all:['procurement_projects.VIEW','procurement_projects.EDIT'] }))
  return <>
    <PageHeader eyebrow="Procurement · Purchase request" title={record.prNumber} subtitle={`${record.department} · ${record.warehouse.name}`} actions={<div className="flex flex-wrap gap-2">
      {record.status === 'DRAFT' && editable && <>
        <Button variant="secondary" onClick={()=>navigate(`/procurement/purchase-requests/${id}/edit`)}>Edit draft</Button>
        <Button onClick={()=>choose('submit')}>Submit for review</Button>
      </>}
      {record.status === 'SUBMITTED' && can(user,'purchase_requests.APPROVE') && <>
        <Button onClick={()=>choose('approve')}>Approve request</Button>
        <Button variant="danger" onClick={()=>choose('reject')}>Reject request</Button>
      </>}
      {record.status === 'APPROVED' && !record.rfqs?.length && can(user,'rfqs.CREATE') &&
        <Button variant="secondary" onClick={()=>navigate(`/procurement/rfqs/new?purchaseRequestId=${id}`)}>Create RFQ</Button>}
      {record.status === 'APPROVED' && !record.rfqs?.length && can(user,{ all:['purchase_requests.CONVERT','purchasing.CREATE'] }) &&
        <Button onClick={()=>setConverting(true)}>Convert to draft PO</Button>}
      {!record.rfqs?.length && !['CONVERTED','CANCELLED'].includes(record.status) && editable &&
        <Button variant="secondary" onClick={()=>choose('cancel')}>Cancel request</Button>}
    </div>}/>
    {error && !decision && <div className="mb-4 flex items-center gap-3">
      <p role="alert" className="text-sm text-rose-600">{error}</p>
      <Button variant="secondary" onClick={()=>setVersion(value=>value+1)}>Reload request</Button>
    </div>}
    <Card className="mb-5 p-5">
      <div className="mb-4 flex flex-wrap items-center gap-5">
        <Badge>{label(record.status)}</Badge>
        <span className="text-sm">Requested by {record.requestedBy.firstName} {record.requestedBy.lastName}</span>
        <span className="text-sm subtle">Required {shortDate(record.requiredDate)}</span>
        {(canSchedule || record.approvalDeadline) && <span className="text-sm subtle">Approval deadline {manilaStamp(record.approvalDeadline)}</span>}
        {canSchedule && <Button type="button" size="sm" variant="secondary" onClick={()=>setEditingDeadline(true)}>Edit approval deadline</Button>}
      </div>
      <h2 className="text-xs font-semibold subtle">Justification</h2>
      <p className="mt-2 whitespace-pre-wrap text-sm">{record.justification}</p>
      {record.approvalNotes && <p className="mt-4 whitespace-pre-wrap text-sm">Review notes: {record.approvalNotes}</p>}
      {record.approvedBy && <p className="mt-3 text-xs subtle">Approved by {record.approvedBy.firstName} {record.approvedBy.lastName} · {shortDate(record.approvedAt)}</p>}
      {record.rejectedBy && <p className="mt-3 text-xs subtle">Rejected by {record.rejectedBy.firstName} {record.rejectedBy.lastName} · {shortDate(record.rejectedAt)}</p>}
      {record.rfqs?.map(rfq=><div key={rfq.id} className="mt-4 text-sm">{can(user,'rfqs.VIEW')
        ? <Link className="font-semibold text-brand-600" to={`/procurement/rfqs/${rfq.id}`}>Open {rfq.rfqNumber} · {label(rfq.status)}</Link>
        : <span>Active RFQ · {label(rfq.status)}</span>}</div>)}
      {record.purchaseOrder && can(user,'purchasing.VIEW') && <Link className="mt-4 inline-block font-semibold text-brand-600"
        to={`/procurement/purchase-orders/${record.purchaseOrder.id}`}>Open {record.purchaseOrder.poNumber} · {label(record.purchaseOrder.status)}</Link>}
    </Card>
    <ServerTable rows={record.items} pagination={{page:1,total:record.items.length,totalPages:1}} onPage={()=>{}} emptyTitle="No requested items" columns={[
      {key:'description',label:'Requested item',render:item=><><strong>{item.description}</strong><p className="mt-1 text-xs subtle">{item.product?.sku ||
        (record.status === 'CONVERTED' ? 'Originally requested as free text' : 'Free-text item · catalog mapping required for PO')}</p></>},
      {key:'quantity',label:'Quantity'}, {key:'estimatedUnitCost',label:'Estimated unit cost',render:item=>peso(item.estimatedUnitCost)},
      {key:'estimate',label:'Estimated amount',render:item=>peso(Number(item.estimatedUnitCost)*item.quantity)}, {key:'notes',label:'Notes'},
    ]}/>
    <Modal open={Boolean(decision)} onOpenChange={value=>!value&&!pending&&setDecision(null)} title={`${label(decision||'review')} purchase request`} description={`Confirm this action for ${record.prNumber}.`}>
      <form onSubmit={act} className="space-y-4">
        <Field label="Review notes" required={decision === 'reject'}><textarea aria-label="Request review notes" className="field" rows={3}
          required={decision === 'reject'} minLength={decision === 'reject' ? 2 : undefined} maxLength={4000} value={notes} onChange={event=>setNotes(event.target.value)}/></Field>
        {error && <p role="alert" className="text-sm text-rose-600">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" disabled={pending} onClick={()=>setDecision(null)}>Keep request</Button>
          <Button type="submit" loading={pending}>Confirm {decision}</Button>
        </div>
      </form>
    </Modal>
    {converting && <ConversionDialog record={record} onClose={()=>setConverting(false)} onConverted={async result=>{
      await refreshData();setRecord(result.request);setConverting(false);notify(`Draft ${result.purchaseOrder.poNumber} created.`)
    }}/>}
    {editingDeadline && <ApprovalDeadlineDialog record={record} reference={record.prNumber} path={'/purchase-requests/' + id}
      fulfillmentDate={record.requiredDate} onClose={()=>setEditingDeadline(false)} onSaved={saved=>{
        setRecord(current=>({ ...current, ...saved }));setEditingDeadline(false)
      }}/>}
  </>
}
