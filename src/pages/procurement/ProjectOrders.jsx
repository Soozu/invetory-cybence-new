import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ClipboardPlus, PackageCheck, Plus } from 'lucide-react'
import AttachmentPanel from '../../components/AttachmentPanel.jsx'
import { Badge, Button, InfoGrid } from '../../components/ui.jsx'
import { useInventory } from '../../context/InventoryContext.jsx'
import { useReceiptAttempt } from '../../hooks/useReceiptAttempt.js'
import { apiRequest } from '../../lib/api.js'
import { can } from '../../lib/permissions.js'
import { stockSections } from '../../lib/workspaceSections.js'
import {
  ApprovalDeadlineDialog, ExportActions, FormDialog, FormField, Resource, Rows, Section, StateBadge, dateInput, dateValue, employeeName, idOptions,
  linkStyle, manilaDate, manilaInput, manilaStamp, manilaToday, money, projectClosed, projectEndpoint, splitSerials,
  useProjectAction, useProjectData, valueFrom, version, viewable,
} from './ProjectUi.jsx'

const placedStatuses = ['SUBMITTED','UNDER_EVALUATION','PARTIALLY_AWARDED','AWARDED']

function ResponsibleEmployee({ project, existing, value, onChange }) {
  const team = useProjectData('/options', { warehouse:project.rfq.warehouseId })
  const employees = team.data?.employees || []
  const options = existing && !employees.some(row => row.id === existing.id) ? [existing,...employees] : employees
  return <FormField label="Responsible employee" value={value} options={options.map(row => ({ value:row.id, label:employeeName(row) }))}
    placeholder={team.pending ? 'Loading employees…' : 'Unassigned'} disabled={team.pending} onChange={onChange}/>
}

function OrderDialog({ project, rows, quote, order, onClose, onSaved }) {
  const [form, setForm] = useState({
    number:order?.number || '', awardReference:order?.awardReference || '', poDate:dateValue(order?.poDate) || manilaToday(),
    deliveryDeadline:manilaInput(order?.deliveryDeadline), deliveryAddress:order?.deliveryAddress ?? project.client.address ?? '',
    assignedToId:order ? order.assignedToId || '' : project.assignedToId || '',
  })
  const [units, setUnits] = useState(() => Object.fromEntries((order?.items || []).map(line => [line.quoteItemId,line.quantity])))
  const action = useProjectAction()
  const open = rows.filter(row => row.status !== 'CANCELLED' && row.id !== order?.id)
  const lines = quote.items.map(item => {
    const recorded = open.flatMap(order => order.items).filter(line => line.quoteItemId === item.id).reduce((total,line) => total + line.quantity,0)
    return { ...item, available:item.quantity - recorded }
  })
  const input = {
    number:'Customer PO number', awardReference:'Award reference', poDate:'PO date',
    deliveryDeadline:'Delivery deadline (Manila)', deliveryAddress:'Delivery location',
  }
  const path = projectEndpoint(project.id) + '/orders' + (order ? '/' + order.id : '')
  return <FormDialog title={order ? 'Edit draft customer PO' : 'Record customer purchase order'} description={'Accepted quotation ' + quote.number}
    onClose={onClose} action={action} saveLabel={order ? 'Save draft' : 'Record customer PO'} disabled={!Object.values(units).some(value => Number(value) > 0)}
    onSubmit={() => action.perform(() => valueFrom(path, { method:order ? 'PUT' : 'POST', body:{
      ...form, ...(order && version(order)), quotationId:quote.id, deliveryDeadline:dateInput(form.deliveryDeadline), assignedToId:form.assignedToId || null,
      items:Object.entries(units).filter(([,quantity]) => Number(quantity) > 0).map(([quoteItemId,quantity]) => ({ quoteItemId, quantity:Number(quantity) })),
    } }), order ? 'Draft customer PO saved.' : 'Customer purchase order recorded.', onSaved)}>
    <div className="grid gap-3 sm:grid-cols-2">
      {Object.entries(input).map(([key,title]) => <FormField
        key={key} label={title} required type={key === 'poDate' ? 'date' : key === 'deliveryDeadline' ? 'datetime-local' : 'text'}
        multiline={key === 'deliveryAddress'} className={key === 'deliveryAddress' ? 'sm:col-span-2' : ''} value={form[key]}
        onChange={value => setForm(current => ({ ...current, [key]:value }))}/>)}
      <ResponsibleEmployee project={project} existing={order ? order.assignedTo : project.assignedTo} value={form.assignedToId}
        onChange={assignedToId => setForm(current => ({ ...current, assignedToId }))}/>
    </div>
    {lines.map(item => <div key={item.id} className="flex flex-wrap items-end justify-between gap-3 rounded-lg border divider p-3">
      <div><p className="text-sm font-semibold">{item.description}</p><p className="text-xs subtle">{item.available} units still available to award</p></div>
      <FormField label="Awarded quantity" type="number" min="0" max={item.available} disabled={item.available <= 0}
        value={units[item.id]} onChange={value => setUnits(current => ({ ...current, [item.id]:value }))}/>
    </div>)}
  </FormDialog>
}

function AssignmentDialog({ project, order, onClose, onSaved }) {
  const [assignedToId, setAssignee] = useState(order.assignedToId || '')
  const action = useProjectAction()
  return <FormDialog title="Assign responsible employee" description={'Customer PO ' + order.number} onClose={onClose}
    action={action} saveLabel="Save assignment" onSubmit={() => action.perform(
      () => valueFrom(projectEndpoint(project.id) + '/orders/' + order.id + '/assignee', {
        method:'PATCH', body:{ ...version(order), assignedToId:assignedToId || null },
      }), 'Responsible employee saved.', onSaved,
    )}>
    <ResponsibleEmployee project={project} existing={order.assignedTo} value={assignedToId} onChange={setAssignee}/>
  </FormDialog>
}

function BillingDialog({ project, order, onClose, onSaved }) {
  const [form, setForm] = useState({ billingReference:order.billingReference || '', paidAmount:order.paidAmount || '0' })
  const action = useProjectAction()
  return <FormDialog title="Record billing and payment" description={'Customer PO ' + order.number} onClose={onClose}
    action={action} saveLabel="Save billing" onSubmit={() => action.perform(
      () => valueFrom(projectEndpoint(project.id) + '/orders/' + order.id + '/billing', { method:'PATCH', body:{ ...version(order), ...form } }),
      'Billing and payment saved.', onSaved,
    )}>
    <FormField label="Billing statement or invoice reference" required value={form.billingReference} maxLength={120} onChange={billingReference => setForm(current => ({ ...current,billingReference }))}/>
    <FormField label="Total amount paid (PHP)" required value={form.paidAmount} type="number" min="0" step="0.01" max={order.total} onChange={paidAmount => setForm(current => ({ ...current,paidAmount }))}/>
  </FormDialog>
}

export function ProjectCustomerOrders({ project, revision, refresh }) {
  const path = projectEndpoint(project.id)
  const { user, refreshData } = useInventory()
  const orders = useProjectData(path + '/orders', {}, revision)
  const quotes = useProjectData(path + '/quotations', {}, revision)
  const [editing, setEditing] = useState(null)
  const [assigning, setAssigning] = useState(null)
  const [decision, setDecision] = useState(null)
  const [billing, setBilling] = useState(null)
  const action = useProjectAction()
  const accepted = quotes.data?.find(row => row.status === 'ACCEPTED')
  const canEdit = viewable(user,'EDIT') && !projectClosed(project.status)
  return <Resource state={orders}>{rows => <>
    <Section title="Customer purchase orders" action={placedStatuses.includes(project.status) && canEdit && <Button icon={Plus} type="button"
      disabled={!accepted} onClick={() => setEditing({})}>Record customer PO</Button>}>
      {!rows.length && <p className="text-sm subtle">Record an accepted quotation before adding a customer award.</p>}
      <div className="space-y-3">{rows.map(order => {
        const count = order.items.reduce((sum,item) => sum + item.quantity,0)
        const delivered = order.items.reduce((sum,item) => sum + item.deliveredQuantity,0)
        return <details key={order.id} className="rounded-lg border divider">
          <summary className="flex cursor-pointer flex-wrap items-center gap-3 p-3 text-sm font-semibold">
            {order.number}<StateBadge status={order.status}/>{delivered > 0 && delivered < count && <Badge tone="Partial">Partially delivered</Badge>}
            <span className="ml-auto text-xs subtle">{delivered}/{count} delivered</span><span>{money(order.total)}</span>
          </summary>
          <div className="space-y-4 border-t divider p-3">
            <InfoGrid items={[
              ['Award reference',order.awardReference], ['PO date',manilaDate(order.poDate)], ['Delivery deadline',manilaStamp(order.deliveryDeadline)],
              ['Delivery location',order.deliveryAddress], ['Approval',order.approvedBy && employeeName(order.approvedBy)],
              ['Responsible employee',employeeName(order.assignedTo)],
              ...(viewable(user,'ACCOUNTING') ? [
                ['Billing statement',order.billingDocumentId ? <Link className={linkStyle} to={'/documents/' + order.billingDocumentId}>{order.billingReference}</Link> : order.billingReference],
                ['Paid',money(order.paidAmount)], ['Outstanding',money(order.outstanding)],
              ] : []),
            ]}/>
            <Rows rows={order.items} columns={[
              { key:'item', label:'Awarded item', render:item => item.quoteItem.description },
              { key:'quantity', label:'Awarded quantity' }, { key:'deliveredQuantity', label:'Delivered quantity' },
              { key:'total', label:'Award amount', render:item => money(item.total) },
            ]}/>
            <div className="flex flex-wrap gap-2">
              {canEdit && order.status === 'DRAFT' && <Button type="button" size="sm" variant="secondary" disabled={!accepted}
                onClick={() => setEditing({ order })}>Edit draft</Button>}
              {canEdit && order.status === 'APPROVED' && <Button type="button" size="sm" variant="secondary" onClick={() => setAssigning(order)}>Assign employee</Button>}
              {viewable(user,'APPROVE_ORDER') && !projectClosed(project.status) && ['DRAFT','APPROVED'].includes(order.status) && <>
                {order.status === 'DRAFT' && <Button type="button" size="sm" onClick={() => setDecision({ order,command:'approve',title:'Verify and approve PO' })}>Verify and approve PO</Button>}
                {order.status === 'APPROVED' && <Button type="button" size="sm" disabled={count !== delivered} onClick={() => setDecision({ order,command:'complete',title:'Complete client PO' })}>Complete client PO</Button>}
                <Button type="button" size="sm" variant="secondary" disabled={delivered > 0}
                  onClick={() => setDecision({ order,command:'cancel',title:'Cancel client PO' })}>Cancel client PO</Button>
              </>}
              {viewable(user,'ACCOUNTING') && ['APPROVED','COMPLETED'].includes(order.status) && <Button size="sm" type="button" variant="secondary" onClick={() => setBilling(order)}>Billing and payment</Button>}
            </div>
            <AttachmentPanel entityType="ClientOrder" entityId={order.id}/>
          </div>
        </details>
      })}</div>
    </Section>
    {editing && accepted && <OrderDialog project={project} rows={rows} quote={accepted} order={editing.order}
      onClose={() => setEditing(null)} onSaved={() => { setEditing(null); refresh() }}/>}
    {assigning && <AssignmentDialog project={project} order={assigning} onClose={() => setAssigning(null)}
      onSaved={() => { setAssigning(null); refresh() }}/>}
    {decision && <FormDialog title={decision.title} description={decision.command === 'cancel'
      ? 'Any unissued reservations and open delivery schedules for this order will be cancelled.' : 'Customer PO ' + decision.order.number}
      onClose={() => setDecision(null)} action={action} saveLabel={decision.title} onSubmit={() => action.perform(
        () => valueFrom(path + '/orders/' + decision.order.id + '/status', { method:'POST', body:{ ...version(decision.order), action:decision.command } }),
        'Customer purchase order updated.', () => { setDecision(null); refresh(); if (decision.command === 'cancel') void refreshData() },
      )}/>}
    {billing && <BillingDialog project={project} order={billing} onClose={() => setBilling(null)} onSaved={() => { setBilling(null); refresh() }}/>}
  </>}</Resource>
}

function ReserveDialog({ order, rows, onClose, onSubmit }) {
  const [input, setInput] = useState({})
  const action = useProjectAction()
  const selected = Object.entries(input).filter(([,line]) => Number(line.quantity) > 0)
  const change = (id,key,value) => setInput(current => ({ ...current, [id]:{ ...current[id], [key]:value } }))
  return <FormDialog title="Reserve available inventory" description={'Set aside stock for ' + order.number + '. Physical stock changes when the delivery is recorded.'}
    onClose={onClose} action={action} saveLabel="Reserve stock" disabled={!selected.length} onSubmit={() => onSubmit(action, selected.map(([orderItemId,line]) => ({
      orderItemId, quantity:Number(line.quantity), serialNumbers:splitSerials(line.serialNumbers || ''),
    })))}>
    {rows.filter(row => row.canReserve > 0).map(line => <div key={line.orderItemId} className="grid gap-3 rounded-lg border divider p-3 sm:grid-cols-2">
      <p className="self-center text-sm font-semibold">{line.description} · {line.canReserve} reservable</p>
      <FormField label="Reserve quantity" type="number" min="0" max={line.canReserve} value={input[line.orderItemId]?.quantity} onChange={value => change(line.orderItemId,'quantity',value)}/>
      {line.product?.trackSerialNumbers && <FormField className="sm:col-span-2" label="Specific serials, one per line" multiline
        placeholder="Leave blank to assign available serials" value={input[line.orderItemId]?.serialNumbers}
        onChange={value => change(line.orderItemId,'serialNumbers',value)}/>}
    </div>)}
  </FormDialog>
}

function ShortageDialog({ rows, onClose, submit }) {
  const [selected, setSelected] = useState(() => rows.filter(row => row.shortage).map(row => row.orderItemId))
  const [reason, setReason] = useState('Purchase stock for the uncovered client order quantities.')
  const [due, setDue] = useState('')
  const [approval, setApproval] = useState('')
  const action = useProjectAction()
  return <FormDialog title="Create shortage purchase requests" description="Each selected supplier receives its own internal request for approval."
    onClose={onClose} action={action} saveLabel="Create purchase requests" disabled={!selected.length}
    onSubmit={() => submit(action, { orderItemIds:selected, justification:reason, requiredDate:dateInput(due), approvalDeadline:dateInput(approval) })}>
    {rows.filter(row => row.shortage).map(row => <label className="flex items-center gap-2 rounded-lg border divider p-3 text-sm" key={row.orderItemId}>
      <input type="checkbox" checked={selected.includes(row.orderItemId)} onChange={event => setSelected(current => event.target.checked
        ? [...current,row.orderItemId] : current.filter(id => id !== row.orderItemId))}/>{row.description} · {row.shortage} units short
    </label>)}
    <div className="grid gap-3 sm:grid-cols-2">
      <FormField label="Required date (Manila)" type="datetime-local" value={due} onChange={setDue}/>
      <FormField label="Purchase request approval deadline (Manila)" type="datetime-local" value={approval} max={due || undefined} onChange={setApproval}/>
    </div>
    <FormField label="Justification" multiline value={reason} onChange={setReason} required minLength={5} maxLength={4000}/>
  </FormDialog>
}

export function ProjectInventory({ project, revision, refresh }) {
  const { user, refreshData } = useInventory()
  const path = projectEndpoint(project.id)
  const orders = useProjectData(path + '/orders', {}, revision)
  const [selected, setSelected] = useState('')
  const [dialog, setDialog] = useState(null)
  const action = useProjectAction()
  const approved = orders.data?.filter(row => ['APPROVED','COMPLETED'].includes(row.status)) || []
  const order = approved.find(row => row.id === selected) || approved[0]
  const base = order && path + '/orders/' + order.id
  const plan = useProjectData(base && base + '/inventory', {}, revision)
  const done = () => { setDialog(null); refresh(); void refreshData() }
  return <Resource state={orders}>{() => <div className="space-y-4">
    <Section title="Project inventory">
      {order ? <div className="max-w-md"><FormField label="Customer purchase order" value={order.id} options={idOptions(approved,'number')} onChange={setSelected}/></div> :
        <p className="text-sm subtle">Approve a customer PO to check availability and reserve stock.</p>}
    </Section>
    {order && <Resource state={plan}>{data => <>
      <Section title="Availability and shortages" action={order.status === 'APPROVED' && <div className="flex flex-wrap gap-2">
        {viewable(user,'RESERVE') && <Button type="button" icon={PackageCheck} disabled={!data.rows.some(row => row.canReserve > 0)} onClick={() => setDialog({ kind:'reserve' })}>Reserve stock</Button>}
        {viewable(user,'EDIT') && can(user,'purchase_requests.CREATE') && <Button type="button" variant="secondary" icon={ClipboardPlus}
          disabled={!data.rows.some(row => row.shortage > 0)} onClick={() => setDialog({ kind:'shortages' })}>Create shortage requests</Button>}
      </div>}>
        <Rows rows={data.rows} rowKey="orderItemId" columns={[
          { key:'description', label:'Awarded item' },{ key:'physical', label:'Physical' },{ key:'reserved', label:'Reserved' },
          { key:'available', label:'Available' },{ key:'projectReserved', label:'Held for PO' },{ key:'required', label:'Required' },
          { key:'delivered', label:'Delivered' },{ key:'incoming', label:'Incoming' },{ key:'requested', label:'On purchase requests' },
          { key:'shortage', label:'Shortage', render:row => row.shortage ? <Badge tone="Low Stock">{row.shortage}</Badge> : row.product ? '0' : 'Service' },
        ]}/>
        {data.rows.some(row => row.serialNumbers.length > 0) && <div className="mt-3 text-sm"><h3 className="font-semibold">Reserved serial numbers</h3>
          {data.rows.filter(row => row.serialNumbers.length).map(row => <p className="mt-1 break-words text-xs subtle" key={row.orderItemId}>{row.description} · {row.serialNumbers.join(', ')}</p>)}
        </div>}
      </Section>
      {data.reservations.length > 0 && <Section title="Active reservations">
        <ul className="divide-y divide-[var(--border)]">{data.reservations.map(row => <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
          {can(user,'reservations.VIEW') ? <Link className={linkStyle} to={'/inventory/reservations/' + row.id}>{row.reservationNumber}</Link> : row.reservationNumber}
          {viewable(user,'RESERVE') && <Button type="button" size="sm" variant="secondary" onClick={() => setDialog({ kind:'release',row })}>Release remaining hold</Button>}
        </li>)}</ul>
      </Section>}
      {dialog?.kind === 'reserve' && <ReserveDialog order={order} rows={data.rows} onClose={() => setDialog(null)} onSubmit={(action,items) => action.perform(
        () => valueFrom(base + '/reservations', { method:'POST', body:{ items } }), 'Inventory reserved.', done,
      )}/>}
      {dialog?.kind === 'shortages' && <ShortageDialog rows={data.rows} onClose={() => setDialog(null)} submit={(action,body) => action.perform(
        () => valueFrom(base + '/shortages', { method:'POST', body }), 'Shortage purchase requests created.', done,
      )}/>}
      {dialog?.kind === 'release' && <FormDialog title="Release the remaining hold" description={'Reservation ' + dialog.row.reservationNumber}
        onClose={() => setDialog(null)} action={action} saveLabel="Release stock" onSubmit={() => action.perform(
          () => valueFrom(base + '/reservations/' + dialog.row.id + '/release', { method:'POST' }), 'Reservation released.', done,
        )}/>}
    </>}</Resource>}
  </div>}</Resource>
}

function RequestDialog({ selection, onClose, onSaved }) {
  const { row, command, title } = selection
  const [notes, setNotes] = useState('')
  const [fields, setFields] = useState({ expectedDelivery:'', approvalDeadline:'', tax:'0', shipping:'0', paymentTerms:'', warrantyRequirements:'' })
  const [costs, setCosts] = useState(() => Object.fromEntries(row.items.map(item => [item.id,item.estimatedUnitCost ?? ''])))
  const action = useProjectAction()
  const convert = command === 'convert'
  async function save() {
    const body = { ...version(row), notes }
    if (convert) Object.assign(body, fields, { expectedDelivery:dateInput(fields.expectedDelivery), supplierId:row.preferredSupplier.id,
      approvalDeadline:dateInput(fields.approvalDeadline),
      tax:Number(fields.tax), shipping:Number(fields.shipping),
      items:row.items.map(item => ({ purchaseRequestItemId:item.id, productId:item.productId, unitCost:Number(costs[item.id]) })) })
    await action.perform(() => apiRequest('/purchase-requests/' + row.id + '/' + command, { method:'POST', body }), 'Purchase request updated.', onSaved)
  }
  return <FormDialog title={title} description={row.prNumber + (convert ? ' · ' + row.preferredSupplier.companyName : '')}
    onClose={onClose} action={action} saveLabel={title} onSubmit={save}>
    {convert && <div className="grid gap-3 sm:grid-cols-2">
      {[['expectedDelivery','Expected arrival (Manila)'],['approvalDeadline','Supplier PO approval deadline (Manila)'],
        ['tax','Tax (PHP)'],['shipping','Shipping (PHP)'],['paymentTerms','Payment terms'],['warrantyRequirements','Warranty requirements']]
        .map(([key,title]) => <FormField key={key} label={title} type={['expectedDelivery','approvalDeadline'].includes(key) ? 'datetime-local' : ['tax','shipping'].includes(key) ? 'number' : 'text'}
          max={key === 'approvalDeadline' ? fields.expectedDelivery || undefined : undefined}
          min={['tax','shipping'].includes(key) ? '0' : undefined} step={['tax','shipping'].includes(key) ? '0.01' : undefined}
          value={fields[key]} onChange={value => setFields(current => ({ ...current, [key]:value }))}/>)}
      {row.items.map(item => <FormField label={item.description + ' confirmed unit cost (PHP)'} type="number" min="0" step="0.01" required
        key={item.id} value={costs[item.id]} onChange={value => setCosts(current => ({ ...current, [item.id]:value }))}/>)}
    </div>}
    <FormField label={convert ? 'Order notes' : 'Decision notes'} multiline value={notes} onChange={setNotes} required={command === 'reject'} maxLength={4000}/>
  </FormDialog>
}

function ReceiveDialog({ path, order, onClose, onSaved, receipt }) {
  const [notes, setNotes] = useState('')
  const [lines, setLines] = useState({})
  const sending = useRef(false)
  const action = useProjectAction()
  const fields = [
    ['quantity','Accepted units'],['rejectedQuantity','Rejected units'],['condition','Product condition'],
    ['warrantyMonths','Warranty months'],['inspectionNotes','Inspection notes and rejection reason'],
  ]
  const change = (id,key,value) => setLines(current => ({ ...current, [id]:{ ...current[id], [key]:value } }))
  const selected = order.items.filter(item => Number(lines[item.id]?.quantity) > 0 || Number(lines[item.id]?.rejectedQuantity) > 0)
  async function post() {
    if (sending.current) return
    const items = receipt.uncertain ? undefined : selected.map(item => {
      const line = lines[item.id]
      const quantity = Number(line.quantity || 0)
      const rejectedQuantity = Number(line.rejectedQuantity || 0)
      return {
        purchaseOrderItemId:item.id, expectedReceivedQuantity:item.receivedQuantity, quantity, rejectedQuantity,
        actualQuantity:quantity + rejectedQuantity, condition:line.condition || '', inspectionNotes:line.inspectionNotes || '',
        serialNumbers:splitSerials(line.serialNumbers || ''), rejectedSerials:splitSerials(line.rejectedSerials || ''),
        ...(line.warrantyMonths !== undefined && line.warrantyMonths !== '' && { warrantyMonths:Number(line.warrantyMonths) }),
      }
    })
    sending.current = true
    try {
      await action.perform(() => receipt.post({ notes, items }, body => valueFrom(path + '/receive', { method:'POST', body })),
        'Supplier delivery inspected.', onSaved)
    } finally { sending.current = false }
  }
  return <FormDialog title="Inspect supplier delivery" description={order.poNumber + ' · Accepted units post a stock-in movement. Rejected units remain on the inspection record.'}
    onClose={onClose} action={action} saveLabel={receipt.uncertain ? 'Retry inspection' : 'Post inspection'} disabled={!receipt.uncertain && !selected.length} onSubmit={post} width="max-w-5xl">
    {receipt.uncertain && <p role="status" className="text-sm subtle">No inspection response was confirmed. Retry the same inspection to check whether it was recorded.</p>}
    <fieldset disabled={action.busy || receipt.uncertain} className="space-y-4">
    {order.items.filter(item => item.receivedQuantity < item.quantity).map(item => {
      const line = lines[item.id] || {}
      return <div key={item.id} className="rounded-lg border divider p-3">
        <p className="mb-3 text-sm font-semibold">{item.product.name} · {item.receivedQuantity}/{item.quantity} accepted</p>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {fields.map(([key,title]) => <FormField key={key} label={title}
            type={['quantity','rejectedQuantity','warrantyMonths'].includes(key) ? 'number' : 'text'} min="0"
            required={key === 'inspectionNotes' && Number(line.rejectedQuantity) > 0} multiline={key === 'inspectionNotes'}
            className={key === 'inspectionNotes' ? 'sm:col-span-2 xl:col-span-4' : ''}
            max={['quantity','rejectedQuantity'].includes(key) ? item.quantity - item.receivedQuantity : key === 'warrantyMonths' ? '1200' : undefined}
            value={line[key]} onChange={value => change(item.id,key,value)}/>)}
          {item.product.trackSerialNumbers && <>
            <FormField label="Accepted serials, one per line" multiline className="xl:col-span-2" value={line.serialNumbers} onChange={value => change(item.id,'serialNumbers',value)}/>
            <FormField label="Rejected serials, one per line" multiline className="xl:col-span-2" value={line.rejectedSerials} onChange={value => change(item.id,'rejectedSerials',value)}/>
          </>}
        </div>
      </div>
    })}
      <FormField label="Receipt notes" multiline value={notes} maxLength={4000} onChange={setNotes}/>
    </fieldset>
  </FormDialog>
}

function SupplierOrder({ path, row, revision, refresh }) {
  const { user, refreshData, notify } = useInventory()
  const [confirm, setConfirm] = useState(null)
  const [receiving, setReceiving] = useState(false)
  const [editingDeadline, setEditingDeadline] = useState(false)
  const action = useProjectAction()
  const receipt = useReceiptAttempt()
  const endpoint = path + '/' + row.id
  const detail = useProjectData(endpoint, {}, revision)
  const done = sections => {
    setReceiving(false)
    setConfirm(null)
    refresh()
    void refreshData(sections).catch(() => notify('Changes saved. Reload the workspace to refresh related views.', 'warning'))
  }
  return <Resource state={detail}>{order => <div className="space-y-3">
    <InfoGrid items={[['Supplier',order.supplier.companyName],['Expected arrival',manilaStamp(order.expectedDelivery)],
      ['Approval deadline',manilaStamp(order.approvalDeadline)],
      ['Warehouse',order.warehouse.name],['Total',money(order.total)],['Payment terms',order.paymentTerms],['Warranty requirements',order.warrantyRequirements]]}/>
    <Rows rows={order.items} columns={[
      { key:'product', label:'Product', render:item => item.product.name },{ key:'quantity', label:'Ordered' },
      { key:'receivedQuantity', label:'Accepted' },{ key:'remaining', label:'Remaining', render:item => item.quantity - item.receivedQuantity },
      ...(viewable(user,'SUPPLIER_PRICES') ? [{ key:'unitCost', label:'Unit cost', render:item => money(item.unitCost) }] : []),
    ]}/>
    <div className="flex flex-wrap gap-2">
      {['DRAFT','PENDING_APPROVAL'].includes(order.status) && can(user,'purchasing.EDIT') && viewable(user,'EDIT') &&
        <Button type="button" variant="secondary" onClick={() => setEditingDeadline(true)}>Edit approval deadline</Button>}
      {order.status === 'DRAFT' && can(user,'purchasing.CREATE') && <Button type="button" onClick={() => setConfirm({ action:'submit',title:'Submit supplier PO' })}>Submit supplier PO</Button>}
      {order.status === 'PENDING_APPROVAL' && viewable(user,'APPROVE_PURCHASE') && can(user,'purchasing.APPROVE') &&
        <Button type="button" onClick={() => setConfirm({ action:'approve',title:'Approve supplier PO' })}>Approve supplier PO</Button>}
      {order.status === 'APPROVED' && can(user,'purchasing.EDIT') && <Button type="button" onClick={() => setConfirm({ action:'order',title:'Mark ordered' })}>Mark ordered</Button>}
      {['DRAFT','PENDING_APPROVAL','APPROVED','ORDERED','PARTIAL'].includes(order.status) && can(user,'purchasing.EDIT') &&
        <Button type="button" variant="secondary" onClick={() => setConfirm({ action:'cancel',title:'Cancel supplier PO' })}>Cancel supplier PO</Button>}
      {(receipt.uncertain || ['APPROVED','ORDERED','PARTIAL'].includes(order.status)) && viewable(user,'RECEIVE') &&
        <Button type="button" icon={PackageCheck} onClick={() => setReceiving(true)}>{receipt.uncertain ? 'Resume inspection' : 'Inspect delivery'}</Button>}
    </div>
    {['APPROVED','ORDERED','PARTIAL','RECEIVED'].includes(order.status) && viewable(user,'EXPORT') && viewable(user,'SUPPLIER_PRICES') &&
      <ExportActions path={endpoint + '/export'} reference={order.poNumber} includeWord={false}/>}
    {order.receipts.map(receipt => <details key={receipt.id} className="rounded-lg border divider p-3">
      <summary className="cursor-pointer text-sm font-semibold">{receipt.receiptNumber} · {manilaStamp(receipt.receivedAt)}</summary>
      <p className="mt-2 text-xs subtle">Inspected by {employeeName(receipt.receivedBy)}</p>
      <Rows rows={receipt.items} columns={[
        { key:'product', label:'Product', render:item => order.items.find(row => row.id === item.purchaseOrderItemId)?.product.name },
        { key:'actualQuantity', label:'Actual', render:item => item.actualQuantity ?? item.quantity },{ key:'quantity', label:'Accepted' },
        { key:'rejectedQuantity', label:'Rejected' },{ key:'condition', label:'Condition' },{ key:'warrantyMonths', label:'Warranty months' },
        { key:'inspectionNotes', label:'Inspection notes' },
      ]}/>
      {receipt.serialNumbers.length > 0 && <p className="mt-2 break-words text-xs subtle">Accepted serials · {receipt.serialNumbers.map(row => row.serialNumber).join(', ')}</p>}
      {receipt.items.some(row => row.rejectedSerials?.length) && <p className="mt-2 break-words text-xs subtle">Rejected serials · {receipt.items.flatMap(row => row.rejectedSerials || []).join(', ')}</p>}
      {can(user,'supplier_returns.CREATE') && receipt.items.some(item => item.quantity > 0) &&
        <Link className={linkStyle + ' mt-2 inline-block text-sm'} to={'/procurement/supplier-returns/new?receiptId=' + receipt.id}>Start supplier return</Link>}
      <AttachmentPanel entityType="ProjectPurchaseReceipt" entityId={receipt.id}/>
    </details>)}
    {receiving && <ReceiveDialog path={endpoint} order={order} receipt={receipt} onClose={() => setReceiving(false)} onSaved={() => done(['orders', ...stockSections])}/>}
    {editingDeadline && <ApprovalDeadlineDialog record={order} reference={order.poNumber} path={'/purchase-orders/' + order.id}
      fulfillmentDate={order.expectedDelivery} onClose={() => setEditingDeadline(false)}
      onSaved={() => { setEditingDeadline(false); refresh() }}/>}
    {confirm && <FormDialog title={confirm.title} description={order.poNumber} action={action} saveLabel={confirm.title} onClose={() => setConfirm(null)}
      onSubmit={() => action.perform(() => apiRequest('/purchase-orders/' + order.id + '/' + confirm.action, { method:'POST' }), 'Supplier purchase order updated.', () => done(['orders', 'notifications']))}/>}
  </div>}</Resource>
}

export function ProjectSupplierOrders({ project, revision, refresh }) {
  const { user, refreshData } = useInventory()
  const path = projectEndpoint(project.id) + '/supplier-orders'
  const purchases = useProjectData(path, {}, revision)
  const [selection, setSelection] = useState(null)
  const [opened, setOpened] = useState(null)
  const [deadlineRequest, setDeadlineRequest] = useState(null)
  return <Resource state={purchases}>{rows => <Section title="Purchase requests and supplier orders">
    {!rows.length && <p className="text-sm subtle">Create a shortage request from Inventory after verifying a customer PO.</p>}
    <div className="space-y-3">{rows.map(row => {
      const permitted = {
        submit:row.status === 'DRAFT' && can(user,'purchase_requests.EDIT'),
        approve:row.status === 'SUBMITTED' && can(user,'purchase_requests.APPROVE') && viewable(user,'APPROVE_PURCHASE'),
        reject:row.status === 'SUBMITTED' && can(user,'purchase_requests.APPROVE') && viewable(user,'APPROVE_PURCHASE'),
        cancel:['DRAFT','SUBMITTED','APPROVED','REJECTED'].includes(row.status) && can(user,'purchase_requests.EDIT'),
        convert:row.status === 'APPROVED' && row.preferredSupplier && can(user,'purchase_requests.CONVERT') && can(user,'purchasing.CREATE') && viewable(user,'SUPPLIER_PRICES'),
      }
      const actions = { submit:'Submit for review', approve:'Approve request', reject:'Reject request', cancel:'Cancel request', convert:'Create draft supplier PO' }
      return <article className="space-y-3 rounded-lg border divider p-3" key={row.id}>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <strong>{row.prNumber}</strong><StateBadge status={row.purchaseOrder?.status === 'RECEIVED' ? 'COMPLETED' : row.status}/>
          <span className="subtle">{row.clientOrder.number} · {row.preferredSupplier?.companyName}</span>
          {row.purchaseOrder && <Button type="button" size="sm" variant="secondary" className="ml-auto" aria-expanded={opened === row.id}
            onClick={() => setOpened(opened === row.id ? null : row.id)}>{row.purchaseOrder.poNumber} · {opened === row.id ? 'Close' : 'Open'}</Button>}
        </div>
        <p className="text-xs subtle">{row.items.map(item => item.quantity + ' × ' + item.description).join(' · ')}</p>
        {row.approvalDeadline && <p className="text-xs subtle">Approval due {manilaStamp(row.approvalDeadline)}</p>}
        <div className="flex flex-wrap gap-2">
          {Object.keys(actions).filter(command => permitted[command]).map(command => <Button type="button" key={command}
            variant={['reject','cancel'].includes(command) ? 'secondary' : 'primary'} size="sm" onClick={() => setSelection({ row,command,title:actions[command] })}>{actions[command]}</Button>)}
          {['DRAFT','SUBMITTED'].includes(row.status) && can(user,'purchase_requests.EDIT') && viewable(user,'EDIT') &&
            <Button type="button" variant="secondary" size="sm" onClick={() => setDeadlineRequest(row)}>Edit approval deadline</Button>}
        </div>
        {row.purchaseOrder && opened === row.id && <SupplierOrder path={path} row={row.purchaseOrder} revision={revision} refresh={refresh}/>}
      </article>
    })}</div>
    {selection && <RequestDialog selection={selection} onClose={() => setSelection(null)}
      onSaved={() => { setSelection(null); refresh(); void refreshData() }}/>}
    {deadlineRequest && <ApprovalDeadlineDialog record={deadlineRequest} reference={deadlineRequest.prNumber} path={'/purchase-requests/' + deadlineRequest.id}
      fulfillmentDate={deadlineRequest.requiredDate} onClose={() => setDeadlineRequest(null)}
      onSaved={() => { setDeadlineRequest(null); refresh() }}/>}
  </Section>}</Resource>
}
