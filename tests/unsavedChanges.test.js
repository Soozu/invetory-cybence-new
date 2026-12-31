import { createMemoryRouter } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import { createNavigationGuard } from '../src/hooks/useUnsavedScan.js'

function fixture() {
  const target = { addEventListener: vi.fn(), removeEventListener: vi.fn() }
  const setActive = vi.fn()
  const guard = createNavigationGuard(target, setActive)
  const router = createMemoryRouter([{ path: '*' }], {
    initialEntries: ['/documents', '/documents/receipts', '/inventory/stock-counts/42'],
    initialIndex: 1
  })
  const blocker = () => router.getBlocker('workspace', guard.shouldBlock)
  blocker()
  return { target, setActive, guard, router, blocker }
}

it.each([
  { action: 'Back', to: -1, path: '/documents' },
  { action: 'Forward', to: 1, path: '/inventory/stock-counts/42' },
  { action: 'push', to: '/products', path: '/products' },
  { action: 'replace', to: '/profile', path: '/profile', options: { replace: true } }
])('can decline and then confirm $action with pending edits', async ({ to, path, options }) => {
  const { guard, router, blocker } = fixture()
  const release = guard.register()
  await router.navigate(to, options)
  expect(blocker().state).toBe('blocked')
  expect(blocker().location.pathname).toBe(path)
  blocker().reset()
  expect(router.state.location.pathname).toBe('/documents/receipts')
  await router.navigate(to, options)
  blocker().proceed()
  await vi.waitFor(() => expect(router.state.location.pathname).toBe(path))
  release()
  router.dispose()
})

it('keeps one guard through nested receipt and scanner edits and releases it after save', async () => {
  const { target, setActive, guard, router, blocker } = fixture()
  const savedReceipt = guard.register()
  const closedScanner = guard.register()
  expect(target.addEventListener).toHaveBeenCalledOnce()
  const [name, warn] = target.addEventListener.mock.calls[0]
  expect(name).toBe('beforeunload')
  const event = { preventDefault: vi.fn() }
  warn(event)
  expect(event.preventDefault).toHaveBeenCalledOnce()
  expect(event.returnValue).toBe('')
  closedScanner()
  closedScanner()
  expect(target.removeEventListener).not.toHaveBeenCalled()
  await router.navigate('/products')
  expect(blocker().state).toBe('blocked')
  blocker().reset()
  savedReceipt()
  expect(target.removeEventListener).toHaveBeenCalledWith(name, warn)
  expect(setActive.mock.calls).toEqual([[true], [false]])
  await router.navigate('/documents?layout=scans')
  expect(router.state.location.pathname).toBe('/documents')
  expect(router.state.location.search).toBe('?layout=scans')
  router.dispose()
})

it('guards changes of attachment record and leaves same-record anchors alone', async () => {
  const { guard, router, blocker } = fixture()
  await router.navigate('/attachments?entityId=first')
  const release = guard.register()
  await router.navigate('/attachments?entityId=first#details')
  expect(router.state.location.hash).toBe('#details')
  await router.navigate('/attachments?entityId=second')
  expect(blocker().state).toBe('blocked')
  expect(router.state.location.search).toBe('?entityId=first')
  release()
  router.dispose()
})
