import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { FileSpreadsheet, Plus, Trash2 } from 'lucide-react'
import { Button, PageHeader } from '../../components/ui.jsx'
import { useInventory } from '../../context/InventoryContext.jsx'
import { downloadXlsx } from '../../lib/export.js'
import { safeMessage } from '../../lib/errors.js'
import {
  ErrorLine, FormDialog, FormField, Resource, Rows, Section, clientChecklistLabels, dateInput, dateValue, employeeName,
  fieldsOf, idOptions, isClientChecklistItem, labelsFor, linkStyle, manilaInput, manilaToday, projectEndpoint, projectLink,
  projectsPath, useProjectAction, useProjectData, valueFrom, version, viewable,
} from './ProjectUi.jsx'

const starterItem = itemNumber => ({ itemNumber, productId:'', categoryId:'', description:'', specifications:'', quantity:'1', unit:'unit', unitAbc:'' })
const textFields = {
  title:'Project title', officialReference:'Project reference', department:'Department or end user',
  deliveryPeriod:'Delivery period', procurementMethod:'Procurement method', contactDetails:'Contact details', requirements:'Requirements and remarks',
}
const cutoff = (name, value, onChange, required = false) => <FormField label={name} type="datetime-local" value={value} onChange={onChange} required={required}/>
const itemRows = items => items.map((item, index) => ({
  itemNumber: Number(item.itemNumber || index + 1), productId: item.productId || null, categoryId: item.categoryId || null,
  description: item.description, specifications: item.specifications ?? '', quantity: Number(item.quantity),
  unit: item.unit, unitAbc: item.unitAbc || null,
}))

function WorkbookDialog({ onClose, onRead }) {
  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState(null)
  const action = useProjectAction()
  async function load() {
    if (!file) return
    const body = new FormData()
    body.append('file', file)
    await action.perform(() => valueFrom('/rfq-items/preview', { method:'POST', body }), null, setPreview)
  }
  const kinds = ['item_number','sku','category','description','specifications','quantity','unit','unit_abc']
  return <FormDialog title="Import project items from Excel" description="Preview the first worksheet and correct any row errors before using the imported items."
    onClose={onClose} action={action} disabled={preview ? !preview.valid : !file}
    saveLabel={preview ? 'Replace form items' : 'Preview workbook'} onSubmit={() => preview ? onRead(preview.rows.map(row => row.item)) : load()}>
    <div className="flex flex-wrap items-end gap-3">
      <label className="min-w-0 flex-1 text-sm font-semibold">Excel workbook
        <input className="mt-2 block w-full text-sm" type="file" accept=".xlsx" onChange={event => {
          setFile(event.target.files?.[0] || null); setPreview(null); action.clear()
        }}/>
      </label>
      <Button type="button" variant="secondary" size="sm" onClick={() => downloadXlsx('project-items-template.xlsx', kinds, [])}>Excel template</Button>
    </div>
    {preview && <Rows rows={preview.rows} rowKey="row" columns={[
      { key:'row', label:'Excel row' }, { key:'description', label:'Description' },
      { key:'quantity', label:'Quantity', render: row => row.item?.quantity ?? '—' },
      { key:'validation', label:'Validation', render: row => row.errors.length ? <span className="text-rose-700 dark:text-rose-400">{row.errors.map(issue => safeMessage(issue, 'Check the values in this row and try again.')).join(' ')}</span> : 'Ready' },
    ]}/>}
  </FormDialog>
}

function RfqItemsEditor({ items, setItems, options }) {
  const [importing, setImporting] = useState(false)
  const productOptions = options.products.map(product => ({ value: product.id, label: product.name + ' (' + product.sku + ')' }))
  function field(index, key, value) {
    setItems(current => current.map((item,i) => i === index ? { ...item, [key]: value } : item))
  }
  function selectProduct(index, value) {
    const product = options.products.find(row => row.id === value)
    setItems(current => current.map((item,i) => i !== index ? item : {
      ...item, productId: value, ...(product && {
        description: item.description || product.name, categoryId: item.categoryId || product.categoryId,
        unit: product.unit || item.unit,
      }),
    }))
  }
  return <>
    <Section title="Project items" action={<div className="flex flex-wrap gap-2">
      <Button type="button" variant="secondary" size="sm" icon={FileSpreadsheet} onClick={() => setImporting(true)}>Import Excel</Button>
      <Button type="button" size="sm" icon={Plus} disabled={items.length >= 100} onClick={() => setItems(current => [...current, starterItem(Math.max(0,...current.map(item => Number(item.itemNumber))) + 1)])}>Add item</Button>
    </div>}>
      <div className="space-y-3">{items.map((item,index) => <div key={item.id || index} className="rounded-lg border divider p-3 sm:p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h3 className="font-semibold">Item {index + 1}</h3>
          <Button type="button" variant="ghost" size="sm" icon={Trash2} disabled={items.length === 1} aria-label={'Remove item ' + (index + 1)}
            onClick={() => setItems(current => current.filter((_, i) => i !== index))}>Remove</Button>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <FormField label="Item number" type="number" min="1" max="1000000" required value={item.itemNumber} onChange={value => field(index,'itemNumber',value)}/>
          <FormField label="Catalog product" value={item.productId} options={productOptions} placeholder="Unlinked item or service" onChange={value => selectProduct(index,value)}/>
          <FormField label="Category" value={item.categoryId} options={idOptions(options.categories)} placeholder="Optional" onChange={value => field(index,'categoryId',value)}/>
          <FormField label="Unit of measure" maxLength={40} value={item.unit} required onChange={value => field(index,'unit',value)}/>
          <FormField label="Description" maxLength={500} value={item.description} required onChange={value => field(index,'description',value)} className="xl:col-span-2"/>
          <FormField label="Quantity" type="number" min="1" max="1000000" value={item.quantity} required onChange={value => field(index,'quantity',value)}/>
          <FormField label="Unit ABC (PHP)" type="number" min="0" step="0.01" value={item.unitAbc} onChange={value => field(index,'unitAbc',value)}/>
          <FormField label="Technical specifications" multiline value={item.specifications} maxLength={4000} onChange={value => field(index,'specifications',value)} className="sm:col-span-2 xl:col-span-4"/>
        </div>
      </div>)}</div>
    </Section>
    {importing && <WorkbookDialog onClose={() => setImporting(false)} onRead={rows => { setItems(rows); setImporting(false) }}/>}
  </>
}

function MetadataForm({ record, initialOptions }) {
  const navigate = useNavigate()
  const { user, defaultWarehouseId } = useInventory()
  const [form, setForm] = useState({
    ...fieldsOf(record || {}, Object.keys(textFields)),
    warehouseId: record?.rfq.warehouseId || defaultWarehouseId || (initialOptions.warehouses.length === 1 ? initialOptions.warehouses[0].id : ''),
    clientId: record?.clientId || '', assignedToId: record?.assignedToId || '',
    receivedOn: dateValue(record?.receivedOn) || manilaToday(), publishedOn: dateValue(record?.publishedOn),
    submission: manilaInput(record?.submissionDeadline), approval: manilaInput(record?.approvalDeadline),
    supplierDeadline: manilaInput(record?.rfq.closingDate), priority: record?.priority || 'NORMAL', abc: record?.abc ?? '',
    minimumMargin: record?.minimumMargin ?? '0',
  })
  const [items, setItems] = useState([starterItem(1)])
  const [search, setSearch] = useState('')
  const [selectedClient, setSelectedClient] = useState(record?.client || null)
  const [checklist, setChecklist] = useState('')
  const clients = useProjectData('/clients', { search, limit:100 })
  const team = useProjectData(form.warehouseId ? '/options' : null, { warehouse: form.warehouseId })
  const action = useProjectAction()
  const set = (key, value) => setForm(current => ({ ...current, [key]: value, ...(key === 'warehouseId' && { assignedToId:'' }) }))
  const clientChoices = clients.data || []
  const clientRows = selectedClient && !clientChoices.some(row => row.id === selectedClient.id) ? [selectedClient,...clientChoices] : clientChoices
  async function save(event) {
    event.preventDefault()
    const otherRequirements = checklist.split('\n').map(label => label.trim()).filter(label => label && !isClientChecklistItem(label))
    const body = {
      ...fieldsOf(form, Object.keys(textFields)), clientId:form.clientId, assignedToId:form.assignedToId || null, abc:form.abc,
      minimumMargin: form.minimumMargin || '0', priority:form.priority, receivedOn:form.receivedOn, publishedOn:form.publishedOn || null,
      submissionDeadline: dateInput(form.submission), approvalDeadline: dateInput(form.approval),
      ...(record ? version(record) : { warehouseId:form.warehouseId, supplierDeadline:dateInput(form.supplierDeadline),
        items:itemRows(items), checklist:[...clientChecklistLabels, ...otherRequirements].map(label => ({ label, required:true })) }),
    }
    await action.perform(() => valueFrom(record ? projectEndpoint(record.id) : '/projects', {
      method:record ? 'PUT' : 'POST', body,
    }), record ? 'Project details saved.' : 'Project created.', saved => navigate(projectLink(saved.id)))
  }
  return <>
    <Link className={linkStyle + ' mb-4 inline-block text-sm'} to={record ? projectLink(record.id) : projectsPath}>{record ? record.officialReference : 'Client Projects'}</Link>
    <PageHeader title={record ? 'Edit client project' : 'New client project'} subtitle="Enter the client and the items to include in your quotation."/>
    <form className="space-y-4" onSubmit={save}>
      <Section title="Project details"><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <FormField label={textFields.title} value={form.title} required maxLength={240} onChange={value => set('title',value)} className="sm:col-span-2"/>
        <FormField label={textFields.officialReference} value={form.officialReference} required={Boolean(record)} maxLength={120}
          placeholder={record ? undefined : 'Assigned automatically if blank'} onChange={value => set('officialReference',value)}/>
        <FormField label="Find a client" value={search} placeholder="Search organization or school" onChange={setSearch} maxLength={120}/>
        <FormField label="Client" value={form.clientId} options={idOptions(clientRows)} required onChange={value => { set('clientId',value); setSelectedClient(clientRows.find(row => row.id === value)) }}/>
        <FormField label="Warehouse" value={form.warehouseId} options={idOptions(initialOptions.warehouses)} required disabled={Boolean(record)} onChange={value => set('warehouseId',value)}/>
        <FormField label="Assigned employee" value={form.assignedToId} options={(team.data?.employees || []).map(row => ({ value:row.id, label:employeeName(row) }))} placeholder="Unassigned" onChange={value => set('assignedToId',value)}/>
        <FormField label={textFields.department} value={form.department} maxLength={191} onChange={value => set('department',value)}/>
        <FormField label="Priority" value={form.priority} options={labelsFor(['LOW','NORMAL','HIGH','URGENT'])} required onChange={value => set('priority',value)}/>
        <FormField label="Project intake date" type="date" value={form.receivedOn} required onChange={value => set('receivedOn',value)}/>
        <FormField label="Publication date" type="date" value={form.publishedOn} onChange={value => set('publishedOn',value)}/>
        {cutoff('Quotation due (Manila)', form.submission, value => set('submission',value), true)}
        {cutoff('Approval deadline (Manila)', form.approval, value => set('approval',value))}
        {!record && cutoff('Supplier reply deadline (Manila)', form.supplierDeadline, value => set('supplierDeadline',value))}
        <FormField label="Approved Budget for the Contract (PHP)" type="number" value={form.abc} min="0" step="0.01" required onChange={value => set('abc',value)}/>
        {viewable(user,'COSTING') && <FormField label="Minimum profit margin (%)" type="number" value={form.minimumMargin} min="0" max="100" step="0.01" onChange={value => set('minimumMargin',value)}/>}
        {['deliveryPeriod','procurementMethod','contactDetails','requirements'].map(key => <FormField key={key} label={textFields[key]}
          multiline={['contactDetails','requirements'].includes(key)} value={form[key]} onChange={value => set(key,value)}/>)}
      </div>
        <ErrorLine message={clients.error || team.error}/>
      </Section>
      {!record && <>
        <RfqItemsEditor items={items} setItems={setItems} options={initialOptions}/>
        <Section title="Additional quotation requirements"><FormField label="Other required actions, one per line" value={checklist} multiline onChange={setChecklist}/></Section>
      </>}
      <ErrorLine message={action.error}/>
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="secondary" onClick={() => navigate(record ? projectLink(record.id) : projectsPath)}>Cancel</Button>
        <Button type="submit" loading={action.busy}>{record ? 'Save project details' : 'Create project'}</Button>
      </div>
    </form>
  </>
}

export default function ProjectRfqForm() {
  const { id } = useParams()
  const options = useProjectData('/options')
  const existing = useProjectData(id && projectEndpoint(id))
  return <Resource state={options}>{rows => id
    ? <Resource state={existing}>{record => <MetadataForm key={record.id} record={record} initialOptions={rows}/>}</Resource>
    : <MetadataForm initialOptions={rows}/>}</Resource>
}

export function EditProjectItems({ project, onClose, onSaved }) {
  const [items, setItems] = useState(project.rfq.items)
  const options = useProjectData('/options', { warehouse:project.rfq.warehouseId })
  const action = useProjectAction()
  return <FormDialog title="Edit project items" width="max-w-5xl" onClose={onClose} action={action} disabled={!options.data} saveLabel="Save items"
    onSubmit={() => action.perform(() => valueFrom(projectEndpoint(project.id) + '/items', { method:'PUT', body:{ ...version(project), items:itemRows(items) } }), 'Project items saved.', onSaved)}>
    <Resource state={options}>{rows => <RfqItemsEditor items={items} setItems={setItems} options={rows}/>}</Resource>
  </FormDialog>
}
