import { useState } from 'react'
import { ChevronDown, Plus } from 'lucide-react'
import AttachmentPanel from '../../components/AttachmentPanel.jsx'
import { Badge, Button, InfoGrid } from '../../components/ui.jsx'
import { useInventory } from '../../context/InventoryContext.jsx'
import { downloadXlsx } from '../../lib/export.js'
import {
  ErrorLine, ExportActions, FormDialog, FormField, Resource, Rows, Section, StateBadge, dateInput,
  manilaDate, manilaStamp, manilaToday, money, projectClosed, projectEndpoint, request,
  useProjectAction, useProjectData, valueFrom, version, viewable,
} from './ProjectUi.jsx'

const sourcingStatuses = ['UNDER_REVIEW','SUPPLIER_SOURCING','COSTING','AWARDED','PARTIALLY_AWARDED']
const pricing = fields => Object.fromEntries(fields.map(([key]) => [key,'0']))
const asOption = row => ({ value:row.id, label:row.companyName })

function InviteDialog({ project, suppliers, invited, mail, onClose, onSaved }) {
  const { notify } = useInventory()
  const [selected, setSelected] = useState([])
  const [note, setNote] = useState('')
  const action = useProjectAction()
  const options = suppliers.filter(supplier => {
    const prior = invited.find(invitation => invitation.supplierId === supplier.id)
    if (!mail) return !prior || (!prior.invitedAt && !prior.respondedAt && ['FAILED','CANCELLED','REVIEW_REQUIRED'].includes(prior.emailDispatch?.status))
    return supplier.email && !prior?.respondedAt && (!prior?.emailDispatch || ['FAILED','CANCELLED'].includes(prior.emailDispatch.status))
  })
  return <FormDialog title={mail ? 'Email supplier pricing requests' : 'Record supplier pricing requests'}
    description={mail ? 'Review the recipients before sending the RFQ item list and specifications.' : 'Select the suppliers you contacted for pricing.'}
    onClose={onClose} action={action} disabled={!selected.length} saveLabel={mail ? 'Queue supplier emails' : 'Record requests'} onSubmit={() => action.perform(
      () => request(projectEndpoint(project.id) + '/suppliers/invite', { method:'POST', body:mail
        ? { supplierIds:selected, mode:'EMAIL', note }
        : { supplierIds:selected },
      }),
      null, response => { notify(response.message); onSaved() },
    )}>
    {mail && <InfoGrid items={[[ 'Sender', mail.sender ], [ 'Reply-to', mail.replyTo ]]} columns="sm:grid-cols-2"/>}
    <div className="grid gap-2 sm:grid-cols-2">
      {options.map(supplier => <label key={supplier.id} className="flex items-center gap-2 rounded-lg border divider p-3 text-sm">
        <input type="checkbox" checked={selected.includes(supplier.id)} onChange={event => setSelected(current => event.target.checked ? [...current,supplier.id] : current.filter(id => id !== supplier.id))}/>
        <span className="min-w-0 break-words">{supplier.companyName}{mail && <span className="block text-xs subtle">{supplier.email}</span>}</span>
      </label>)}
      {!options.length && <p className="text-sm subtle">{mail ? 'No suppliers with an email address are available for this request.' : 'Every active supplier has already been added.'}</p>}
    </div>
    {mail && <FormField label="Instructions for suppliers" value={note} onChange={setNote} multiline maxLength={1000}/>}
    {!mail && <Button type="button" size="sm" variant="secondary" onClick={() => downloadXlsx(project.rfq.rfqNumber + '-sourcing.xlsx',
      ['Item','Description','Specifications','Quantity','Unit'], project.rfq.items.map(item => [item.itemNumber,item.description,item.specifications,item.quantity,item.unit]))}>Download supplier RFQ items</Button>
    }
  </FormDialog>
}

const deliveryStates = {
  QUEUED:['Queued','Pending'], PROCESSING:['Sending','Pending'], SENT:['Sent','Available'],
  FAILED:['Email failed','Expired'], REVIEW_REQUIRED:['Verify email status','Pending Approval'], CANCELLED:['Email cancelled','Cancelled'],
}

function SupplierInvitationStatus({ row }) {
  const sent = row.emailDispatch
  const [title,tone] = deliveryStates[sent?.status] || ['Request recorded','Pending']
  return <li className="min-w-0 rounded-lg border divider px-3 py-2 text-sm">
    <div className="flex flex-wrap items-center gap-2">
      <span className="font-semibold">{row.supplier.companyName}</span>
      <Badge tone={tone}>{title}</Badge>
      {sent && row.invitedAt && sent.status !== 'SENT' && <Badge tone="Pending">Request recorded</Badge>}
      {row.respondedAt && <Badge tone="Available">Offer recorded</Badge>}
    </div>
    {sent && <p className="mt-1 break-words text-xs subtle">
      {sent.recipient}{sent.acceptedAt && ' · ' + manilaStamp(sent.acceptedAt)}
      {sent.status === 'FAILED' && ' · Check the supplier address and email configuration before retrying.'}
      {sent.status === 'REVIEW_REQUIRED' && ' · Verify the email in the provider’s activity log.'}
    </p>}
  </li>
}

const offerLabels = { supplierReference:'Supplier quotation reference', paymentTerms:'Payment terms', notes:'Offer notes' }
const lineFields = {
  quantity:'Offered quantity', availableQuantity:'Available quantity', unitPrice:'Unit cost (PHP)', shippingCost:'Line shipping (PHP)',
  leadDays:'Lead time (days)', brandOffered:'Brand', modelOffered:'Model', warranty:'Warranty',
}

function OfferDialog({ project, invited, onClose, onSaved }) {
  const [form, setForm] = useState({ supplierId:'', supplierReference:'', quotationDate:manilaToday(), validUntil:'', deliveryDays:'',
    paymentTerms:'', tax:'0', shipping:'0', notes:'' })
  const [lines, setLines] = useState({})
  const action = useProjectAction()
  const change = (key,value) => setForm(current => ({ ...current, [key]:value }))
  const toggle = item => setLines(current => {
    const result = { ...current }
    if (result[item.id]) delete result[item.id]
    else result[item.id] = { quantity:String(item.quantity), shippingCost:'0', unitPrice:'', availableQuantity:'', leadDays:'', brandOffered:'', modelOffered:'', warranty:'' }
    return result
  })
  async function save() {
    const items = Object.entries(lines).map(([rfqItemId,line]) => ({
      ...line, rfqItemId, quantity:Number(line.quantity), availableQuantity:line.availableQuantity === '' ? null : Number(line.availableQuantity),
      leadDays:line.leadDays === '' ? null : Number(line.leadDays), shippingCost:line.shippingCost || '0',
    }))
    const body = { ...form, validUntil:dateInput(form.validUntil), deliveryDays:form.deliveryDays === '' ? null : Number(form.deliveryDays), items }
    await action.perform(() => valueFrom(projectEndpoint(project.id) + '/suppliers/offers', { method:'POST', body }), 'Supplier offer recorded.', onSaved)
  }
  return <FormDialog title="Record a received supplier offer" description="Enter the terms from the supplier’s quotation. Attach the original after recording the offer."
    width="max-w-5xl" onClose={onClose} action={action} saveLabel="Record offer" disabled={!Object.keys(lines).length} onSubmit={save}>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <FormField label="Supplier" value={form.supplierId} options={invited.filter(row => row.supplier.status === 'ACTIVE').map(row => asOption(row.supplier))}
        required onChange={value => change('supplierId',value)}/>
      {Object.entries(offerLabels).map(([key,title]) => <FormField key={key} label={title} value={form[key]} required={key === 'supplierReference'} onChange={value => change(key,value)}/>)}
      <FormField label="Quotation date" type="date" required value={form.quotationDate} max={manilaToday()} onChange={value => change('quotationDate',value)}/>
      <FormField label="Valid until (Manila)" type="datetime-local" value={form.validUntil} onChange={value => change('validUntil',value)}/>
      <FormField label="Order lead time (days)" type="number" min="0" max="3650" value={form.deliveryDays} onChange={value => change('deliveryDays',value)}/>
      <FormField label="Order tax (PHP)" type="number" min="0" step="0.01" required value={form.tax} onChange={value => change('tax',value)}/>
      <FormField label="Order shipping (PHP)" type="number" min="0" step="0.01" required value={form.shipping} onChange={value => change('shipping',value)}/>
    </div>
    <div className="space-y-2">{project.rfq.items.map(item => <div className="rounded-lg border divider p-3" key={item.id}>
      <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={Boolean(lines[item.id])} onChange={() => toggle(item)}/>Offer item {item.itemNumber} · {item.description}</label>
      {lines[item.id] && <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{Object.entries(lineFields).map(([key,title]) => {
        const numeric = ['quantity','availableQuantity','unitPrice','shippingCost','leadDays'].includes(key)
        return <FormField key={key} label={title} value={lines[item.id][key]} type={numeric ? 'number' : 'text'}
          min={numeric ? key === 'quantity' ? '1' : '0' : undefined} max={key === 'quantity' ? item.quantity : undefined}
          step={['unitPrice','shippingCost'].includes(key) ? '0.01' : undefined} required={['quantity','unitPrice'].includes(key)}
          onChange={value => setLines(current => ({ ...current, [item.id]:{ ...current[item.id], [key]:value } }))}/>
      })}</div>}
    </div>)}</div>
  </FormDialog>
}

export function ProjectSuppliers({ project, revision, refresh }) {
  const { user } = useInventory()
  const path = projectEndpoint(project.id)
  const suppliers = useProjectData(path + '/suppliers', {}, revision)
  const choices = useProjectData('/options')
  const [dialog, setDialog] = useState(null)
  const [historyItem, setHistoryItem] = useState('')
  const history = useProjectData(historyItem && path + '/suppliers/history', { item:historyItem })
  const editable = sourcingStatuses.includes(project.status) && viewable(user,'EDIT')
  return <Resource state={suppliers}>{data => <div className="space-y-4">
    <Section title="Supplier offers" action={editable && <div className="flex flex-wrap gap-2">
      <Button type="button" variant="secondary" onClick={() => setDialog('invite')} disabled={!choices.data}>Record pricing request</Button>
      {data.mail && <Button type="button" variant="secondary" onClick={() => setDialog('email')} disabled={!choices.data}>Email pricing request</Button>}
      <Button type="button" icon={Plus} onClick={() => setDialog('offer')} disabled={!data.invited.length}>Record supplier offer</Button>
    </div>}>
      {editable && viewable(user,'SEND_SUPPLIER_RFQ') && !data.mail && <p className="mb-3 text-xs subtle">Supplier email delivery requires a configured sender.</p>}
      <ul className="mb-4 flex flex-wrap gap-2">{data.invited.map(row => <SupplierInvitationStatus key={row.id} row={row}/>)}</ul>
      {data.invited.some(row => ['QUEUED','PROCESSING'].includes(row.emailDispatch?.status)) && <Button type="button" size="sm" variant="secondary"
        className="mb-3" loading={suppliers.pending} onClick={suppliers.reload}>Refresh email status</Button>}
      <Rows emptyTitle="No supplier offers recorded" rows={data.rows} columns={[
        { key:'description', label:'RFQ item' },
        { key:'supplier', label:'Supplier and quotation', render: row => <><p className="font-semibold">{row.supplier.companyName}</p><p className="text-xs subtle">{row.supplierReference}</p></> },
        { key:'model', label:'Brand and model', render: row => [row.brandOffered,row.modelOffered].filter(Boolean).join(' ') || '—' },
        { key:'unitPrice', label:'Unit cost', render: row => money(row.unitPrice) },
        { key:'availableQuantity', label:'Available / offered', render: row => (row.availableQuantity ?? '—') + ' / ' + row.quantity },
        { key:'comparableShipping', label:'Shipping', render: row => money(row.comparableShipping) },
        { key:'warranty', label:'Warranty' },
        { key:'leadDays', label:'Lead days' },
        { key:'comparableTotal', label:'Comparable cost', render: row => money(row.comparableTotal) },
        { key:'validUntil', label:'Valid until', render: row => <>{manilaStamp(row.validUntil)} {row.expired && <Badge tone="Expired">Expired</Badge>}</> },
        { key:'flags', label:'Comparison', render: row => <div className="flex min-w-24 flex-wrap gap-1">{row.lowest && <Badge tone="Available">Lowest cost</Badge>}{row.fastest && <Badge tone="Assigned">Fastest</Badge>}{row.selected && <Badge tone="Approved">Selected</Badge>}</div> },
      ]}/>
    </Section>
    {data.offers.length > 0 && viewable(user,'CONFIDENTIAL') && <Section title="Supplier quotation documents">
      {data.offers.map(offer => <details className="rounded-lg border divider p-3" key={offer.id}>
        <summary className="cursor-pointer text-sm font-semibold">{offer.quotationNumber} · {offer.supplier.companyName}</summary>
        <AttachmentPanel entityType="ProjectSupplierOffer" entityId={offer.id}/>
      </details>)}
    </Section>}
    <Section title="Supplier price history">
      <div className="mb-3 max-w-md"><FormField label="RFQ item" value={historyItem} onChange={setHistoryItem} options={project.rfq.items.map(item => ({ value:item.id, label:item.description }))}/></div>
      {historyItem && <Resource state={history}>{rows => <Rows rows={rows} columns={[
        { key:'supplier', label:'Supplier', render: row => row.quotation.supplier.companyName },{ key:'date', label:'Quotation date', render: row => manilaDate(row.quotation.quotationDate) },
        { key:'brandOffered', label:'Brand' },{ key:'modelOffered', label:'Model' },{ key:'unitPrice', label:'Unit cost', render: row => money(row.unitPrice) },
      ]}/>}</Resource>}
    </Section>
    {['invite','email'].includes(dialog) && <InviteDialog project={project} suppliers={choices.data?.suppliers || []} invited={data.invited}
      mail={dialog === 'email' ? data.mail : null} onClose={() => setDialog(null)} onSaved={() => { setDialog(null); refresh() }}/>}
    {dialog === 'offer' && <OfferDialog project={project} invited={data.invited} onClose={() => setDialog(null)} onSaved={() => { setDialog(null); refresh() }}/>}
  </div>}</Resource>
}

const expenseFields = [
  ['additionalShipping','Additional shipping'],['installation','Installation'],['labor','Labor'],['transportation','Transportation'],['other','Other expense'],
  ['discount','Line discount'],['taxRate','Tax rate (%)'],
]
const percent = value => value == null ? '—' : value + '%'

function CostLineDialog({ project, item, existing, compared, onClose, onSaved }) {
  const [form, setForm] = useState(() => ({
    ...pricing(expenseFields), supplierItemId:existing?.supplierItemId ?? '', sellingPrice:'', markupPercent:'',
    ...existing, mode:existing?.markupPercent == null ? 'manual' : 'markup', taxInclusive:existing?.taxInclusive || false,
  }))
  const action = useProjectAction()
  function change(key,value) { setForm(current => ({ ...current, [key]:value })) }
  return <FormDialog title={'Cost item ' + item.itemNumber} description={item.description} onClose={onClose} action={action} saveLabel="Save costing"
    onSubmit={() => action.perform(() => valueFrom(projectEndpoint(project.id) + '/costing', { method:'PUT', body:{
      ...version(project),
      items:[{
        rfqItemId:item.id, supplierItemId:form.supplierItemId, sellingPrice:form.mode === 'manual' ? form.sellingPrice : null,
        markupPercent:form.mode === 'markup' ? form.markupPercent : null, taxInclusive:form.taxInclusive,
        ...Object.fromEntries(expenseFields.map(([key]) => [key,form[key] || '0'])),
      }],
    } }), 'Costing saved.', onSaved)}>
    <div className="grid gap-3 sm:grid-cols-2">
      <FormField className="sm:col-span-2" label="Selected supplier offer" value={form.supplierItemId} required onChange={value => change('supplierItemId',value)}
        options={compared.map(row => ({ value:row.id, label:row.supplier.companyName + ' · ' + money(row.unitPrice) + ' per unit' + (row.expired ? ' · Expired' : '') }))}/>
      <FormField label="Selling price method" value={form.mode} required onChange={value => change('mode',value)}
        options={[{ value:'manual', label:'Manual unit price' },{ value:'markup', label:'Markup percentage' }]}/>
      {form.mode === 'manual' ? <FormField label="Quoted unit price (PHP)" type="number" min="0" step="0.01" value={form.sellingPrice} required onChange={value => change('sellingPrice',value)}/>
        : <FormField label="Markup (%)" type="number" min="0" step="0.01" value={form.markupPercent} required onChange={value => change('markupPercent',value)}/>}
      {expenseFields.map(([key,title]) => <FormField key={key} label={title} type="number" min="0" step="0.01" max={key === 'taxRate' ? '100' : undefined}
        value={form[key]} onChange={value => change(key,value)}/>)}
      <label className="flex items-center gap-2 py-2 text-sm"><input type="checkbox" checked={form.taxInclusive} onChange={event => change('taxInclusive',event.target.checked)}/>Quoted prices include tax</label>
    </div>
  </FormDialog>
}

export function ProjectCosting({ project, revision, refresh }) {
  const { user } = useInventory()
  const path = projectEndpoint(project.id)
  const costing = useProjectData(path + '/costing', {}, revision)
  const suppliers = useProjectData(viewable(user,'SUPPLIER_PRICES') && path + '/suppliers', {}, revision)
  const [editing, setEditing] = useState(null)
  const exportAction = useProjectAction()
  async function exportCosting() {
    return exportAction.perform(async () => {
      const data = await valueFrom(path + '/costing/export')
      const headers = ['Item','Description','Quantity','Supplier price','Acquisition','Additional expenses','Landed cost','Net sales','Tax','Selling total','Estimated profit','Margin %','Markup %','Warnings']
      const rows = data.rows.map(line => [
        line.item.itemNumber,line.item.description,line.item.quantity,line.supplierLine?.unitPrice,line.supplierCost,line.expenses,line.landedCost,
        line.netSales,line.tax,line.total,line.profit,line.margin,line.markup,line.warnings.join('. '),
      ])
      rows.push(['','Total','','',data.totals.supplierCost,data.totals.expenses,data.totals.landedCost,data.totals.netSales,data.totals.tax,
        data.totals.total,data.totals.profit,data.totals.margin,data.totals.markup,data.warnings.join('. ')])
      downloadXlsx(project.rfq.rfqNumber + '-internal-costing.xlsx', headers, rows)
    })
  }
  return <Resource state={costing}>{data => {
    const rows = project.rfq.items.map(item => ({ id:item.id, item, line:data.rows.find(row => row.item.id === item.id) }))
    const totals = data.totals
    return <div className="space-y-4">
      <Section title="Project estimates" action={viewable(user,'EXPORT') && <Button type="button" size="sm" variant="secondary" disabled={exportAction.busy} onClick={exportCosting}>Export internal costing</Button>}>
        <InfoGrid items={[
          ['Approved budget',money(totals.abc)], ['Acquisition cost',money(totals.supplierCost)], ['Additional expenses',money(totals.expenses)],
          ['Landed cost',money(totals.landedCost)], ['Net sales',money(totals.netSales)], ['Selling total',money(totals.total)],
          ['Estimated gross profit',money(totals.profit)], ['Profit margin',percent(totals.margin)], ['Markup',percent(totals.markup)],
          ['Remaining ABC',money(totals.remainingAbc)],
        ]} columns="lg:grid-cols-5"/>
        {data.warnings.length > 0 && <ul className="mt-4 space-y-1 rounded-lg border border-amber-300/50 bg-amber-50 p-3 text-xs text-amber-900 dark:bg-amber-950/30 dark:text-amber-300">{data.warnings.map(warning => <li key={warning}>{warning}</li>)}</ul>}
        <ErrorLine message={exportAction.error}/>
      </Section>
      <Rows rows={rows} columns={[
        { key:'item', label:'Item', render: row => row.item.itemNumber + '. ' + row.item.description },
        { key:'supplier', label:'Preferred supplier', render: row => row.line?.supplierLine?.supplierName || '—' },
        { key:'supplierCost', label:'Acquisition', render: row => money(row.line?.supplierCost) },
        { key:'landedCost', label:'Landed cost', render: row => money(row.line?.landedCost) },
        { key:'unitPrice', label:'Unit selling price', render: row => money(row.line?.unitPrice) },
        { key:'total', label:'Selling total', render: row => money(row.line?.total) },
        { key:'profit', label:'Estimated profit', render: row => money(row.line?.profit) },
        { key:'warnings', label:'Warnings', render: row => row.line?.warnings.length ? <ul className="min-w-28 text-xs text-amber-800 dark:text-amber-300">{row.line.warnings.map(warning => <li key={warning}>{warning}</li>)}</ul> : '—' },
        { key:'actions', label:'', sortable:false, render: row => viewable(user,'EDIT') && !projectClosed(project.status) &&
          <Button type="button" size="sm" variant="secondary" disabled={!suppliers.data?.rows.some(offer => offer.rfqItemId === row.id)} onClick={() => setEditing(row)}>Edit costing</Button> },
      ]}/>
      {editing && <CostLineDialog project={project} item={editing.item} existing={editing.line?.fields}
        compared={(suppliers.data?.rows || []).filter(offer => offer.rfqItemId === editing.id)} onClose={() => setEditing(null)}
        onSaved={() => { setEditing(null); refresh() }}/>}
    </div>
  }}</Resource>
}

const quoteActions = {
  DRAFT:[['submit-for-approval','Send for approval','QUOTE']],
  FOR_APPROVAL:[['approve','Approve quotation','APPROVE_QUOTE'],['return-to-draft','Return to draft','APPROVE_QUOTE']],
  APPROVED:[['record-submission','Record submission','QUOTE']],
  SUBMITTED:[['accept','Record acceptance','APPROVE_ORDER'],['reject','Record rejection','APPROVE_ORDER']],
}

function QuoteDialog({ project, latest, onClose, onSaved }) {
  const [form, setForm] = useState({
    validUntil:'', deliveryTerms:latest?.deliveryTerms || project.deliveryPeriod || '',
    paymentTerms:latest?.paymentTerms || '', warranty:latest?.warranty || '', signatory:latest?.signatory || '',
  })
  const action = useProjectAction()
  const labels = { deliveryTerms:'Delivery terms', paymentTerms:'Payment terms', warranty:'Warranty terms', signatory:'Authorized signatory' }
  return <FormDialog title={latest ? 'Create quotation revision' : 'Generate customer quotation'}
    description={latest ? 'The new version uses current costing. Previous versions retain their prices and terms.' : 'The quotation uses current costing and the selected supplier’s brand and model.'}
    onClose={onClose} action={action} saveLabel={latest ? 'Create revision' : 'Generate quotation'} onSubmit={() => action.perform(
      () => valueFrom(projectEndpoint(project.id) + '/quotations', { method:'POST', body:{ ...version(project), ...form, validUntil:dateInput(form.validUntil) } }),
      'Quotation version created.', onSaved,
    )}>
    <div className="grid gap-3 sm:grid-cols-2">
      <FormField label="Valid until (Manila)" type="datetime-local" value={form.validUntil} onChange={validUntil => setForm(current => ({ ...current, validUntil }))} required/>
      {Object.entries(labels).map(([key,title]) => <FormField key={key} label={title} value={form[key]} multiline={key !== 'signatory'}
        maxLength={key === 'signatory' ? 191 : 500} required onChange={value => setForm(current => ({ ...current, [key]:value }))}/>)}
    </div>
  </FormDialog>
}

export function ProjectQuotations({ project, revision, refresh }) {
  const { user } = useInventory()
  const path = projectEndpoint(project.id) + '/quotations'
  const versions = useProjectData(path, {}, revision)
  const [creating, setCreating] = useState(false)
  const [confirm, setConfirm] = useState(null)
  const action = useProjectAction()
  return <Resource state={versions}>{rows => {
    const latest = rows[0]
    const eligible = ['COSTING','FOR_APPROVAL','READY_FOR_SUBMISSION','SUBMITTED','UNDER_EVALUATION'].includes(project.status) && latest?.status !== 'ACCEPTED'
    return <div className="space-y-4">
      <Section title="Customer quotation versions" action={viewable(user,'QUOTE') && eligible &&
        <Button type="button" icon={Plus} onClick={() => setCreating(true)}>{latest ? 'Create revision' : 'Generate quotation'}</Button>}>
        {!rows.length && <p className="text-sm subtle">Prepare a quotation after completing the project’s costing.</p>}
        <div className="space-y-3">{rows.map(row => {
          const expired = new Date(row.validUntil) <= new Date()
          const steps = quoteActions[row.status] || []
          const actions = expired && ['DRAFT','FOR_APPROVAL','APPROVED','SUBMITTED'].includes(row.status)
            ? [['expire','Mark expired','QUOTE'], ...steps.filter(([key]) => ['reject','return-to-draft'].includes(key))]
            : steps
          return <details key={row.id} className="group rounded-lg border divider" open={row.id === latest.id ? true : undefined}>
            <summary className="flex cursor-pointer flex-wrap items-center gap-3 p-3 text-sm font-semibold">
              <ChevronDown aria-hidden size={16} className="group-open:rotate-180"/>{row.number}
              <StateBadge status={row.status}/><span className="ml-auto tabular-nums">{money(row.total)}</span>
            </summary>
            <div className="space-y-4 border-t divider p-3">
              <InfoGrid items={[['Quotation version',row.revision],['Valid until',manilaStamp(row.validUntil)],['Submitted',manilaStamp(row.submittedAt)],
                ['Delivery terms',row.deliveryTerms],['Payment terms',row.paymentTerms],['Signatory',row.signatory]]}/>
              <Rows rows={row.items} columns={[
                { key:'description', label:'Item', render: item => item.itemNumber + '. ' + item.description },
                { key:'model', label:'Brand and model', render: item => [item.brand,item.model].filter(Boolean).join(' ') || '—' },
                { key:'quantity', label:'Quantity', render: item => item.quantity + ' ' + item.unit },
                { key:'unitPrice', label:'Unit price', render: item => money(item.unitPrice) },
                { key:'total', label:'Total', render: item => money(item.total) },
              ]}/>
              {row.approvedAt && viewable(user,'EXPORT') && <ExportActions path={path + '/' + row.id + '/export'} reference={row.number}/>}
              {row.id === latest.id && !projectClosed(project.status) && <div className="flex flex-wrap gap-2">
                {actions.filter(([, , permission]) => viewable(user,permission)).map(([command,title]) => <Button type="button" size="sm" key={command} onClick={() => setConfirm({ row,command,title })}>{title}</Button>)}
              </div>}
            </div>
          </details>
        })}</div>
      </Section>
      {creating && <QuoteDialog project={project} latest={latest} onClose={() => setCreating(false)} onSaved={() => { setCreating(false); refresh() }}/>}
      {confirm && <FormDialog title={confirm.title} description={'Quotation ' + confirm.row.number} onClose={() => setConfirm(null)} action={action} saveLabel={confirm.title}
        onSubmit={() => action.perform(() => valueFrom(path + '/' + confirm.row.id + '/status', { method:'POST', body:{ ...version(confirm.row), action:confirm.command } }),
          'Quotation status updated.', () => { setConfirm(null); refresh() })}/>}
    </div>
  }}</Resource>
}
