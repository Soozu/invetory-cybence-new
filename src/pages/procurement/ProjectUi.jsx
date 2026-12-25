import { useEffect, useId, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertCircle, FileDown, Printer } from 'lucide-react'
import { Badge, Button, Card, DataTable, LoadingSkeleton, Modal, Select } from '../../components/ui.jsx'
import { useInventory } from '../../context/InventoryContext.jsx'
import { apiRequest } from '../../lib/api.js'
import { errorText } from '../../lib/errors.js'
import { downloadXlsx } from '../../lib/export.js'
import { pesoAmount } from '../../lib/format.js'
import { can } from '../../lib/permissions.js'

export const projectsPath = '/procurement/projects'
export const clientChecklistLabels = ['Client approved the project', 'Client documents received in Gmail']
export const isClientChecklistItem = label => clientChecklistLabels.some(step => step.toLowerCase() === label.toLowerCase())
export const clientChecklistItems = rows => clientChecklistLabels.map(label => rows.find(row => row.label.toLowerCase() === label.toLowerCase()))
export const checklistPayload = rows => rows.map(({ label, checked, required, documentCategory }) => ({
  label, checked, required, documentCategory: documentCategory || null
}))
const apiRoot = '/client-procurement'
export const projectEndpoint = id => '/projects/' + encodeURIComponent(id)
export const projectLink = (id, tab) => projectsPath + '/' + id + (tab ? '?tab=' + tab : '')
export const request = (path, options) => apiRequest(apiRoot + path, options)
export const valueFrom = async (path, options) => (await request(path, options)).data
export const version = row => ({ expectedUpdatedAt: row.updatedAt })
export const fieldsOf = (form, keys) => Object.fromEntries(keys.map(key => [key, form[key] ?? '']))
export const idOptions = (rows, label = 'name') => (rows || []).map(row => ({ value: row.id, label: row[label] }))
export const splitSerials = value => value.split(/[\n,]+/).map(text => text.trim()).filter(Boolean)
export const employeeName = user => user && [user.firstName, user.lastName].filter(Boolean).join(' ')
export const dateValue = value => value?.slice(0, 10) || ''
const timeZone = 'Asia/Manila'
const localParts = value => Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
  timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
}).formatToParts(new Date(value)).map(part => [part.type, part.value]))
export function manilaInput(value) {
  if (!value) return ''
  const { year, month, day, hour, minute } = localParts(value)
  return year + '-' + month + '-' + day + 'T' + hour + ':' + minute
}
export const manilaToday = () => manilaInput(new Date()).slice(0, 10)
export const dateInput = value => value ? new Date(value + ':00+08:00').toISOString() : null
export const manilaDate = value => value ? new Intl.DateTimeFormat('en-PH', { timeZone, dateStyle: 'medium' }).format(new Date(value)) : '—'
export const manilaStamp = value => value ? new Intl.DateTimeFormat('en-PH', { timeZone, dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '—'
export const label = value => value ? value.toLowerCase().replaceAll('_', ' ').replace(/^./, character => character.toUpperCase()) : '—'
export const money = value => value == null ? '—' : pesoAmount(value)
export const filingStatuses = ['RECEIVED','UNDER_REVIEW','SUPPLIER_SOURCING','COSTING','FOR_APPROVAL','READY_FOR_SUBMISSION','SUBMITTED','UNDER_EVALUATION','AWARDED','PARTIALLY_AWARDED','NOT_AWARDED','CANCELLED','COMPLETED']
export const projectClosed = status => ['NOT_AWARDED','CANCELLED','COMPLETED'].includes(status)
export const labelsFor = values => values.map(value => ({ value, label: label(value) }))
export const viewable = (user, action) => can(user, 'procurement_projects.' + action)
export const linkStyle = 'font-semibold text-brand-700 underline-offset-4 hover:underline focus-visible:underline dark:text-brand-400'
export const formatCell = value => value == null ? '—' : typeof value === 'string' && /^\d{4}-\d\d-\d\dT/.test(value) ? manilaStamp(value) : value

export function useProjectData(path, params, revision = 0) {
  const options = JSON.stringify(params || {})
  const identity = path + '\n' + options
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [pending, setPending] = useState(Boolean(path))
  const [settled, setSettled] = useState(null)
  useEffect(() => {
    if (!path) return
    let live = true
    setPending(true)
    setError('')
    request(path, { params: JSON.parse(options) }).then(response => {
      if (live) setResult(response)
    }).catch(error => {
      if (live) setError(errorText(error))
    }).finally(() => {
      if (live) { setPending(false); setSettled(identity) }
    })
    return () => { live = false }
  }, [path, options, identity, revision, attempt])
  const live = settled === identity
  return { result:live ? result : null, data:live ? result?.data : null, pending:Boolean(path) && (pending || !live), error:live ? error : '', reload:() => setAttempt(count => count + 1) }
}

export function useProjectAction() {
  const { notify } = useInventory()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function perform(work, message, onSuccess) {
    setBusy(true)
    setError('')
    try {
      const data = await work()
      if (message) notify(message)
      onSuccess?.(data)
      return data
    } catch (error) {
      setError(errorText(error))
      return undefined
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, perform, clear: () => setError('') }
}

export function ErrorLine({ message, retry }) {
  if (!message) return null
  return <div role="alert" className="flex flex-wrap items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-300">
    <AlertCircle size={16} aria-hidden/>{message}{retry && <Button type="button" size="sm" variant="secondary" onClick={retry}>Retry</Button>}
  </div>
}

export function Resource({ state, children, rows = 5 }) {
  if (state.error) return <ErrorLine message={state.error} retry={state.reload}/>
  if (!state.result) return <div aria-busy="true"><LoadingSkeleton rows={rows}/></div>
  return children(state.data, state.result)
}

export function FormField({ label: title, value, onChange, options, placeholder, type = 'text', multiline, className = '', ...props }) {
  const id = useId()
  return <div className={'min-w-0 ' + className}>
    <label className="label" htmlFor={id}>{title}{props.required && <span className="ml-1 text-rose-600" aria-hidden>*</span>}</label>
    {options ? <Select id={id} aria-label={title} value={value ?? ''} onChange={onChange} options={options} placeholder={placeholder || 'Select'} {...props}/>
      : multiline ? <textarea id={id} aria-label={title} className="field resize-y" rows={3} value={value ?? ''} onChange={event => onChange(event.target.value)} placeholder={placeholder} {...props}/>
        : <input id={id} aria-label={title} className="field" type={type} value={value ?? ''} onChange={event => onChange(event.target.value)} placeholder={placeholder} {...props}/>}
  </div>
}

export function FormDialog({ title, description, onClose, children, action, onSubmit, saveLabel = 'Save', width = 'max-w-3xl', disabled = false }) {
  return <Modal open onOpenChange={open => { if (!open && !action.busy) onClose() }} title={title} description={description || 'Review the record before saving.'} width={width}>
    <form className="space-y-4" onSubmit={event => { event.preventDefault(); event.stopPropagation(); if (!disabled && !action.busy) onSubmit() }}>
      {children}
      <ErrorLine message={action.error}/>
      <div className="flex flex-wrap justify-end gap-2 border-t divider pt-4">
        <Button type="button" variant="secondary" disabled={action.busy} onClick={onClose}>Cancel</Button>
        <Button type="submit" loading={action.busy} disabled={disabled}>{saveLabel}</Button>
      </div>
    </form>
  </Modal>
}

export function ApprovalDeadlineDialog({ record, path, reference, fulfillmentDate, onClose, onSaved }) {
  const [deadline, setDeadline] = useState(manilaInput(record.approvalDeadline))
  const action = useProjectAction()
  return <FormDialog title="Edit approval deadline" description={reference} action={action} onClose={onClose}
    saveLabel="Save deadline" onSubmit={() => action.perform(
      async () => (await apiRequest(path + '/approval-deadline', { method:'PATCH', body:{ ...version(record), approvalDeadline:dateInput(deadline) } })).data,
      'Approval deadline saved.', onSaved,
    )}>
    <FormField label="Approval deadline (Manila)" type="datetime-local" value={deadline} max={manilaInput(fulfillmentDate) || undefined} onChange={setDeadline}/>
  </FormDialog>
}

const badgeTone = {
  RECEIVED:'Assigned', UNDER_REVIEW:'Pending', SUPPLIER_SOURCING:'Assigned', COSTING:'Assigned', FOR_APPROVAL:'Pending Approval',
  READY_FOR_SUBMISSION:'Available', SUBMITTED:'Assigned', UNDER_EVALUATION:'Pending', PARTIALLY_AWARDED:'Partial',
  AWARDED:'Approved', NOT_AWARDED:'Cancelled', EXPIRED:'Expired', REVISED:'Inactive', REJECTED:'Cancelled', ACCEPTED:'Approved',
  OUT_FOR_DELIVERY:'In Transit', READY_FOR_DELIVERY:'Available', DELIVERED:'Received', PENDING_APPROVAL:'Pending Approval',
}
export function StateBadge({ status }) {
  return <Badge tone={badgeTone[status]}>{label(status)}</Badge>
}

export function ProjectRef({ row, id = row.id, children }) {
  return <Link to={projectLink(id)} className={linkStyle}>{children || row.rfq?.rfqNumber || row.reference}</Link>
}

export function Section({ title, action, children, className = '' }) {
  return <Card className={'min-w-0 p-4 sm:p-5 ' + className}>
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <h2 className="font-display text-base font-bold tracking-tight">{title}</h2>{action}
    </div>
    {children}
  </Card>
}

export function Rows({ rows, columns, emptyTitle = 'No records yet', emptyDescription, ...props }) {
  return <DataTable searchLabel="Search records" rows={rows} columns={columns} emptyTitle={emptyTitle} emptyDescription={emptyDescription || 'Records appear here as the project progresses.'} {...props}/>
}

export function downloadBlob(blob, filename) {
  const href = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = href
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(href), 5000)
}

export function ExportActions({ path, reference, includeWord = true }) {
  const action = useProjectAction()
  async function save(format, preview = false) {
    const popup = preview ? window.open('', '_blank') : null
    if (popup) popup.opener = null
    const result = await action.perform(async () => {
      if (preview && !popup) throw Error('Allow pop-ups to open the A4 print preview.')
      if (format === 'excel') {
        const layout = await valueFrom(path + '/excel')
        downloadXlsx(reference + '.xlsx', [layout.companyName, layout.title, layout.reference].filter(Boolean), [
          [layout.recipient], [layout.address], ...layout.details, [], layout.excelColumns || layout.columns,
          ...(layout.excelRows || layout.rows), [], ...layout.totals, ...layout.terms,
        ])
      } else {
        const blob = await request(path + '/' + format, { responseType: 'blob' })
        if (popup) {
          const url = URL.createObjectURL(blob)
          popup.location.replace(url)
          setTimeout(() => URL.revokeObjectURL(url), 120000)
        } else downloadBlob(blob, reference + '.' + format)
      }
      return true
    })
    if (!result) popup?.close()
  }
  return <div className="space-y-2">
    <div className="flex flex-wrap gap-2">
      <Button type="button" size="sm" variant="secondary" icon={FileDown} disabled={action.busy} onClick={() => save('pdf')}>PDF</Button>
      {includeWord && <Button type="button" size="sm" variant="secondary" disabled={action.busy} onClick={() => save('docx')}>Word</Button>}
      <Button type="button" size="sm" variant="secondary" disabled={action.busy} onClick={() => save('excel')}>Excel</Button>
      <Button type="button" size="sm" variant="secondary" icon={Printer} disabled={action.busy} onClick={() => save('pdf', true)}>Print A4</Button>
    </div>
    <ErrorLine message={action.error}/>
  </div>
}
