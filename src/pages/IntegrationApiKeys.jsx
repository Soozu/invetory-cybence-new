import { useEffect, useId, useState } from 'react'
import { Badge, Button, Card, Modal, SectionHeading } from '../components/ui.jsx'
import ServerPagination from '../components/ServerPagination.jsx'
import { useInventory } from '../context/InventoryContext.jsx'
import { apiOrigin } from '../lib/api.js'
import { errorText } from '../lib/errors.js'
import { createIntegrationKey, listIntegrationKeys, revokeIntegrationKey } from '../services/systemService.js'

const statusLabel = {
  ACTIVE: 'Active',
  REVOKED: 'Revoked',
  EXPIRED: 'Expired',
  WAREHOUSE_UNAVAILABLE: 'Warehouse unavailable',
}
const expiryLabel = value => new Date(value).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' })

function CreateKeyDialog({ warehouses, onClose, onCreated }) {
  const fieldId = useId()
  const [name, setName] = useState('')
  const [scope, setScope] = useState(warehouses.length ? 'WAREHOUSE' : 'CATALOG')
  const [warehouseId, setWarehouseId] = useState('')
  const [expiresInDays, setExpiresInDays] = useState(90)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [issued, setIssued] = useState(null)
  const [copyMessage, setCopyMessage] = useState('')
  const needsWarehouse = scope === 'WAREHOUSE'

  async function create(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const { data } = await createIntegrationKey({
        name: name.trim(), scope, expiresInDays, ...(needsWarehouse ? { warehouseId } : {}),
      })
      setIssued(data)
      onCreated()
    } catch (failure) {
      setError(errorText(failure))
    } finally {
      setBusy(false)
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(issued.apiKey)
      setCopyMessage('API key copied.')
    } catch {
      setCopyMessage('Select and copy the API key manually.')
    }
  }

  return <Modal open onOpenChange={open => { if (!open && !busy) onClose() }}
    title={issued ? 'API key created' : 'Create API key'}
    description={issued ? 'Copy this key now. The full key is shown only once.' : 'Choose which data this system can read.'}>
    {issued ? <div className="space-y-4">
      <label className="block text-sm font-semibold">API key
        <input className="field mt-1.5 w-full font-mono" value={issued.apiKey} readOnly autoComplete="off" spellCheck={false}
          onFocus={event => event.currentTarget.select()}/>
      </label>
      {copyMessage && <p role="status" className="text-sm subtle">{copyMessage}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onClose}>Done</Button>
        <Button type="button" onClick={copy}>Copy API key</Button>
      </div>
    </div> : <form className="space-y-4" onSubmit={create}>
      <label className="block text-sm font-semibold">System name
        <input className="field mt-1.5 w-full" value={name} onChange={event => setName(event.target.value)}
          placeholder="e.g. Sales portal" required maxLength={100} disabled={busy}/>
      </label>
      <div>
        <label className="block text-sm font-semibold" htmlFor={fieldId + '-scope'}>Access</label>
        <select id={fieldId + '-scope'} className="field mt-1.5 w-full" value={scope}
          onChange={event => setScope(event.target.value)} disabled={busy}>
          <option value="CATALOG">Product catalog</option>
          <option value="WAREHOUSE" disabled={!warehouses.length}>Warehouse inventory</option>
        </select>
        {!warehouses.length && <p className="mt-1.5 text-xs subtle">Warehouse inventory access requires an active warehouse.</p>}
      </div>
      {needsWarehouse && <div>
        <label className="block text-sm font-semibold" htmlFor={fieldId + '-warehouse'}>Warehouse</label>
        <select id={fieldId + '-warehouse'} className="field mt-1.5 w-full" value={warehouseId}
          onChange={event => setWarehouseId(event.target.value)} required disabled={busy}>
          <option value="">Choose a warehouse</option>
          {warehouses.map(warehouse => <option key={warehouse.id} value={warehouse.id}>{warehouse.name}</option>)}
        </select>
      </div>}
      <div>
        <label className="block text-sm font-semibold" htmlFor={fieldId + '-expiration'}>Expires in</label>
        <select id={fieldId + '-expiration'} className="field mt-1.5 w-full" value={expiresInDays}
          onChange={event => setExpiresInDays(Number(event.target.value))} disabled={busy}>
          <option value={30}>30 days</option>
          <option value={90}>90 days</option>
          <option value={365}>1 year</option>
        </select>
      </div>
      {error && <p role="alert" className="text-sm text-rose-600">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="secondary" disabled={busy} onClick={onClose}>Cancel</Button>
        <Button type="submit" loading={busy} disabled={!name.trim() || (needsWarehouse && !warehouseId)}>Create API key</Button>
      </div>
    </form>}
  </Modal>
}

export default function IntegrationApiKeys({ refresh }) {
  const { warehouses } = useInventory()
  const activeWarehouses = warehouses.filter(warehouse => warehouse.status === 'Operational')
  const [page, setPage] = useState(1)
  const [revision, setRevision] = useState(0)
  const [result, setResult] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const [revoke, setRevoke] = useState(null)
  const [revoking, setRevoking] = useState(false)
  const [revokeError, setRevokeError] = useState('')
  const endpoint = new URL((apiOrigin || '') + '/api/integrations/v1/', window.location.origin).href

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    listIntegrationKeys(page).then(keys => {
      if (active) setResult(keys)
    }).catch(failure => {
      if (active) setError(errorText(failure))
    }).finally(() => {
      if (active) setLoading(false)
    })
    return () => { active = false }
  }, [page, revision, refresh])

  async function confirmRevocation() {
    setRevoking(true)
    setRevokeError('')
    try {
      await revokeIntegrationKey(revoke.id)
      setRevoke(null)
      setRevision(value => value + 1)
    } catch (failure) {
      setRevokeError(errorText(failure))
    } finally {
      setRevoking(false)
    }
  }

  return <Card className="mt-5 overflow-hidden">
    <div className="space-y-4 p-5">
      <SectionHeading title="Integration API keys" subtitle="Give another system read access to products or to stock in one warehouse."
        action={<Button type="button" onClick={() => setCreateOpen(true)}>Create API key</Button>}/>
      <div>
        <dl className="grid gap-3 rounded-xl border divider bg-[var(--surface-muted)] p-3 text-xs">
          <div><dt className="font-semibold">Product catalog</dt><dd className="mt-1 break-all"><code>GET {endpoint}products</code></dd></div>
          <div><dt className="font-semibold">Warehouse inventory</dt><dd className="mt-1 break-all"><code>GET {endpoint}inventory</code></dd></div>
        </dl>
        <p className="mt-2 text-xs subtle">Send <code>X-API-Key: YOUR_API_KEY</code> from your server. Filter by <code>sku</code> or paginate with <code>page</code> and <code>limit</code>.</p>
      </div>
    </div>
    {loading ? <p role="status" className="border-t divider px-5 py-4 text-sm subtle">Loading API keys…</p>
      : error ? <div className="flex flex-wrap items-center gap-3 border-t divider px-5 py-4">
        <p role="alert" className="text-sm text-rose-600">{error}</p>
        <Button size="sm" variant="secondary" onClick={() => setRevision(value => value + 1)}>Try again</Button>
      </div> : !result?.data.length ? <p className="border-t divider px-5 py-4 text-sm subtle">No integration keys yet.</p>
        : <>
          <div className="overflow-x-auto border-t divider">
            <table className="w-full min-w-[580px] text-left text-sm">
              <thead className="table-head">
                <tr>{['System', 'Access', 'Expires', 'Status'].map(label => <th key={label} className="px-5 py-2.5 text-xs font-semibold" scope="col">{label}</th>)}
                  <th scope="col"><span className="sr-only">Actions</span></th></tr>
              </thead>
              <tbody>{result.data.map(key => <tr className="table-row border-t divider" key={key.id}>
                <th scope="row" className="px-5 py-3 text-left font-semibold break-words">
                  {key.name}<span className="mt-1 block font-mono text-xs font-normal subtle">••••{key.suffix}</span>
                </th>
                <td className="px-5 py-3">{key.scope === 'CATALOG' ? 'Product catalog' : key.warehouse?.name || 'Warehouse unavailable'}</td>
                <td className="px-5 py-3">{expiryLabel(key.expiresAt)}</td>
                <td className="px-5 py-3"><Badge>{statusLabel[key.status]}</Badge></td>
                <td className="px-5 py-3 text-right">{!key.revokedAt && key.status !== 'EXPIRED' && <Button type="button" size="sm" variant="secondary"
                  aria-label={'Revoke ' + key.name} onClick={() => { setRevokeError(''); setRevoke(key) }}>Revoke</Button>}</td>
              </tr>)}</tbody>
            </table>
          </div>
          {result.pagination.totalPages > 1 && <ServerPagination pagination={result.pagination} page={page} onChange={setPage}/>}
        </>}
    {createOpen && <CreateKeyDialog warehouses={activeWarehouses} onClose={() => setCreateOpen(false)}
      onCreated={() => { setPage(1); setRevision(value => value + 1) }}/>}
    {revoke && <Modal open onOpenChange={open => { if (!open && !revoking) setRevoke(null) }}
      title="Revoke API key" description={'Requests using this key for ' + revoke.name + ' will be denied.'}>
      {revokeError && <p role="alert" className="mb-4 text-sm text-rose-600">{revokeError}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="secondary" disabled={revoking} onClick={() => setRevoke(null)}>Cancel</Button>
        <Button type="button" variant="danger" loading={revoking} onClick={confirmRevocation}>Revoke API key</Button>
      </div>
    </Modal>}
  </Card>
}
