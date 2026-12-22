import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Archive, ArchiveRestore, CheckCircle2, Ellipsis, FilePlus2, FileText, Pencil, Trash2 } from 'lucide-react'
import { ActionMenu, Button, IconButton, Modal } from '../../components/ui.jsx'
import { trackingRequest } from './documentTracking.js'

export function DocumentError({ message, onRetry }) {
  return <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
    <span>{message}</span>
    {onRetry && <Button variant="secondary" size="sm" onClick={onRetry}>Try again</Button>}
  </div>
}

const mutations = {
  issue: { title: 'Issue document', message: 'Save the PDF and workbook for this revision. Future changes require a correction.', label: 'Issue document' },
  correction: { title: 'Create correction draft', message: 'The correction gets its own number and retains a link to this document.', label: 'Create correction' },
  archive: { title: 'Archive document', message: 'You can restore it from the Archived list.', label: 'Archive' },
  restore: { title: 'Restore document', message: 'The document will return to the active list.', label: 'Restore' },
  delete: { title: 'Delete document', message: 'This permanently deletes the document and its item rows.', label: 'Delete' },
}

export function DocumentActions({ record, onChanged, onDeleted, detail = false, navigationState }) {
  const navigate = useNavigate()
  const [action, setAction] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const correctionKey = useRef(null)
  const path = `/documents/${record.id}`
  const open = () => navigate(path, { state: navigationState })
  const items = detail ? [] : [{ label: 'Open document', icon: FileText, onSelect: open }]
  if (record.imported) return detail ? null : <Button size="sm" variant="secondary" onClick={open}>Open</Button>

  function choose(value) { setError(''); setAction(value) }
  const issuanceSupported = Object.hasOwn(record, 'issuedAt')
  if (!record.issuedAt) {
    items.push({ label: 'Edit', icon: Pencil, onSelect: () => navigate(`${path}/edit`, { state: navigationState }) })
    if (issuanceSupported && !record.archivedAt && !record.draft) items.push({ label: 'Issue document', icon: CheckCircle2, onSelect: () => choose('issue') })
  }
  if (issuanceSupported && (record.issuedAt || record.sourceDelivery || record.billingStatement)) {
    items.push({ label: 'Create correction', icon: FilePlus2, onSelect: () => choose('correction') })
  }
  items.push(record.archivedAt ? { label: 'Restore', icon: ArchiveRestore, onSelect: () => choose('restore') }
    : { label: 'Archive', icon: Archive, onSelect: () => choose('archive') })
  if (!record.issuedAt && !record.sourceDelivery && !record.billingStatement) {
    items.push({ separator: true }, { label: 'Delete', icon: Trash2, danger: true, onSelect: () => choose('delete') })
  }

  async function confirm() {
    setBusy(true)
    setError('')
    try {
      if (action === 'delete') {
        await trackingRequest(path, { method: 'DELETE', params: { version: record.version } })
      } else if (action === 'issue') {
        await trackingRequest(`${path}/issue`, { method: 'POST', body: { version: record.version }, timeoutMs: 250_000 })
      } else if (action === 'correction') {
        const keyScope = `${record.id}:${record.version}`
        if (correctionKey.current?.scope !== keyScope) correctionKey.current = { scope: keyScope, key: crypto.randomUUID() }
        const { data } = await trackingRequest(`${path}/corrections`, {
          method: 'POST', body: { version: record.version, requestId: correctionKey.current.key },
        })
        correctionKey.current = null
        setAction(null)
        navigate(`/documents/${data.id}/edit`, { state: navigationState })
        return
      } else {
        await trackingRequest(`${path}/archive`, { method: 'PATCH', body: { archived: action === 'archive', version: record.version } })
      }
      setAction(null)
      if (action === 'delete' && onDeleted) onDeleted()
      else onChanged?.()
    } catch (failure) {
      setError(failure.message)
    } finally { setBusy(false) }
  }

  const change = mutations[action]
  return <>
    <ActionMenu trigger={detail ? <Button variant="secondary" icon={Ellipsis}>Actions</Button> : <IconButton icon={Ellipsis} label={`Actions for ${record.number || 'document'}`} />} items={items} />
    {change && <Modal open onOpenChange={open => { if (!open && !busy) setAction(null) }} title={change.title}
      description={change.message} footer={<><Button variant="secondary" disabled={busy} onClick={() => setAction(null)}>Cancel</Button>
        <Button variant={action === 'delete' ? 'danger' : 'primary'} loading={busy} onClick={confirm}>{change.label}</Button></>}>
      <div className="font-semibold">{record.number || 'Document'}</div>
      <div className="mt-1 text-sm subtle">{record.clientName}</div>
      {error && <div className="mt-4"><DocumentError message={error} /></div>}
    </Modal>}
  </>
}
