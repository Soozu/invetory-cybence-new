import { useState } from 'react'
import { Plus, Truck } from 'lucide-react'
import AttachmentPanel from '../../components/AttachmentPanel.jsx'
import { Button, InfoGrid } from '../../components/ui.jsx'
import { useInventory } from '../../context/InventoryContext.jsx'
import {
  ExportActions, FormDialog, FormField, Resource, Rows, Section, StateBadge, dateInput, dateValue, employeeName, labelsFor,
  manilaDate, manilaStamp, manilaToday, money, projectClosed, projectEndpoint, splitSerials, useProjectAction, useProjectData,
  valueFrom, version, viewable,
} from './ProjectUi.jsx'

const openDeliveryStatuses = ['PENDING','PREPARING_ITEMS','READY_FOR_DELIVERY','OUT_FOR_DELIVERY']
const transitions = {
  PENDING:['prepare','Start preparation'],
  PREPARING_ITEMS:['ready','Mark ready'],
  READY_FOR_DELIVERY:['dispatch','Dispatch delivery'],
  OUT_FOR_DELIVERY:['deliver','Record delivery'],
  DELIVERED:['accept','Record client acceptance'],
  ACCEPTED:['complete','Complete delivery'],
}

function DeliveryDialog({ project, orders, deliveries, onClose, onSaved }) {
  const [orderId, setOrderId] = useState(orders[0]?.id || '')
  const order = orders.find(row => row.id === orderId)
  const [form, setForm] = useState({ scheduledAt:'', address:order?.deliveryAddress || '', assignedToId:'', notes:'' })
  const [quantities, setQuantities] = useState({})
  const action = useProjectAction()
  const options = useProjectData('/options', { warehouse:project.rfq.warehouseId })
  const change = (key,value) => setForm(current => ({ ...current, [key]:value }))
  function selectOrder(id) {
    setOrderId(id); setQuantities({})
    change('address',orders.find(row => row.id === id)?.deliveryAddress || '')
  }
  async function save() {
    const items = Object.entries(quantities).filter(([,quantity]) => Number(quantity) > 0)
      .map(([orderItemId,quantity]) => ({ orderItemId, quantity:Number(quantity) }))
    await action.perform(() => valueFrom(projectEndpoint(project.id) + '/orders/' + order.id + '/deliveries', { method:'POST', body:{
      ...form, assignedToId:form.assignedToId || null, scheduledAt:dateInput(form.scheduledAt), items,
    } }), 'Delivery scheduled.', onSaved)
  }
  const scheduled = deliveries.filter(row => row.clientOrderId === orderId && openDeliveryStatuses.includes(row.status)).flatMap(row => row.items)
  return <FormDialog title="Schedule customer delivery" onClose={onClose} action={action}
    saveLabel="Schedule delivery" disabled={!order || !Object.values(quantities).some(value => Number(value) > 0)} onSubmit={save}>
    <div className="grid gap-3 sm:grid-cols-2">
      <FormField label="Customer PO" required value={orderId} options={orders.map(row => ({ value:row.id, label:row.number }))} onChange={selectOrder}/>
      <FormField label="Schedule (Manila)" type="datetime-local" required value={form.scheduledAt} onChange={value => change('scheduledAt',value)}/>
      <FormField label="Delivery personnel" value={form.assignedToId} options={(options.data?.employees || []).map(row => ({ value:row.id, label:employeeName(row) }))}
        placeholder="Unassigned" onChange={value => change('assignedToId',value)}/>
      <FormField label="Delivery location" required multiline value={form.address} onChange={value => change('address',value)}/>
    </div>
    {(order?.items || []).map(item => {
      const held = scheduled.filter(line => line.clientOrderItemId === item.id).reduce((sum,line) => sum + line.quantity,0)
      const available = item.quantity - item.deliveredQuantity - held
      return <div key={item.id} className="flex flex-wrap items-end justify-between gap-2 rounded-lg border divider p-3">
        <div><p className="text-sm font-semibold">{item.quoteItem.description}</p><p className="text-xs subtle">{available} units unscheduled</p></div>
        <FormField label="Delivery quantity" type="number" min="0" max={available} value={quantities[item.id]} disabled={!available}
          onChange={value => setQuantities(current => ({ ...current,[item.id]:value }))}/>
      </div>
    })}
    <FormField label="Delivery remarks" multiline value={form.notes} maxLength={4000} onChange={value => change('notes',value)}/>
  </FormDialog>
}

function DeliveryDecision({ project, selection, onClose, onSaved }) {
  const { action:command, title, row } = selection
  const [receivedBy, setReceivedBy] = useState(row.receivedBy || '')
  const [notes, setNotes] = useState(row.notes || '')
  const [serials, setSerials] = useState({})
  const action = useProjectAction()
  const doingDelivery = command === 'deliver'
  return <FormDialog title={title} description={doingDelivery ? 'Confirm the delivered units and receiving contact. Posting issues the allocated stock.' : row.number}
    onClose={onClose} action={action} saveLabel={title} onSubmit={() => action.perform(
      () => valueFrom(projectEndpoint(project.id) + '/deliveries/' + row.id + '/status', { method:'POST', body:{
        ...version(row), action:command, receivedBy:receivedBy || null, notes,
        ...(doingDelivery && { serials:Object.fromEntries(Object.entries(serials).map(([id,values]) => [id,splitSerials(values)])) }),
      } }), 'Delivery status updated.', onSaved,
    )}>
    {doingDelivery && <>
      <FormField label="Client receiving personnel" required value={receivedBy} onChange={setReceivedBy} maxLength={191}/>
      {row.items.filter(item => item.orderItem.quoteItem.rfqItem.product?.trackSerialNumbers).map(item => <FormField key={item.id}
        label={item.orderItem.quoteItem.description + ' delivered serials'} value={serials[item.id]} multiline
        placeholder="Enter one per line or leave blank to use the reserved serials"
        onChange={value => setSerials(current => ({ ...current, [item.id]:value }))}/>)}
    </>}
    <FormField label="Remarks" multiline value={notes} onChange={setNotes} maxLength={4000}/>
  </FormDialog>
}

export function ProjectDeliveries({ project, revision, refresh }) {
  const { user, refreshData } = useInventory()
  const scope = projectEndpoint(project.id)
  const deliveries = useProjectData(scope + '/deliveries', {}, revision)
  const orders = useProjectData(scope + '/orders', {}, revision)
  const [adding, setAdding] = useState(false)
  const [decision, setDecision] = useState(null)
  const canDispatch = viewable(user,'DELIVER') && !projectClosed(project.status)
  const openOrders = orders.data?.filter(row => row.status === 'APPROVED' && row.items.some(item => item.quantity > item.deliveredQuantity)) || []
  return <Resource state={deliveries}>{rows => <div className="space-y-4">
    <Section title="Client deliveries" action={canDispatch && <Button type="button" icon={Truck} disabled={!openOrders.length} onClick={() => setAdding(true)}>Schedule delivery</Button>}>
      {!rows.length && <p className="text-sm subtle">Schedule deliveries against an approved customer purchase order.</p>}
      <div className="space-y-3">{rows.map(row => {
        const transition = transitions[row.status]
        return <details key={row.id} className="rounded-lg border divider">
          <summary className="flex cursor-pointer flex-wrap items-center gap-3 p-3 text-sm font-semibold">
            {row.number}<StateBadge status={row.status}/><span className="text-xs subtle">{row.order.number} · {manilaStamp(row.scheduledAt)}</span>
          </summary>
          <div className="space-y-4 border-t divider p-3">
            <InfoGrid items={[
              ['Delivery location',row.address], ['Delivery personnel',employeeName(row.assignedTo)], ['Client receiving personnel',row.receivedBy],
              ['Schedule',manilaStamp(row.scheduledAt)], ['Confirmed',manilaStamp(row.confirmedAt)], ['Remarks',row.notes],
            ]}/>
            <Rows rows={row.items} columns={[
              { key:'item', label:'Delivery item', render:item => item.orderItem.quoteItem.description },
              { key:'quantity', label:'Quantity' },
              { key:'serials', label:'Confirmed serials', render:item => item.serialNumbers?.join(', ') || '—' },
            ]}/>
            {viewable(user,'EXPORT') && row.status !== 'CANCELLED' && <ExportActions path={scope + '/deliveries/' + row.id + '/export'} reference={row.number} includeWord={false}/>}
            {canDispatch && <div className="flex flex-wrap gap-2">
              {transition && <Button type="button" size="sm" onClick={() => setDecision({ row,action:transition[0],title:transition[1] })}>{transition[1]}</Button>}
              {openDeliveryStatuses.includes(row.status) && <Button type="button" size="sm" variant="secondary" onClick={() => setDecision({ row,action:'cancel',title:'Cancel delivery' })}>Cancel delivery</Button>}
            </div>}
            <AttachmentPanel entityType="ClientDelivery" entityId={row.id}/>
          </div>
        </details>
      })}</div>
    </Section>
    {adding && <DeliveryDialog project={project} orders={openOrders} deliveries={rows} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); refresh() }}/>}
    {decision && <DeliveryDecision project={project} selection={decision} onClose={() => setDecision(null)}
      onSaved={() => { if (decision.action === 'deliver') void refreshData(); setDecision(null); refresh() }}/>}
  </div>}</Resource>
}

const expenseCategories = ['ACQUISITION','SHIPPING','TRANSPORTATION','INSTALLATION','LABOR','MEALS','OTHER']

function ExpenseDialog({ project, expense, onClose, onSaved }) {
  const [form, setForm] = useState({ category:expense?.category || '', occurredOn:dateValue(expense?.occurredOn) || manilaToday(),
    amount:expense?.amount || '', description:expense?.description || '', settled:expense?.settled || false })
  const action = useProjectAction()
  const change = (key,value) => setForm(current => ({ ...current,[key]:value }))
  return <FormDialog title={expense ? 'Edit expense' : 'Record project expense'} description="Use acquisition expenses for costs outside linked supplier receipts."
    onClose={onClose} action={action} saveLabel="Save expense" onSubmit={() => action.perform(
      () => valueFrom(projectEndpoint(project.id) + '/expenses' + (expense ? '/' + expense.id : ''), { method:expense ? 'PUT' : 'POST', body:form }),
      'Expense saved.', onSaved,
    )}>
    <div className="grid gap-3 sm:grid-cols-2">
      <FormField label="Category" value={form.category} options={labelsFor(expenseCategories)} onChange={value => change('category',value)} required/>
      <FormField label="Expense date" value={form.occurredOn} type="date" onChange={value => change('occurredOn',value)} required/>
      <FormField label="Amount (PHP)" value={form.amount} type="number" min="0" step="0.01" onChange={value => change('amount',value)} required/>
      <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" checked={form.settled} onChange={event => change('settled',event.target.checked)}/>Paid or settled</label>
    </div>
    <FormField label="Description" value={form.description} onChange={value => change('description',value)} multiline maxLength={500} required/>
  </FormDialog>
}

export function ProjectExpenses({ project, revision, refresh }) {
  const { user } = useInventory()
  const [editing, setEditing] = useState(null)
  const financials = useProjectData(projectEndpoint(project.id) + '/financials', {}, revision)
  const canEdit = viewable(user,'ACCOUNTING') && project.status !== 'CANCELLED'
  return <Resource state={financials}>{data => <div className="space-y-4">
    <Section title="Project financials"><InfoGrid items={[
      ['Awarded amount',money(data.awardedAmount)], ['Awarded net sales',money(data.netSales)], ['Estimated acquisition',money(data.estimatedAcquisitionCost)],
      ['Quotation landed cost',money(data.estimatedCost)],
      ['Actual acquisition',money(data.actualAcquisitionCost)], ['Accepted supplier receipts',money(data.acceptedCost)],
      ['Estimated gross profit',money(data.estimatedProfit)], ['Actual gross profit',money(data.actualGrossProfit)], ['Recorded expenses',money(data.actualExpenses)],
      ['Unsettled expenses',money(data.unbilledCosts)], ['Outstanding client payments',money(data.outstandingPayments)],
    ]} columns="lg:grid-cols-5"/></Section>
    <Section title="Actual expenses" action={canEdit && <Button type="button" icon={Plus} onClick={() => setEditing({})}>Record expense</Button>}>
      <Rows rows={data.expenses} columns={[
        { key:'occurredOn', label:'Date', render:row => manilaDate(row.occurredOn) },
        { key:'category', label:'Category', render:row => labelsFor([row.category])[0].label },{ key:'description', label:'Description' },
        { key:'amount', label:'Amount', render:row => money(row.amount) },{ key:'settled', label:'Paid or settled', render:row => row.settled ? 'Yes' : 'No' },
        ...(canEdit ? [{ key:'actions', label:'', sortable:false, render:row => <Button type="button" size="sm" variant="secondary" onClick={() => setEditing({ expense:row })}>Edit</Button> }] : []),
      ]}/>
    </Section>
    {editing && <ExpenseDialog project={project} expense={editing.expense} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); refresh() }}/>}
  </div>}</Resource>
}
