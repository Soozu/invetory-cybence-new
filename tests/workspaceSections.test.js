import { expect, it, vi } from 'vitest'
import { canOpenWorkspacePage, permittedNavigation, workspaceLanding } from '../src/lib/navigation.js'
import { createWorkspaceLoader, sectionsForLocation, shellSections } from '../src/lib/workspaceSections.js'

function deferred() {
  let resolve
  const promise = new Promise(done => { resolve = done })
  return { promise, resolve }
}

it('requests only the projection groups needed by the current route and shell', () => {
  expect(shellSections).toEqual(['notifications', 'settings'])
  expect(sectionsForLocation('/Procurement/Purchase-Orders/po-1/Edit/')).toEqual(['orders', 'catalog', 'suppliers', 'warehouses', 'settings'])
  expect(sectionsForLocation('/inventory/transfers')).toEqual(['transfers', 'catalog', 'warehouses', 'settings'])
  expect(sectionsForLocation('/inventory/serial-numbers')).toEqual([])
  expect(sectionsForLocation('/assets/asset-1')).toEqual([])
  expect(sectionsForLocation('/documents/doc-1')).toEqual(['catalog', 'warehouses'])
  expect(sectionsForLocation('/reports')).toEqual(['warehouses', 'catalog', 'suppliers'])
})

it('deduplicates pending groups and leaves unrequested legacy response fields out of state', async () => {
  const pendingCatalog = deferred()
  const fetchSections = vi.fn().mockReturnValueOnce(pendingCatalog.promise).mockResolvedValueOnce({ orders: ['po-1'], users: ['unrelated'] })
  const apply = vi.fn()
  const workspace = createWorkspaceLoader(fetchSections, apply)

  const catalog = workspace.load(['catalog'])
  const order = workspace.load(['catalog', 'orders'])
  expect(fetchSections.mock.calls).toEqual([[['catalog']], [['orders']]])
  pendingCatalog.resolve({ products: ['product-1'], logs: ['unrelated'] })
  await expect(catalog).resolves.toEqual({ products: ['product-1'] })
  await expect(order).resolves.toEqual({ products: ['product-1'], orders: ['po-1'] })
  expect(apply).toHaveBeenCalledWith({ orders: ['po-1'] })
  expect(apply).toHaveBeenCalledWith({ products: ['product-1'] })
  expect(apply).toHaveBeenCalledTimes(2)
})

it('prevents a late pre-write read from overwriting a refreshed group', async () => {
  const early = deferred(), latest = deferred()
  const apply = vi.fn()
  const workspace = createWorkspaceLoader(vi.fn().mockReturnValueOnce(early.promise).mockReturnValueOnce(latest.promise), apply)
  const initialLoad = workspace.load(['catalog', 'warehouses'])
  const postWrite = workspace.load(['catalog'], true)
  latest.resolve({ products: ['new'] })
  await postWrite
  early.resolve({ products: ['old'], warehouses: ['same warehouse'] })
  await initialLoad
  expect(apply.mock.calls).toEqual([[{ products: ['new'] }], [{ warehouses: ['same warehouse'] }]])
})

it('discards responses belonging to a previously signed-in account', async () => {
  const stale = deferred()
  const apply = vi.fn()
  const workspace = createWorkspaceLoader(vi.fn().mockReturnValueOnce(stale.promise).mockResolvedValueOnce({ orders: ['current'] }), apply)
  const oldAccount = workspace.load(['orders'])
  const rejection = expect(oldAccount).rejects.toThrow('signed-in account changed')
  workspace.reset()
  await workspace.load(['orders'])
  stale.resolve({ orders: ['prior'] })
  await rejection
  expect(apply.mock.calls).toEqual([[{ orders: ['current'] }]])
})

it('finds a permitted landing or the profile fallback', () => {
  const reporter = { role: 'Viewer', permissions: ['reports.VIEW'] }
  const groups = [{ items: [{ path: '/' }, { path: '/inventory/stock' }, { path: '/reports' }] }]
  expect(canOpenWorkspacePage(reporter, '/')).toBeFalsy()
  expect(canOpenWorkspacePage(reporter, '/Reports/')).toBe(true)
  expect(workspaceLanding(permittedNavigation(groups, reporter, new Set()))).toBe('/reports')
  expect(workspaceLanding(permittedNavigation(groups, reporter, new Set(['/reports'])))).toBe('/profile')
})
