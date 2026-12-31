import { gcm } from '@noble/ciphers/aes.js'

const utf8 = new TextEncoder()
const decoder = new TextDecoder('utf-8', { fatal: true })
const encode = bytes => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
const decode = text => Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0))
let keys = null
const links = new Map()

// History writes and link rendering are synchronous. Each new URL gets a
// fresh nonce, including repeated visits to the same page.
function seal(key, context, target) {
  const nonce = crypto.getRandomValues(new Uint8Array(12))
  const encrypted = gcm(key, nonce, utf8.encode(context)).encrypt(utf8.encode(target))
  const bytes = new Uint8Array(nonce.length + encrypted.length)
  bytes.set(nonce)
  bytes.set(encrypted, nonce.length)
  return encode(bytes)
}

export function setUrlKeys(value) {
  links.clear()
  if (!value) {
    keys = null
    return
  }
  const page = decode(value.page), api = decode(value.api)
  if (page.length !== 32 || api.length !== 32) throw Error('Invalid URL keys.')
  keys = { page, api }
  // Also cover an initial visit through an existing readable bookmark.
  if (typeof window !== 'undefined' && window.location && window.history) {
    const { pathname, search, hash } = window.location
    const path = pathname + search + hash
    const address = pageAddress(path)
    if (address !== path) window.history.replaceState(window.history.state, '', address)
  }
}

export function apiAddress(target, method) {
  if (!keys || /^\/(auth|integrations\/v1)(?:[/?]|$)/i.test(target)) return target
  return '/r1/' + seal(keys.api, 'api:v1:' + method.toUpperCase(), target)
}

const internal = path => /^\/(?!\/)/.test(path) && !/[\\\x00-\x1f\x7f]/.test(path)
const publicPath = path => /^\/(?:login(?:[/?#]|$)|p\/)/i.test(path)

export function pageAddress(path) {
  if (!keys || !internal(path) || publicPath(path)) return path
  return '/p/' + seal(keys.page, 'page:v1', path)
}

// Reuse rendered anchors during re-renders. Browser history and API calls
// still get fresh ciphertext on each navigation or request.
export function linkAddress(path) {
  if (!keys || !internal(path) || publicPath(path)) return path
  if (links.has(path)) return links.get(path)
  if (links.size >= 512) links.delete(links.keys().next().value)
  const address = pageAddress(path)
  links.set(path, address)
  return address
}

export function openPage(pathname) {
  if (!keys || !/^\/p\/[A-Za-z0-9_-]{39,16000}$/.test(pathname)) return null
  try {
    const token = pathname.slice(3)
    const bytes = decode(token)
    if (encode(bytes) !== token) return null
    const cipher = gcm(keys.page, bytes.subarray(0, 12), utf8.encode('page:v1'))
    const target = decoder.decode(cipher.decrypt(bytes.subarray(12)))
    return internal(target) && !publicPath(target) ? target : null
  } catch {
    return null
  }
}

// Keep router matches, relative navigation, filters and unsaved-change
// blockers on the real route. Only the browser history uses encrypted paths.
export function pageLocation(location = window.location) {
  const target = openPage(location.pathname)
  return target ? new URL(target, location.origin) : location
}

export function routerWindow(browser) {
  const { history } = browser
  return {
    document: browser.document,
    get sessionStorage() { return browser.sessionStorage },
    addEventListener: browser.addEventListener.bind(browser),
    removeEventListener: browser.removeEventListener.bind(browser),
    get location() {
      const { pathname, search, hash, origin, href } = pageLocation(browser.location)
      return {
        pathname, search, hash, origin, href,
        assign: url => browser.location.assign(pageAddress(url)),
        replace: url => browser.location.replace(pageAddress(url)),
      }
    },
    history: {
      get state() { return history.state },
      go: delta => history.go(delta),
      pushState: (state, title, url) => history.pushState(state, title, pageAddress(url)),
      replaceState: (state, title, url) => history.replaceState(state, title, pageAddress(url)),
    },
  }
}
