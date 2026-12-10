const DEFAULT_API_URL = import.meta.env.DEV ? 'http://localhost:5000/api' : '/api'
const API_URL = (import.meta.env.VITE_API_URL || DEFAULT_API_URL).replace(/\/$/, '')
let session = { accessToken: null, userId: null, refreshPromise: null }

export class ApiError extends Error {
  constructor(status, message, errors = []) {
    super(message)
    this.status = status
    this.errors = errors
  }
}

const REQUEST_TIMEOUT_MS = 15000

async function fetchWithTimeout(url, options = {}, timeoutMs = REQUEST_TIMEOUT_MS) {
  const controller = new AbortController()
  const timeout = globalThis.setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(url, { ...options, signal: controller.signal })
  } catch (error) {
    if (error?.name === 'AbortError') throw new ApiError(0, 'The server took too long to respond. Please try again.')
    throw error
  } finally {
    globalThis.clearTimeout(timeout)
  }
}

export const apiOrigin = API_URL.replace(/\/api$/, '')
export const assetUrl = value => value?.startsWith('/uploads/') ? `${apiOrigin}${value}` : value || ''
export const setAccessToken = (accessToken, userId = null) => {
  if (accessToken && !userId) throw new ApiError(502, 'The server returned an incomplete sign-in response.')
  session = { accessToken, userId, refreshPromise: null }
}

const sessionChanged = () => new ApiError(401, 'The signed-in account changed. Sign in again to continue.')

async function parseResponse(response) {
  let payload
  try { payload = await response.json() }
  catch {
    if (response.ok) throw new ApiError(502, 'The server returned an invalid response. Please try again.')
    payload = {}
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    if (response.ok) throw new ApiError(502, 'The server returned an invalid response. Please try again.')
    payload = {}
  }
  if (!response.ok) throw new ApiError(response.status, payload.message || `Request failed (${response.status}).`, payload.errors || [])
  return payload
}

export async function refreshSession() {
  const current = session
  if (!current.refreshPromise) current.refreshPromise = fetchWithTimeout(`${API_URL}/auth/refresh`, {
    method: 'POST', credentials: 'include'
  }).then(parseResponse).then(payload => {
    if (current !== session) throw sessionChanged()
    const refreshed = payload.data
    if (typeof refreshed?.accessToken !== 'string' || !refreshed.accessToken || !refreshed.user?.id) {
      throw new ApiError(502, 'The server returned an invalid session response. Please try again.')
    }
    if (current.userId && current.userId !== refreshed.user.id) throw sessionChanged()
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
    throw new ApiError(0, 'Cannot connect to the TechStock API. Check that the backend and MySQL are running.')
  }).finally(() => { current.refreshPromise = null })
  return current.refreshPromise
}

export async function apiRequest(path, { method = 'GET', body, params, retry = true, responseType = 'json', timeoutMs } = {}) {
  const query = params ? `?${new URLSearchParams(Object.entries(params).filter(([, value]) => value !== '' && value !== null && value !== undefined)).toString()}` : ''
  const current = session
  const { accessToken, userId } = current
  const headers = { ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}) }
  if (body !== undefined && !(body instanceof FormData)) headers['Content-Type'] = 'application/json'
  let response
  try {
    response = await fetchWithTimeout(`${API_URL}${path}${query}`, {
      method, headers, credentials: 'include', body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body)
    }, timeoutMs)
  } catch (error) {
    if (error instanceof ApiError) throw error
    throw new ApiError(0, 'Cannot connect to the TechStock API. Check that the backend and MySQL are running.')
  }
  if (response.status === 401 && retry && userId && !path.startsWith('/auth/')) {
    if (current !== session) throw sessionChanged()
    await refreshSession()
    if (current !== session) throw sessionChanged()
    return apiRequest(path, { method, body, params, retry: false, responseType, timeoutMs })
  }
  if (response.ok && responseType === 'blob') return response.blob()
  if (response.status === 204) return null
  return parseResponse(response)
}
