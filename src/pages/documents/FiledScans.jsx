import { useRef, useState } from 'react'
import { pageLocation } from '../../lib/privateUrls.js'
import { Link, useSearchParams } from 'react-router-dom'
import { Download, FileText, X } from 'lucide-react'
import ServerPagination from '../../components/ServerPagination.jsx'
import { Button, EmptyState, LoadingSkeleton } from '../../components/ui.jsx'
import { downloadAttachment } from '../../services/attachmentService.js'
import { labels, documentDate, trackingPath, useTrackingResource } from './documentTracking.js'
import { selectedType, updateFilters } from './documentLibrary.js'
import { FileMark, LibraryTools } from './LibraryTools.jsx'
import { DocumentError } from './DocumentActions.jsx'

export default function FiledScans() {
  const [query, setQuery] = useSearchParams()
  const [busy, setBusy] = useState(null)
  const [error, setError] = useState('')
  const results = useRef(null)
  const q = query.get('q') || ''
  const type = selectedType(query)
  const view = query.get('view') || 'active'
  const clientId = query.get('clientId')
  const client = useTrackingResource(clientId ? '/clients/' + encodeURIComponent(clientId) : null)
  const { data, loading, error:loadError, reload } = useTrackingResource(trackingPath('/scans', {
    q, type, view, clientId, page:query.get('page'),
  }))
  function update(changes) {
    const next = updateFilters(new URLSearchParams(pageLocation().search), changes, 'active')
    setQuery(next, { replace: true })
  }
  async function download(attachment) {
    setBusy(attachment.id)
    setError('')
    try { await downloadAttachment(attachment) }
    catch (failure) { setError(failure.message) }
    finally { setBusy(null) }
  }
  return <section className="panel overflow-clip [container:files/inline-size] [--gutter:clamp(.9rem,2cqi,1.5rem)]" aria-label="Filed scans">
    <LibraryTools scans q={q} type={type} view={view} counts={data?.typeCounts} total={data?.pagination.total} onChange={update}>
      {clientId && <button type="button" title="Show all clients" onClick={() => update({ clientId: '' })}>
        <span className="sr-only">Clear client filter</span>{client.data?.data?.name || 'Selected client'}<X aria-hidden="true" size={14} />
      </button>}
    </LibraryTools>
    <p className="border-y divider bg-[var(--surface-muted)] px-[var(--gutter)] py-2.5 text-[13px] subtle">
      Open a client to preview, replace or archive a scan.
    </p>
    {error && <p role="alert" className="p-4 text-sm text-rose-600">{error}</p>}
    <div className="document-results scroll-mt-20" ref={results} tabIndex={-1} aria-busy={loading}>
      {loading ? <LoadingSkeleton rows={4}/> : loadError ? <DocumentError message={loadError} onRetry={reload}/> :
        data?.data.length ? <ul aria-label="Filed scans">{data.data.map(({ client, attachment, type, reference, date }) =>
          <li key={attachment.id} className="library-file library-scan">
            <FileMark type={type} />
            <div className="library-identity">
              <strong>{labels[type]} <span className="inline-block max-w-full">{reference}</span></strong>
              <span className="library-meta">{date ? documentDate({ date }) : 'Undated'} · Version {attachment.version}{attachment.confidential && ' · Confidential'}</span>
            </div>
            <div className="library-client">
              <Link to={'/procurement/clients/' + client.id} className="font-semibold text-[var(--accent)] hover:underline">{client.name}</Link>
              <span className="library-meta">{[client.customerCode && 'ID ' + client.customerCode, client.address].filter(Boolean).join(' · ')}</span>
            </div>
            <div className="library-file-actions">
              {attachment.archivedAt ? <span className="subtle">Archived</span> :
                <Button size="sm" variant="secondary" icon={Download} loading={busy === attachment.id} disabled={!!busy}
                  title="Download" aria-label={'Download ' + reference} onClick={() => download(attachment)}><span>Download</span></Button>}
            </div>
          </li>)}</ul> : <EmptyState icon={FileText} title="No scans here" description="Check the filters or use Scan to file a paper copy."/>}
      {data?.pagination.totalPages > 1 && <ServerPagination pagination={data.pagination} page={data.pagination.page} onChange={page => {
        update({ page })
        results.current.focus({ preventScroll: true })
        results.current.scrollIntoView({ behavior: 'instant' })
      }}/>}
    </div>
  </section>
}
