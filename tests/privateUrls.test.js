import { createDecipheriv, randomBytes } from 'node:crypto'
import { afterEach, expect, it, vi } from 'vitest'
import { apiAddress, linkAddress, openPage, pageAddress, pageLocation, routerWindow, setUrlKeys } from '../src/lib/privateUrls.js'
import { apiRequest, setAccessToken } from '../src/lib/api.js'

const keys = () => ({ page: randomBytes(32).toString('base64url'), api: randomBytes(32).toString('base64url') })
const site = 'https://inventory.test'
const target = '/documents/clients/client-id?q=Office+Printer&folder=123#items'

afterEach(() => {
  setAccessToken(null)
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

it('protects the complete route, retains bookmarks across sign-in and rejects changed or foreign links', () => {
  const account = keys()
  setUrlKeys(account)
  const link = pageAddress(target)
  const anchor = linkAddress(target)
  expect(linkAddress(target)).toBe(anchor)
  expect(openPage(anchor)).toBe(target)
  expect(link).toMatch(/^\/p\/[\w-]+$/)
  expect(pageAddress(target)).not.toBe(link)
  expect(pageAddress('/login')).toBe('/login')
  expect(pageAddress(link)).toBe(link)
  expect(openPage(link)).toBe(target)
  expect(openPage(link + 'x')).toBeNull()
  expect(pageLocation(new URL(link, site)).searchParams.get('q')).toBe('Office Printer')
  setAccessToken(null)
  expect(openPage(link)).toBeNull()
  setUrlKeys(keys())
  expect(openPage(link)).toBeNull()
  expect(linkAddress(target)).not.toBe(anchor)
  setUrlKeys({ ...keys(), page: account.page })
  expect(openPage(link)).toBe(target)
})

it('keeps router state and filters on initial load, navigation and back', () => {
  const browser = new EventTarget()
  browser.location = new URL(target, site)
  browser.history = {
    state: { idx: 1 },
    replaceState(state, title, url) { this.state = state; browser.location = new URL(url, site) },
    pushState(state, title, url) { this.replaceState(state, title, url) }
  }
  vi.stubGlobal('window', browser)
  setUrlKeys(keys())
  const router = routerWindow(browser)
  const first = browser.location
  expect(first.pathname).toMatch(/^\/p\//)
  expect(first.search).toBe('')
  expect(router.history.state.idx).toBe(1)
  router.history.pushState({ idx: 2 }, '', '/products/item-id/edit')
  expect(router.location.pathname).toBe('/products/item-id/edit')
  expect(browser.location.pathname).not.toContain('item-id')
  browser.location = first
  expect(router.location.href).toBe(site + target)
})

it('encrypts the API path and query for the session and HTTP method without changing the body', async () => {
  const pair = keys()
  const fetch = vi.fn().mockResolvedValue(new Response(null, { status: 204 }))
  vi.stubGlobal('fetch', fetch)
  setAccessToken('token', 'user', pair)
  await apiRequest('/products/id', { method: 'PUT', params: { warehouse: 'private' }, body: { name: 'Example' } })
  const [url, options] = fetch.mock.calls[0]
  const path = new URL(url, site)
  expect(path.search).toBe('')
  expect(path.pathname).toMatch(/^\/api\/r1\/[\w-]+$/)
  expect(options.headers.Authorization).toBe('Bearer token')
  expect(options.body).toBe('{"name":"Example"}')
  const payload = Buffer.from(path.pathname.split('/').pop(), 'base64url')
  const decipher = createDecipheriv('aes-256-gcm', Buffer.from(pair.api, 'base64url'), payload.subarray(0, 12))
  decipher.setAAD(Buffer.from('api:v1:PUT'))
  decipher.setAuthTag(payload.subarray(-16))
  expect(Buffer.concat([decipher.update(payload.subarray(12, -16)), decipher.final()]).toString())
    .toBe('/products/id?warehouse=private')
  expect(apiAddress('/auth/logout', 'POST')).toBe('/auth/logout')
})

it('refuses to send credentials from a non-HTTPS production page', async () => {
  vi.stubEnv('PROD', true)
  vi.stubGlobal('window', { location: new URL('http://inventory.test') })
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  await expect(apiRequest('/auth/login', { method: 'POST' })).rejects.toMatchObject({ status: 0 })
  expect(fetch).not.toHaveBeenCalled()
})
