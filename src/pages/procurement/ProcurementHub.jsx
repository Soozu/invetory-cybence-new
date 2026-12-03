import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { CalendarDays, ChevronLeft, ChevronRight, ClipboardCheck, FilePlus2, Plus } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Button, Card, EmptyState, InfoGrid, PageHeader, SearchInput } from '../../components/ui.jsx'
import ServerTable from '../../components/ServerTable.jsx'
import AttachmentPanel from '../../components/AttachmentPanel.jsx'
import { useInventory } from '../../context/InventoryContext.jsx'
import { downloadXlsx } from '../../lib/export.js'
import {
  ErrorLine, FormDialog, FormField, ProjectRef, Resource, Rows, Section, StateBadge, downloadBlob, filingStatuses, formatCell, idOptions,
  label, labelsFor, linkStyle, manilaDate, manilaInput, manilaStamp, manilaToday, money,
  projectLink, projectsPath, request, useProjectAction, useProjectData, valueFrom, viewable,
} from './ProjectUi.jsx'

const dateFilter = { dateFrom: '', dateTo: '' }
const metrics = [
  ['totalRfqs','Total RFQs'], ['activeRfqs','Active RFQs'], ['pendingQuotations','Pending quotations'], ['submittedQuotations','Submitted quotations'],
  ['awardedProjects','Awarded projects'], ['unsuccessfulQuotations','Unsuccessful quotations'], ['upcomingSubmissions','Due within 7 days'],
  ['abcValue','ABC value',true], ['quotationValue','Quotation value',true], ['awardedValue','Awarded value',true], ['estimatedProfit','Estimated gross profit',true],
  ['pendingPurchaseOrders','Pending purchase orders'], ['pendingSupplierDeliveries','Pending supplier deliveries'],
  ['outstandingDeliveries','Outstanding client deliveries'], ['overdueTransactions','Overdue deadlines'],
]
const projectColumns = [
  { key: 'reference', label: 'Tracking number', render: row => <><ProjectRef row={row}/><span className="mt-1 block text-xs subtle">{row.officialReference}</span></> },
  { key: 'title', label: 'Project', render: row => <span className="block min-w-40 font-semibold">{row.title}</span> },
  { key: 'client', label: 'Client', render: row => row.client.name },
  { key: 'deadline', label: 'Submission', render: row => <span className="whitespace-nowrap">{manilaStamp(row.submissionDeadline)}</span> },
  { key: 'status', label: 'Status', render: row => <StateBadge status={row.status}/> },
  { key: 'abc', label: 'ABC', render: row => <span className="font-semibold tabular-nums">{money(row.abc)}</span> },
]

function DateRange({ filters, setFilters }) {
  return <>
    <FormField label="RFQ intake from" type="date" value={filters.dateFrom} max={filters.dateTo || undefined} onChange={dateFrom => setFilters(current => ({ ...current, dateFrom, page: 1 }))}/>
    <FormField label="RFQ intake through" type="date" value={filters.dateTo} min={filters.dateFrom || undefined} onChange={dateTo => setFilters(current => ({ ...current, dateTo, page: 1 }))}/>
  </>
}

function DashboardMetrics({ data }) {
  return <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
    {metrics.filter(([key]) => data[key] != null).map(([key,title,currency]) => <Card key={key} className="min-w-0 border-l-2 border-l-brand-300 px-4 py-3">
      <p className="text-xs font-medium subtle">{title}</p>
      <p className={'mt-1.5 break-words font-display text-lg font-extrabold tracking-tight tabular-nums ' + (key === 'overdueTransactions' && data[key] > 0 ? 'text-rose-600 dark:text-rose-400' : '')}>
        {currency ? money(data[key]) : data[key]}
      </p>
    </Card>)}
  </div>
}

function DeadlineQueue({ rows }) {
  if (!rows.length) return <EmptyState icon={CalendarDays} title="No upcoming deadlines" description="Open RFQ, approval and delivery deadlines will appear here."/>
  return <ul className="divide-y divide-[var(--border)]">
    {rows.map(row => {
      const documentPath = row.referenceType === 'PurchaseRequest' ? 'purchase-requests' : 'purchase-orders'
      return <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0">
        <div>{row.projectId ? <>
          <ProjectRef row={row} id={row.projectId}>{row.label}</ProjectRef><p className="mt-0.5 text-xs subtle">{row.client} · {row.reference}</p>
        </> : <Link className={linkStyle} to={'/procurement/' + documentPath + '/' + row.referenceId}>{row.label}</Link>}</div>
        <div className="text-right text-xs"><p>{manilaStamp(row.date)}</p><p className={'mt-1 ' + (row.overdue ? 'text-rose-600' : 'subtle')}>{row.overdue ? 'Overdue' : row.days ? 'In ' + row.days + ' days' : 'Today'}</p></div>
      </li>
    })}
  </ul>
}

export function ProcurementOverview() {
  const { user } = useInventory()
  const [filters, setFilters] = useState(dateFilter)
  const overview = useProjectData('/overview', { dateFrom: filters.dateFrom, dateTo: filters.dateTo })
  return <>
    <PageHeader title="Procurement overview" subtitle="Client RFQs, deadlines, awards and fulfillment." actions={
      viewable(user, 'CREATE') && <Link className="inline-flex h-9 items-center gap-2 rounded-[10px] bg-brand-600 px-4 text-sm font-semibold text-white hover:bg-brand-700" to={projectsPath + '/new'}><Plus size={16}/>Record RFQ</Link>
    }/>
    <Card className="mb-4 grid gap-3 p-4 sm:grid-cols-[200px_200px_1fr]"><DateRange filters={filters} setFilters={setFilters}/></Card>
    <Resource state={overview}>{data => <div className="space-y-5">
      <DashboardMetrics data={data.metrics}/>
      <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Section title="Monthly RFQ performance">
          {data.monthly.length ? <div className="h-72" aria-label="Monthly counts of received, awarded and unsuccessful RFQs">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.monthly} margin={{ left: -24, right: 8, top: 10, bottom: 4 }}>
                <CartesianGrid vertical={false} stroke="var(--border)"/>
                <XAxis dataKey="month" tick={{ fill: 'var(--muted)', fontSize: 11 }} axisLine={false} tickLine={false}/>
                <YAxis allowDecimals={false} tick={{ fill: 'var(--muted)', fontSize: 11 }} axisLine={false} tickLine={false}/>
                <Tooltip cursor={{ fill: 'var(--hover)' }} contentStyle={{ background: 'var(--surface)', color: 'var(--text)', borderColor: 'var(--border)' }}/>
                <Bar dataKey="received" name="Received" fill="#315CCF" radius={[3,3,0,0]} maxBarSize={52} isAnimationActive={false}/>
                <Bar dataKey="awarded" name="Awarded" fill="#0F8C73" radius={[3,3,0,0]} maxBarSize={52} isAnimationActive={false}/>
                <Bar dataKey="unsuccessful" name="Unsuccessful" fill="#C16A2E" radius={[3,3,0,0]} maxBarSize={52} isAnimationActive={false}/>
              </BarChart>
            </ResponsiveContainer>
          </div> : <EmptyState icon={ClipboardCheck} title="No RFQs in this date range"/>}
          {data.monthly.length > 0 && <div className="flex flex-wrap gap-4 text-xs subtle"><span className="border-l-4 border-[#315CCF] pl-2">Received</span><span className="border-l-4 border-[#0F8C73] pl-2">Awarded</span><span className="border-l-4 border-[#C16A2E] pl-2">Unsuccessful</span></div>}
        </Section>
        <Section title="Upcoming deadlines" action={<Link className={linkStyle + ' text-xs'} to="/procurement/calendar">Open calendar</Link>}><DeadlineQueue rows={data.upcoming}/></Section>
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Section title="Procurement status">
          {data.statuses.length ? <ul className="grid gap-2 sm:grid-cols-2">{data.statuses.map(row => <li key={row.status} className="flex items-center justify-between gap-2 rounded-lg bg-[var(--surface-muted)] px-3 py-2"><StateBadge status={row.status}/><span className="text-sm font-bold">{row.count}</span></li>)}</ul> : <p className="text-sm subtle">No projects in this period.</p>}
        </Section>
        <Section title="Top clients">
          {data.clients.length ? <ul className="divide-y divide-[var(--border)]">{data.clients.map(row => <li key={row.id} className="flex items-center justify-between gap-2 py-2 text-sm">
            <Link className={linkStyle} to={'/procurement/clients/' + row.id}>{row.client}</Link><span className="whitespace-nowrap">{money(row.value)} <small className="subtle">· {row.count} RFQ{row.count !== 1 && 's'}</small></span>
          </li>)}</ul> : <p className="text-sm subtle">Client awards will appear here.</p>}
        </Section>
        <Section title="Supplier performance">
          <Rows pageSize={5} rows={data.suppliers} columns={[{ key:'supplier', label:'Supplier' },{ key:'orders', label:'Orders' },{ key:'accepted', label:'Units accepted' },
            { key:'onTimeRate', label:'On time', render: row => row.onTimeRate == null ? '—' : row.onTimeRate + '%' }]}/>
        </Section>
        <Section title="Recent activity">
          {data.activity.length ? <ul className="divide-y divide-[var(--border)]">{data.activity.map(row => <li key={row.id} className="py-2.5 text-sm">
            <ProjectRef row={row} id={row.projectId}>{row.description}</ProjectRef><p className="mt-1 text-xs subtle">{[row.user && row.user.firstName + ' ' + row.user.lastName, manilaStamp(row.createdAt)].filter(Boolean).join(' · ')}</p>
          </li>)}</ul> : <p className="text-sm subtle">Activity will appear after the first RFQ is recorded.</p>}
        </Section>
      </div>
    </div>}</Resource>
  </>
}

export function ProcurementProjects() {
  const { user } = useInventory()
  const [filters, setFilters] = useState({ ...dateFilter, search: '', status: '', warehouse: '', by: 'receivedOn', sortOrder: 'desc', page: 1 })
  const options = useProjectData('/options')
  const projects = useProjectData('/projects', filters)
  const update = (key, value) => setFilters(current => ({ ...current, [key]: value, page: 1 }))
  return <>
    <PageHeader title="Client RFQs" subtitle="Track each request from intake through award and completion." actions={
      viewable(user, 'CREATE') && <Link to={projectsPath + '/new'} className="inline-flex h-9 items-center gap-2 rounded-[10px] bg-brand-600 px-4 text-sm font-semibold text-white hover:bg-brand-700"><FilePlus2 size={16}/>Record RFQ</Link>
    }/>
    <Card className="mb-4 space-y-3 p-4">
      <div className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <FormField label="Search RFQs" value={filters.search} onChange={value => update('search', value)} placeholder="Tracking number, reference, title or client" maxLength={120}/>
        <FormField label="Status" value={filters.status} onChange={value => update('status', value)} options={labelsFor(filingStatuses)} placeholder="All statuses"/>
        <FormField label="Warehouse" value={filters.warehouse} onChange={value => update('warehouse', value)} options={idOptions(options.data?.warehouses)} placeholder="All warehouses"/>
      </div>
      <div className="grid gap-3 sm:grid-cols-4">
        <DateRange filters={filters} setFilters={setFilters}/>
        <FormField label="Sort by" value={filters.by} onChange={value => update('by', value)} options={[
          { value:'receivedOn', label:'Intake date' },{ value:'submissionDeadline', label:'Submission deadline' },{ value:'title', label:'Project' },{ value:'status', label:'Status' },{ value:'abc', label:'ABC' },
        ]}/>
        <FormField label="Order" value={filters.sortOrder} onChange={value => update('sortOrder', value)} options={[{ value:'desc', label:'Descending' },{ value:'asc', label:'Ascending' }]}/>
      </div>
    </Card>
    <Resource state={projects}>{(rows, response) => <ServerTable rows={rows} columns={projectColumns} pagination={response.pagination}
      onPage={page => setFilters(current => ({ ...current, page }))} emptyTitle="No RFQs match" emptyDescription="Change your filters or record a client RFQ."/>}</Resource>
  </>
}

function monthRange(month, offset = 0) {
  const [year, at] = month.split('-').map(Number)
  const begin = new Date(Date.UTC(year, at - 1 + offset, 1))
  const end = new Date(Date.UTC(year, at + offset, 0))
  return { from: begin.toISOString().slice(0,10), to: end.toISOString().slice(0,10), weekday: begin.getUTCDay(), days: end.getUTCDate(), month: begin.toISOString().slice(0,7) }
}

export function ProcurementCalendar() {
  const [month, setMonth] = useState(manilaToday().slice(0,7))
  const [selectedDay, setSelectedDay] = useState(null)
  const [editedOffsets, setOffsets] = useState(null)
  const action = useProjectAction()
  const range = monthRange(month)
  const calendar = useProjectData('/calendar', { from: range.from, to: range.to })
  const shift = offset => { setMonth(monthRange(month, offset).month); setSelectedDay(null) }
  return <>
    <PageHeader title="Procurement calendar" subtitle="All deadline times use Asia/Manila."/>
    <Resource state={calendar}>{data => {
      const offsets = editedOffsets ?? data.offsets
      const agenda = selectedDay ? data.rows.filter(row => manilaInput(row.date).slice(0,10) === selectedDay) : data.rows
      return <div className="space-y-4">
        <Section title={new Intl.DateTimeFormat('en-PH', { month:'long', year:'numeric', timeZone:'Asia/Manila' }).format(new Date(range.from))}
          action={<><Button type="button" size="sm" variant="secondary" icon={ChevronLeft} onClick={() => shift(-1)} aria-label="Previous month"/>
            <Button type="button" size="sm" variant="secondary" onClick={() => { setMonth(manilaToday().slice(0,7)); setSelectedDay(null) }}>This month</Button>
            <Button type="button" size="sm" variant="secondary" icon={ChevronRight} onClick={() => shift(1)} aria-label="Next month"/></>}>
          <div className="hidden grid-cols-7 overflow-hidden rounded-lg border divider md:grid">
            {['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(day => <div className="bg-[var(--surface-muted)] px-2 py-2 text-center text-xs font-semibold subtle" key={day}>{day}</div>)}
            {Array.from({ length: range.weekday }, (_, index) => <div className="min-h-16 border-t divider bg-[var(--surface-muted)]" key={'blank-' + index}/>)}
            {Array.from({ length: range.days }, (_, index) => {
              const date = month + '-' + String(index + 1).padStart(2,'0')
              const entries = data.rows.filter(row => manilaInput(row.date).slice(0,10) === date)
              return <button type="button" key={date} aria-label={manilaDate(date) + ', ' + entries.length + ' deadlines'} aria-pressed={selectedDay === date}
                onClick={() => setSelectedDay(current => current === date ? null : date)} className={'min-h-20 border-r border-t divider p-2 text-left align-top text-xs hover:bg-[var(--hover)] focus-visible:outline focus-visible:outline-brand-500 ' + (selectedDay === date ? 'bg-brand-50 dark:bg-brand-500/10' : '')}>
                <span className={date === manilaToday() ? 'font-bold text-brand-700 dark:text-brand-400' : 'font-semibold'}>{index + 1}</span>
                {entries.slice(0,2).map(entry => <span key={entry.id} className={'mt-1 block truncate ' + (entry.overdue ? 'text-rose-600' : 'subtle')} title={entry.label}>{entry.label}</span>)}
                {entries.length > 2 && <span className="mt-1 block subtle">+{entries.length - 2}</span>}
              </button>
            })}
          </div>
          <div className="mt-4"><DeadlineQueue rows={agenda}/></div>
        </Section>
        <Section title="My in-app reminders">
          <div className="flex flex-wrap gap-4 text-sm">{[[7,'7 days before'],[3,'3 days before'],[1,'1 day before'],[0,'On the due date'],[-1,'Overdue']].map(([offset,title]) => <label key={offset} className="flex items-center gap-2"><input type="checkbox" checked={offsets.includes(offset)} onChange={event => setOffsets(event.target.checked ? [...offsets,offset] : offsets.filter(value => value !== offset))}/>{title}</label>)}</div>
          <div className="mt-4"><Button type="button" size="sm" disabled={editedOffsets === null} loading={action.busy} onClick={() => action.perform(
            () => valueFrom('/reminders', { method:'PUT', body:{ offsets } }), 'Reminder preferences saved.', () => { setOffsets(null); calendar.reload() },
          )}>Save reminders</Button></div>
          <ErrorLine message={action.error}/>
        </Section>
      </div>
    }}</Resource>
  </>
}

export function ProcurementReports() {
  const { user } = useInventory()
  const catalog = useProjectData('/reports')
  const choices = useProjectData('/options')
  const clients = useProjectData('/clients', { limit: 100 })
  const [filters, setFilters] = useState({ ...dateFilter, client: '', project: '', supplier: '', status: '', page: 1 })
  const [kind, setKind] = useState('rfqs')
  const projectChoices = useProjectData('/projects', { client: filters.client, limit: 100 })
  const verifiedKind = catalog.data?.find(row => row.id === kind)?.id
  const report = useProjectData(verifiedKind && '/reports/' + verifiedKind, filters)
  const action = useProjectAction()
  const update = (key, value) => setFilters(current => ({ ...current, [key]: value, ...(key === 'client' && { project:'' }), page: 1 }))
  async function exportReport(format) {
    await action.perform(async () => {
      if (format === 'pdf') {
        const pdf = await request('/reports/' + verifiedKind, { params:{ ...filters, format:'pdf' }, responseType:'blob' })
        downloadBlob(pdf, verifiedKind + '.pdf')
        return
      }
      const response = await request('/reports/' + verifiedKind, { params: { ...filters, export: 'true' } })
      const headers = response.columns.map(column => column.label)
      const rows = response.data.map(row => response.columns.map(column => column.label.endsWith('(PHP)') && row[column.key] != null
        ? Number(row[column.key]) : formatCell(row[column.key])))
      downloadXlsx(verifiedKind + '.xlsx', headers, rows)
    })
  }
  return <>
    <PageHeader title="Procurement reports" subtitle="Filter by client, project, supplier, status or RFQ intake date."/>
    <Resource state={catalog}>{reports => <>
      <Card className="mb-4 grid items-end gap-3 p-4 sm:grid-cols-2 xl:grid-cols-4">
        <FormField label="Report" value={kind} onChange={value => { setKind(value || 'rfqs'); setFilters(current => ({ ...current, page:1 })) }} options={idOptions(reports, 'title')}/>
        <FormField label="Client" value={filters.client} onChange={value => update('client', value)} options={idOptions(clients.data)} placeholder="All clients"/>
        <FormField label="Project" value={filters.project} onChange={value => update('project', value)} options={idOptions(projectChoices.data, 'title')} placeholder="All projects"/>
        <FormField label="Supplier" value={filters.supplier} onChange={value => update('supplier', value)} options={idOptions(choices.data?.suppliers, 'companyName')} placeholder="All suppliers"/>
        <FormField label="Status" value={filters.status} onChange={value => update('status', value)} options={labelsFor(filingStatuses)} placeholder="All statuses"/>
        <DateRange filters={filters} setFilters={setFilters}/>
        {viewable(user,'EXPORT') && <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" size="sm" disabled={!report.data || action.busy} onClick={() => exportReport('excel')}>Excel</Button>
          <Button type="button" variant="secondary" size="sm" disabled={!report.data || action.busy} onClick={() => exportReport('pdf')}>PDF</Button>
          <Button type="button" variant="secondary" size="sm" disabled={!report.data} onClick={() => window.print()}>Print preview</Button>
        </div>}
      </Card>
      <ErrorLine message={action.error}/>
      {verifiedKind && <Resource state={report}>{(rows, response) => <div className="procurement-report">
        <h2 className="mb-3 font-display text-lg font-bold">{response.title}</h2>
        <ServerTable rows={rows} columns={response.columns.map(column => ({ ...column,
          render: row => column.label.endsWith('(PHP)') ? money(row[column.key]) : formatCell(row[column.key]) }))}
          pagination={response.pagination} onPage={page => setFilters(current => ({ ...current, page }))} emptyTitle="No matching report records"/>
      </div>}</Resource>}
    </>}</Resource>
  </>
}

const clientFields = {
  name:'Organization or agency', division:'DepEd division', department:'Department or office', schoolName:'School',
  contactPerson:'Contact person', position:'Position', email:'Email', telephone:'Telephone',
  classification:'Client classification', address:'Complete address', notes:'Notes',
}

function ClientDialog({ current, onClose, onSaved }) {
  const [form, setForm] = useState(() => Object.fromEntries(Object.keys(clientFields).map(key => [key,current?.[key] ?? ''])))
  const action = useProjectAction()
  return <FormDialog title={current ? 'Edit client' : 'Add client'} onClose={onClose} action={action} saveLabel="Save client" onSubmit={() => action.perform(
    () => valueFrom('/clients' + (current ? '/' + current.id : ''), { method:current ? 'PATCH' : 'POST', body:form }),
    'Client saved.', onSaved,
  )}>
    <div className="grid gap-3 sm:grid-cols-2">{Object.entries(clientFields).map(([key,title]) => <FormField key={key} label={title} value={form[key]}
      required={key === 'name'} type={key === 'email' ? 'email' : key === 'telephone' ? 'tel' : 'text'} multiline={['address','notes'].includes(key)}
      className={['address','notes'].includes(key) ? 'sm:col-span-2' : ''} onChange={value => setForm(current => ({ ...current, [key]:value }))}/>)}</div>
  </FormDialog>
}

export function ProcurementClients() {
  const { user } = useInventory()
  const [filters, setFilters] = useState({ search:'', page:1 })
  const [adding, setAdding] = useState(false)
  const clients = useProjectData('/clients', filters)
  return <>
    <PageHeader title="Procuring entities" subtitle="Search the shared Cybence client directory and open client procurement history."
      actions={viewable(user, 'CLIENTS') && <Button type="button" icon={Plus} onClick={() => setAdding(true)}>Add client</Button>}/>
    <div className="mb-4 max-w-lg"><SearchInput value={filters.search} onChange={search => setFilters({ search, page:1 })} placeholder="Search client, school, division or address"/></div>
    <Resource state={clients}>{(rows, response) => <ServerTable rows={rows} columns={[
      { key:'name', label:'Organization', render: row => <Link to={'/procurement/clients/' + row.id} className={linkStyle}>{row.name}</Link> },
      { key:'division', label:'Division' },{ key:'contactPerson', label:'Contact person' },{ key:'classification', label:'Classification' },{ key:'address', label:'Address' },
    ]} pagination={response.pagination} onPage={page => setFilters(current => ({ ...current, page }))} emptyTitle="No clients match"/>}</Resource>
    {adding && <ClientDialog onClose={() => setAdding(false)} onSaved={() => { setAdding(false); clients.reload() }}/>}
  </>
}

export function ProcurementClientDetail() {
  const { clientId } = useParams()
  const { user } = useInventory()
  const [editing, setEditing] = useState(false)
  const client = useProjectData('/clients/' + clientId)
  return <>
    <Link className={linkStyle + ' mb-4 inline-block text-sm'} to="/procurement/clients">Procuring entities</Link>
    <Resource state={client}>{row => <>
      <PageHeader title={row.name} subtitle={row.address || undefined} actions={viewable(user,'CLIENTS') && <Button onClick={() => setEditing(true)}>Edit client</Button>}/>
      <div className="space-y-4">
        <Section title="Contact and classification"><InfoGrid items={Object.entries(clientFields).filter(([key]) => !['address','name'].includes(key)).map(([key,title]) => [title,row[key]])}/></Section>
        <Section title="RFQ history"><Rows rows={row.projects} columns={projectColumns}/></Section>
        <Section title="Customer purchase orders"><Rows rows={row.orders} columns={[
          { key:'number', label:'Customer PO', render: order => <Link className={linkStyle} to={projectLink(order.projectId, 'customer-pos')}>{order.number}</Link> },
          { key:'poDate', label:'Date', render: order => manilaDate(order.poDate) },{ key:'status', label:'Status', render: order => <StateBadge status={order.status}/> },
          { key:'total', label:'Awarded amount', render: order => money(order.total) },
        ]}/></Section>
        <Section title="Delivery history"><Rows rows={row.deliveries} columns={[
          { key:'number', label:'Delivery', render: delivery => <Link className={linkStyle} to={projectLink(delivery.order.projectId, 'deliveries')}>{delivery.number}</Link> },
          { key:'scheduledAt', label:'Scheduled', render: delivery => manilaStamp(delivery.scheduledAt) },{ key:'status', label:'Status', render: delivery => <StateBadge status={delivery.status}/> },
        ]}/></Section>
        {row.documents?.length > 0 && <Section title="Document Tracking history"><Rows rows={row.documents} columns={[
          { key:'number', label:'Document', render:document => <Link className={linkStyle} to={'/documents/' + document.id}>{document.number || label(document.type)}</Link> },
          { key:'type', label:'Type', render:document => label(document.type) },{ key:'date', label:'Document date', render:document => manilaDate(document.date) },
        ]}/></Section>}
        <AttachmentPanel entityType="ProjectClient" entityId={row.id}/>
      </div>
      {editing && <ClientDialog current={row} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); client.reload() }}/>}
    </>}</Resource>
  </>
}
