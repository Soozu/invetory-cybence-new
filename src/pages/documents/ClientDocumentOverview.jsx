import { useState } from 'react'
import { Download, Eye, Link2 } from 'lucide-react'
import ServerTable from '../../components/ServerTable.jsx'
import { Badge, Button, Card, LoadingSkeleton, Modal } from '../../components/ui.jsx'
import { DocumentError } from './DocumentActions.jsx'
import { SearchField, SortField } from './TrackingFilters.jsx'
import { downloadExport, trackingRequest, useTrackingResource } from './documentTracking.js'

const fields = [
  ['documentNumber', 'Doc #'], ['quoteNumber', 'Quote #'], ['projectReference', 'Project reference'],
  ['documentType', 'Type'], ['company', 'Company'], ['date', 'Date'], ['amount', 'Amount'],
]

function LinkedFile({ file, openFile, busy }) {
  const pdf = file.mimeType === 'application/pdf'
  const previewable = pdf || file.mimeType.startsWith('image/')
  const label = pdf ? 'Open PDF' : previewable ? 'Preview image' : 'Download file'
  return <Button size="sm" variant="secondary" icon={previewable ? Eye : Download} disabled={busy}
    onClick={() => openFile(file, previewable)}>{label}</Button>
}

function LinkArchivePdf({ entry, folder, close, saved }) {
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const files = useTrackingResource(`/archive?${new URLSearchParams({ folder, page, q: query, pdf: 'true' })}`)

  async function link(documentId) {
    setBusy(true)
    setError('')
    try {
      await trackingRequest(`/archive/register/${entry.id}/link`, { method: 'PATCH', body: { documentId } })
      saved()
    } catch (failure) { setError(failure.message) }
    finally { setBusy(false) }
  }

  return <Modal open title="Link an archived PDF" description={[entry.documentType, entry.date, entry.documentNumber].filter(Boolean).join(' · ')}
    width="max-w-3xl" onOpenChange={open => { if (!open && !busy) close() }}>
    <form className="mb-3 flex gap-2" onSubmit={event => { event.preventDefault(); setPage(1); setQuery(search.trim()) }}>
      <input className="field min-w-0 flex-1" aria-label="Search PDFs in this folder" type="search" maxLength={120} value={search} onChange={event => setSearch(event.target.value)} />
      <Button type="submit" variant="secondary">Search</Button>
    </form>
    {error && <DocumentError message={error} />}
    {files.loading ? <LoadingSkeleton rows={3} /> : files.error
      ? <DocumentError message={files.error} onRetry={files.reload} />
      : files.data && <ServerTable rows={files.data.data}
        columns={[
          { key: 'name', label: 'PDF' },
          { key: 'action', label: 'Actions', render: file => <Button size="sm" variant="secondary" disabled={busy}
            onClick={() => link(file.id)}>Link PDF</Button> },
        ]} pagination={files.data.pagination} onPage={setPage} emptyTitle="No PDFs on this page" />}
  </Modal>
}

export default function ClientDocumentOverview({ folder, openFile, busy }) {
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [documentType, setDocumentType] = useState('')
  const [fileStatus, setFileStatus] = useState('')
  const [sort, setSort] = useState('')
  const [page, setPage] = useState(1)
  const [exporting, setExporting] = useState(false)
  const [linking, setLinking] = useState(null)
  const [error, setError] = useState('')
  const params = new URLSearchParams({ folder, q: query, page })
  if (fileStatus) params.set('fileStatus', fileStatus)
  if (documentType) params.set('documentType', documentType)
  if (sort) params.set('sort', sort)
  const register = useTrackingResource(`/archive/register?${params}`, 8_000)

  async function exportExcel() {
    setExporting(true)
    setError('')
    try {
      const blob = await trackingRequest(`/archive/register/export?${new URLSearchParams({ folder })}`, { responseType: 'blob', timeoutMs: 60_000 })
      downloadExport({ blob, filename: (folder.replace(/[^a-z0-9-]+/gi, '-') || 'Unfiled') + '-overview.xlsx' })
    } catch (failure) { setError(failure.message) }
    finally { setExporting(false) }
  }

  return <>
    <Card className="mb-4 p-4">
      <form className="flex flex-wrap items-end gap-3" onSubmit={event => { event.preventDefault(); setPage(1); setQuery(search.trim()) }}>
        <SearchField label="Search overview" value={search} onChange={setSearch} placeholder="Reference, company, or document type" />
        <label className="block text-xs font-semibold">Document type
          <input className="field mt-1.5 block" value={documentType} maxLength={180} placeholder="All document types"
            onChange={event => { setDocumentType(event.target.value); setPage(1) }} />
        </label>
        <label className="block text-xs font-semibold">File status
          <select className="field mt-1.5 block min-w-36" value={fileStatus} onChange={event => { setFileStatus(event.target.value); setPage(1) }}>
            <option value="">All file statuses</option><option value="linked">File linked</option>
            <option value="deleted">File deleted</option><option value="unlinked">No linked file</option>
          </select>
        </label>
        <SortField name="Document type" date="Document date" value={sort} defaultLabel="Recently added"
          onChange={value => { setSort(value); setPage(1) }} />
        <Button type="submit" variant="secondary">Search</Button>
        <Button type="button" variant="ghost" onClick={() => {
          setSearch(''); setQuery(''); setDocumentType(''); setFileStatus(''); setPage(1)
        }}>Clear filters</Button>
        <Button type="button" variant="secondary" icon={Download} loading={exporting} onClick={exportExcel}>Export Excel</Button>
      </form>
    </Card>
    {error && <DocumentError message={error} />}
    {register.loading ? <LoadingSkeleton rows={4} /> : register.error
      ? <DocumentError message={register.error} onRetry={register.reload} />
      : register.data && <ServerTable rows={register.data.data} pagination={register.data.pagination} onPage={setPage}
        emptyTitle="No register entries found" emptyDescription="Save a scan to add a new entry, or try a different search."
        columns={[
          ...fields.map(([key, label]) => ({ key, label, render: row => row[key] || '—' })),
          { key: 'document', label: 'File', render: row => row.document
            ? <LinkedFile file={row.document} openFile={openFile} busy={busy} />
            : <div className="flex flex-wrap items-center gap-2">
              {row.fileDeletedAt && <Badge tone="Lost">File deleted</Badge>}
              <Button size="sm" variant="secondary" icon={Link2} onClick={() => setLinking(row)}>Link PDF</Button>
            </div> },
        ]} />}
    {linking && <LinkArchivePdf entry={linking} folder={folder} close={() => setLinking(null)}
      saved={() => { setLinking(null); register.reload() }} />}
  </>
}
