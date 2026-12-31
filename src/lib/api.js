import { errorText, safeRequestId, validationIssues } from './errors.js'
import { apiAddress, setUrlKeys } from './privateUrls.js'

const DEFAULT_API_URL = import.meta.env.DEV ? 'http://localhost:5000/api' : '/api'
const API_URL = (import.meta.env.VITE_API_URL || DEFAULT_API_URL).replace(/\/$/, '')
let session = { accessToken: null, userId: null, refreshPromise: null }

export class ApiError extends Error {
  constructor(status, message, errors = [], requestId, requestKind) {
    super(errorText({ status, message, errors, requestId, requestKind }))
    this.status = status
    this.errors = status === 500 ? [] : validationIssues(errors)
    this.requestId = safeRequestId(requestId)
    this.requestKind = requestKind
  }
}

const REQUEST_TIMEOUT_MS = 15000
const RETRY_AFTER_REFRESH = Symbol('retry after refresh')
const SESSION_ENDPOINT = /^\/auth\/(?:login|logout|refresh)\/?(?:[?#]|$)/i

async function fetchWithTimeout(url, options, readResponse, timeoutMs = REQUEST_TIMEOUT_MS, requestKind) {
  if (import.meta.env.PROD) {
    const secure = location => location.protocol === 'https:' ||
      (location.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname))
    if (!secure(window.location) || !secure(new URL(url, window.location.origin))) {
      throw new ApiError(0, 'Open the inventory system using HTTPS.')
    }
  }
  const controller = new AbortController()
  const cancel = () => controller.abort()
  options.signal?.throwIfAborted()
  options.signal?.addEventListener('abort', cancel, { once: true })
  const timeout = globalThis.setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(url, { ...options, signal: controller.signal, referrerPolicy: 'no-referrer', redirect: 'error' })
    return await readResponse(response)
  } catch (error) {
    options.signal?.throwIfAborted()
    if (controller.signal.aborted || error?.name === 'AbortError') throw new ApiError(0, 'The server took too long to respond.', [], undefined, requestKind)
    throw error
  } finally {
    globalThis.clearTimeout(timeout)
    options.signal?.removeEventListener('abort', cancel)
  }
}

export const apiOrigin = API_URL.replace(/\/api$/, '')
export const assetUrl = value => value?.startsWith('/uploads/') ? `${apiOrigin}${value}` : value || ''
export const setAccessToken = (accessToken, userId = null, urlKeys = null) => {
  if (accessToken && !userId) throw new ApiError(502, 'The server returned an incomplete sign-in response.')
  setUrlKeys(accessToken ? urlKeys : null)
  session = { accessToken, userId, refreshPromise: null }
}

const sessionChanged = () => new ApiError(401, 'The signed-in account changed. Sign in again to continue.')

async function parseResponse(response, requestKind) {
  const headerId = safeRequestId(response.headers?.get?.('X-Request-ID'))
  let payload
  try { payload = await response.json() }
  catch { payload = null }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new ApiError(response.ok ? 502 : response.status, undefined, [], headerId, requestKind)
  }
  if (!response.ok || payload.success === false) {
    throw new ApiError(response.ok ? 502 : response.status, payload.message, payload.errors, headerId || payload.requestId, requestKind)
  }
  return payload
}

export async function refreshSession() {
  const current = session
  if (!current.refreshPromise) current.refreshPromise = fetchWithTimeout(`${API_URL}/auth/refresh`, {
    method: 'POST', credentials: 'include'
  }, response => parseResponse(response, 'refresh')).then(payload => {
    if (current !== session) throw sessionChanged()
    const refreshed = payload.data
    if (typeof refreshed?.accessToken !== 'string' || !refreshed.accessToken || !refreshed.user?.id) {
      throw new ApiError(502, 'The server returned an invalid session response. Please try again.')
    }
    if (current.userId && current.userId !== refreshed.user.id) throw sessionChanged()
    setUrlKeys(refreshed.urlKeys)
    current.accessToken = refreshed.accessToken
    current.userId = refreshed.user.id
    return refreshed
  }).catch(error => {
    if (error instanceof ApiError) {
      if (error.status === 401 && current === session && current.userId) {
        setAccessToken(null)
        window.dispatchEvent(new Event('techstock:session-expired'))
      }
      throw error
    }
    throw new ApiError(0)
  }).finally(() => { current.refreshPromise = null })
  return current.refreshPromise
}

export async function apiRequest(path, { method = 'GET', body, params, retry = true, responseType = 'json', timeoutMs, signal } = {}) {
  const requestKind = /^\/auth\/login\/?(?:[?#]|$)/i.test(path) ? 'login'
    : responseType === 'blob' ? 'download' : /^(GET|HEAD)$/i.test(method) ? 'read' : 'write'
  const query = params ? `?${new URLSearchParams(Object.entries(params).filter(([, value]) => value !== '' && value !== null && value !== undefined)).toString()}` : ''
  const current = session
  const { accessToken, userId } = current
  const headers = { ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}) }
  if (body !== undefined && !(body instanceof FormData)) headers['Content-Type'] = 'application/json'
  let result
  try {
    result = await fetchWithTimeout(API_URL + apiAddress(path + query, method), {
      method, headers, signal, credentials: 'include', body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body)
    }, response => {
      if (response.status === 401 && retry && userId && !SESSION_ENDPOINT.test(path)) {
        void response.body?.cancel().catch(() => {})
        return RETRY_AFTER_REFRESH
      }
      if (response.ok && responseType === 'blob') return response.blob()
      if (response.status === 204) return null
      return parseResponse(response, requestKind)
    }, timeoutMs, requestKind)
  } catch (error) {
    signal?.throwIfAborted()
    if (error instanceof ApiError) throw error
    throw new ApiError(0, undefined, [], undefined, requestKind)
  }
  if (result === RETRY_AFTER_REFRESH) {
    if (current !== session) throw sessionChanged()
    await refreshSession()
    if (current !== session) throw sessionChanged()
    return apiRequest(path, { method, body, params, retry: false, responseType, timeoutMs, signal })
  }
  return result
}
