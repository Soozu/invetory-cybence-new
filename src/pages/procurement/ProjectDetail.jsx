import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, Plus, Trash2 } from 'lucide-react'
import AttachmentPanel from '../../components/AttachmentPanel.jsx'
import { Button, Card, InfoGrid, PageHeader, Tabs } from '../../components/ui.jsx'
import ServerTable from '../../components/ServerTable.jsx'
import { useInventory } from '../../context/InventoryContext.jsx'
import { can } from '../../lib/permissions.js'
import { attachmentBlob, downloadAttachment } from '../../services/attachmentService.js'
import {
  ErrorLine, FormDialog, FormField, Resource, Rows, Section, StateBadge, employeeName, label, labelsFor,
  checklistPayload, clientChecklistItems, clientChecklistLabels, isClientChecklistItem, linkStyle, manilaDate,
  manilaStamp, money, projectClosed, projectEndpoint, projectLink, projectsPath, useProjectAction,
  useProjectData, valueFrom, version, viewable,
} from './ProjectUi.jsx'
import { EditProjectItems } from './ProjectRfqForm.jsx'
import { ProjectCosting, ProjectQuotations, ProjectSuppliers } from './ProjectCommercial.jsx'
import { ProjectCustomerOrders, ProjectInventory, ProjectSupplierOrders } from './ProjectOrders.jsx'
import { ProjectDeliveries, ProjectExpenses } from './ProjectDeliveryExpenses.jsx'

const stages = {
  RECEIVED:['UNDER_REVIEW','CANCELLED'],
  UNDER_REVIEW:['SUPPLIER_SOURCING','COSTING','CANCELLED'],
  SUPPLIER_SOURCING:['COSTING','CANCELLED'],
  COSTING:['SUPPLIER_SOURCING','CANCELLED'],
  FOR_APPROVAL:['CANCELLED'],
  READY_FOR_SUBMISSION:['CANCELLED'],
  SUBMITTED:['UNDER_EVALUATION','NOT_AWARDED','CANCELLED'],
  UNDER_EVALUATION:['NOT_AWARDED','CANCELLED'],
  AWARDED:['COMPLETED'],
  PARTIALLY_AWARDED:['COMPLETED'],
}
const captions = {
  UNDER_REVIEW:'Start review', SUPPLIER_SOURCING:'Start sourcing', COSTING:'Start costing',
  UNDER_EVALUATION:'Mark under evaluation', NOT_AWARDED:'Record unsuccessful outcome',
  CANCELLED:'Cancel project', COMPLETED:'Complete project',
}
const categoryCodes = [
  'RFQ','TECHNICAL_SPECIFICATIONS','SUPPLIER_QUOTATION','COSTING_SHEET','CUSTOMER_QUOTATION','NOTICE_OF_AWARD',
  'CUSTOMER_PO','SUPPLIER_PO','DELIVERY_RECEIPT','BILLING_STATEMENT','INSPECTION_ACCEPTANCE','ACCOMPLISHMENT_REPORT',
  'WARRANTY','PROOF_OF_DELIVERY','OTHER',
]

function ChecklistDialog({ project, onClose, refresh }) {
  const clientRows = project.checklist.filter(row => isClientChecklistItem(row.label))
  const [rows, setRows] = useState(() => project.checklist.filter(row => !isClientChecklistItem(row.label)))
  const action = useProjectAction()
  const set = (index,key,value) => setRows(current => current.map((row,at) => at === index ? { ...row,[key]:value } : row))
  return <FormDialog title="Edit quotation requirements" onClose={onClose} action={action} saveLabel="Save checklist"
    onSubmit={() => action.perform(() => valueFrom(projectEndpoint(project.id) + '/checklist', { method:'PUT', body:{
      ...version(project),
      checklist:checklistPayload([...clientRows, ...rows]),
    } }), 'Checklist saved.', () => { onClose(); refresh() })}>
    {rows.map((row,index) => <div key={row.id || index} className="grid gap-3 rounded-lg border divider p-3 sm:grid-cols-2">
      <FormField label="Requirement" value={row.label} onChange={value => set(index,'label',value)} required maxLength={191}/>
      <FormField label="Required attachment category" value={row.documentCategory} options={labelsFor(categoryCodes)} placeholder="Manual check"
        onChange={value => set(index,'documentCategory',value)}/>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={row.required} onChange={event => set(index,'required',event.target.checked)}/>Required for submission</label>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" disabled={Boolean(row.documentCategory)} checked={row.checked}
          onChange={event => set(index,'checked',event.target.checked)}/>Checked</label>
        <Button type="button" icon={Trash2} size="sm" variant="ghost" onClick={() => setRows(current => current.filter((_,at) => at !== index))}>Remove</Button>
      </div>
    </div>)}
    <Button type="button" size="sm" variant="secondary" icon={Plus} disabled={rows.length + clientRows.length >= 50}
      onClick={() => setRows(current => [...current,{ label:'',required:true,checked:false,documentCategory:null }])}>Add requirement</Button>
  </FormDialog>
}

function ClientChecklist({ project, refresh }) {
  const { user } = useInventory()
  const action = useProjectAction()
  const steps = clientChecklistItems(project.checklist)
  const completed = steps.map(step => Boolean(step && (step.documentCategory ? !step.missing : step.checked)))
  const canEdit = viewable(user,'EDIT') && !projectClosed(project.status)
  const canFitSteps = project.checklist.length + steps.filter(step => !step).length <= 50

  function saveStep(index, checked) {
    const updatedSteps = clientChecklistLabels.map((label, step) => ({
      label:steps[step]?.label || label,
      required:true,
      documentCategory:steps[step]?.documentCategory,
      checked:step === index ? checked : Boolean(steps[step]?.checked) && !(index === 0 && !checked),
    }))
    const otherRequirements = project.checklist.filter(row => !isClientChecklistItem(row.label))
    action.perform(() => valueFrom(projectEndpoint(project.id) + '/checklist', { method:'PUT', body:{
      ...version(project), checklist:checklistPayload([...otherRequirements, ...updatedSteps]),
    } }), 'Client checklist saved.', refresh)
  }

  return <Section title="Client checklist">
    <p className="mb-3 text-sm subtle">Confirm the client’s approval, then confirm their documents arrived in Gmail.</p>
    <div className="space-y-2">{clientChecklistLabels.map((label, index) => <label key={label}
      className="flex items-center gap-3 rounded-lg border divider px-3 py-2 text-sm">
      <input type="checkbox" checked={completed[index]} onChange={event => saveStep(index, event.target.checked)}
        disabled={!canEdit || !canFitSteps || action.busy || Boolean(steps[index]?.documentCategory) || (index === 1 && !completed[0])}/>
      <span>{label}</span>
    </label>)}</div>
    {!canFitSteps && canEdit && <p className="mt-2 text-xs subtle">Remove an additional requirement to make room for the client checklist.</p>}
    <ErrorLine message={action.error}/>
  </Section>
}

function Overview({ project, refresh }) {
  const { user } = useInventory()
  const [checking, setChecking] = useState(false)
  const otherRequirements = project.checklist.filter(row => !isClientChecklistItem(row.label))
  const missing = otherRequirements.filter(row => row.required && row.missing).length
  return <div className="grid gap-4 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
    <Section title="Project details">
      <InfoGrid items={[
        ['Project reference',project.officialReference],
        ['Client',<Link key="client" className={linkStyle} to={'/procurement/clients/' + project.client.id}>{project.client.name}</Link>],
        ['End user',project.department], ['Warehouse',project.rfq.warehouse.name], ['Assigned employee',employeeName(project.assignedTo)],
        ['Intake date',manilaDate(project.receivedOn)], ['Published',manilaDate(project.publishedOn)],
        ['Quotation due',manilaStamp(project.submissionDeadline)], ['Approval deadline',manilaStamp(project.approvalDeadline)],
        ['Supplier reply deadline',manilaStamp(project.rfq.closingDate)], ['Approved budget',money(project.abc)],
        ['Delivery period',project.deliveryPeriod], ['Procurement method',project.procurementMethod],
        ['Priority',label(project.priority)], ['Contact details',project.contactDetails],
      ]}/>
      {project.requirements && <div className="mt-4 border-t divider pt-4"><h3 className="mb-2 text-sm font-semibold">Requirements and remarks</h3><p className="whitespace-pre-wrap text-sm subtle">{project.requirements}</p></div>}
    </Section>
    <div className="space-y-4">
      <ClientChecklist project={project} refresh={refresh}/>
      <Section title="Additional quotation requirements" action={viewable(user,'EDIT') && !projectClosed(project.status) && <Button type="button" size="sm" variant="secondary" onClick={() => setChecking(true)}>Edit requirements</Button>}>
        {missing > 0 && <p className="mb-3 text-xs font-semibold text-amber-800 dark:text-amber-300">{missing} required {missing === 1 ? 'item remains' : 'items remain'}</p>}
        {!otherRequirements.length && <p className="text-sm subtle">No additional requirements.</p>}
        <ul className="divide-y divide-[var(--border)]">{otherRequirements.map(row => <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
          <div><p className="font-semibold">{row.label}</p><p className="mt-0.5 text-xs subtle">{row.required ? 'Required' : 'Optional'}{row.documentCategory && ' · ' + label(row.documentCategory)}</p></div>
          <StateBadge status={row.missing ? 'PENDING' : 'COMPLETED'}/>
        </li>)}</ul>
        {checking && <ChecklistDialog project={project} onClose={() => setChecking(false)} refresh={refresh}/>}
      </Section>
    </div>
  </div>
}

function Items({ project, refresh }) {
  const { user } = useInventory()
  const [editing, setEditing] = useState(false)
  return <Section title="Project items" action={viewable(user,'EDIT') && !projectClosed(project.status) && <Button type="button" size="sm" variant="secondary" onClick={() => setEditing(true)}>Edit items</Button>}>
    <Rows rows={project.rfq.items} columns={[
      { key:'itemNumber', label:'Item' },{ key:'description', label:'Description', render:row => <div className="min-w-44 max-w-md"><strong>{row.description}</strong>{row.specifications && <p className="mt-1 whitespace-pre-wrap text-xs subtle">{row.specifications}</p>}</div> },
      { key:'category', label:'Category', render:row => row.category?.name || '—' },
      { key:'product', label:'Catalog product', render:row => row.product ? <Link className={linkStyle} to={'/products/' + row.product.id}>{row.product.sku}</Link> : '—' },
      { key:'quantity', label:'Quantity' }, { key:'unit', label:'Unit' },
      { key:'unitAbc', label:'Unit ABC', render:row => money(row.unitAbc) },
      { key:'itemAbc', label:'Total ABC', render:row => row.unitAbc == null ? '—' : money(Number(row.unitAbc) * row.quantity) },
    ]}/>
    {editing && <EditProjectItems project={project} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); refresh() }}/>}
  </Section>
}

function Activity({ project, revision }) {
  const [page, setPage] = useState(1)
  const activity = useProjectData(projectEndpoint(project.id) + '/activity', { page }, revision)
  return <Resource state={activity}>{(rows,result) => <ServerTable rows={rows} pagination={result.pagination} onPage={setPage} emptyTitle="No activity recorded"
    columns={[
      { key:'createdAt', label:'Time (Manila)', render:row => <span className="whitespace-nowrap">{manilaStamp(row.createdAt)}</span> },
      { key:'user', label:'User', render:row => employeeName(row.user) || 'System' },
      { key:'description', label:'Activity', render:row => <><p className="font-semibold">{row.description}</p><p className="mt-0.5 text-xs subtle">{label(row.action)}</p></> },
      { key:'changes', label:'Changes', render:row => row.changes?.length ? <details>
        <summary className="cursor-pointer text-xs font-semibold">{row.changes.length} changed fields</summary>
        <dl className="mt-2 space-y-2 text-xs">{row.changes.map(change => <div className="min-w-40" key={change.field}>
          <dt className="font-semibold">{change.field.replace(/([a-z])([A-Z])/g,'$1 $2')}</dt>
          <dd className="break-words subtle">{String(change.before ?? '—')} → {String(change.after ?? '—')}</dd>
        </div>)}</dl>
      </details> : '—' },
    ]}/>}</Resource>
}

function Documents({ project, refresh, revision }) {
  const { user } = useInventory()
  const [category, setCategory] = useState('')
  const [page, setPage] = useState(1)
  const [archived, setArchived] = useState(false)
  const permitted = can(user,'attachments.VIEW')
  const related = useProjectData(permitted && projectEndpoint(project.id) + '/documents', { category, page, archived:String(archived), related:'true' }, revision)
  const action = useProjectAction()
  async function preview(row) {
    const tab = window.open('', '_blank')
    if (tab) tab.opener = null
    const result = await action.perform(async () => {
      if (!tab) throw Error('Allow pop-ups to preview the document.')
      const url = URL.createObjectURL(await attachmentBlob(row.id))
      tab.location.replace(url)
      setTimeout(() => URL.revokeObjectURL(url),120000)
      return true
    })
    if (!result) tab?.close()
  }
  if (!permitted) return <Card className="p-5 text-sm subtle">Document access is required for this tab.</Card>
  return <div className="space-y-4">
    <AttachmentPanel entityType="ProcurementProject" entityId={project.id} onSaved={refresh}/>
    <Section title="Related order and delivery documents">
      <div className="mb-3 flex flex-wrap items-end gap-3">
        <FormField label="Document category" value={category} options={labelsFor(categoryCodes)} placeholder="All categories"
          onChange={value => { setCategory(value); setPage(1) }}/>
        <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" checked={archived}
          onChange={event => { setArchived(event.target.checked); setPage(1) }}/>Include archived</label>
      </div>
      <ErrorLine message={action.error}/>
      <Resource state={related}>{(rows,result) => <ServerTable rows={rows} pagination={result.pagination} onPage={setPage}
        emptyTitle="No related documents" columns={[
          { key:'fileName', label:'File name', render:row => <>{row.fileName}{row.archivedAt && ' · Archived'}</> },
          { key:'category', label:'Category', render:row => label(row.category) },
          { key:'version', label:'Version', render:row => row.version + (row.successor ? ' · Superseded' : '') },
          { key:'createdAt', label:'Uploaded', render:row => manilaStamp(row.createdAt) },
          { key:'actions', label:'', render:row => !row.archivedAt && <div className="flex flex-wrap gap-2">
            {(row.mimeType === 'application/pdf' || row.mimeType.startsWith('image/')) &&
              <Button type="button" size="sm" variant="secondary" disabled={action.busy} onClick={() => preview(row)}>Preview</Button>}
            <Button type="button" size="sm" variant="secondary" disabled={action.busy} onClick={() => action.perform(() => downloadAttachment(row))}>Download</Button>
          </div> },
        ]}/>}</Resource>
    </Section>
  </div>
}
const tabs = [
  ['overview','Overview',Overview],['items','Project Items',Items],['suppliers','Suppliers',ProjectSuppliers,'SUPPLIER_PRICES'],
  ['costing','Costing',ProjectCosting,'COSTING'],['quotations','Quotations',ProjectQuotations],['customer-pos','Customer POs',ProjectCustomerOrders],
  ['supplier-pos','Supplier POs',ProjectSupplierOrders],['inventory','Inventory',ProjectInventory],['deliveries','Deliveries',ProjectDeliveries],
  ['expenses','Expenses',ProjectExpenses,'COSTING'],['documents','Documents',Documents],['activity','Activity History',Activity],
]
const orderTabs = new Set(['customer-pos', 'supplier-pos'])

export default function ProjectDetail() {
  const { id } = useParams()
  const { user } = useInventory()
  const [query, setQuery] = useSearchParams()
  const [revision, setRevision] = useState(0)
  const [next, setNext] = useState(null)
  const action = useProjectAction()
  const details = useProjectData(projectEndpoint(id), {}, revision)
  const refresh = () => setRevision(current => current + 1)
  const permitted = tabs.filter(([, , ,permission]) => !permission || viewable(user,permission))
  const active = permitted.find(([key]) => key === query.get('tab')) || permitted[0]
  const visible = permitted.filter(tab => tab === active || !orderTabs.has(tab[0]))
  const Active = active[2]
  return <>
    <Link to={projectsPath} className={linkStyle + ' mb-4 inline-flex items-center gap-2 text-sm'}><ArrowLeft size={14}/>Client Projects</Link>
    <Resource state={details}>{project => {
      const steps = (stages[project.status] || []).filter(status => viewable(user,['CANCELLED','NOT_AWARDED','COMPLETED'].includes(status) ? 'APPROVE_ORDER' : 'EDIT'))
      return <>
        <PageHeader title={project.title} subtitle={[project.client.name, project.officialReference].join(' · ')} actions={<>
          <StateBadge status={project.status}/>
          {viewable(user,'EDIT') && !projectClosed(project.status) && <Link to={projectLink(project.id) + '/edit'} className="rounded-[10px] border divider bg-[var(--surface)] px-3.5 py-2 text-sm font-semibold hover:bg-[var(--hover)]">Edit project</Link>}
          {steps.map(status => <Button type="button" key={status} size="sm" variant={['CANCELLED','NOT_AWARDED'].includes(status) ? 'secondary' : 'primary'} onClick={() => setNext(status)}>{captions[status]}</Button>)}
        </>}/>
        <Card className="mb-4 overflow-hidden">
          <Tabs items={visible.map(([,label]) => label)} active={active[1]}
            onChange={title => setQuery({ tab:visible.find(([,label]) => title === label)[0] }, { replace:true })}/>
        </Card>
        <div role="tabpanel" aria-label={active[1]}><Active key={active[0]} project={project} revision={revision} refresh={refresh}/></div>
        {next && <FormDialog title={captions[next]} description={'Update the status of ' + project.officialReference + '.'}
          onClose={() => setNext(null)} action={action} saveLabel={captions[next]} onSubmit={() => action.perform(
            () => valueFrom(projectEndpoint(id) + '/status', { method:'POST', body:{ ...version(project), status:next } }),
            'Project status updated.', () => { setNext(null); refresh() },
          )}/>}
      </>
    }}</Resource>
  </>
}
