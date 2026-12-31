import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Exercise the real centralized browser client in Node; this is not visual acceptance.
describe('frontend API transport regressions', () => {
  let api, fetchMock, events
  const json = (status, value) => new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } })
  const session = (accessToken, id = 'user-a') => ({ accessToken, user: { id } })
  const success = data => json(200, { success: true, data })
  const failure = (status, message = 'Request failed') => json(status, { success: false, message, errors: [] })
  beforeEach(async () => {
    vi.resetModules()
    vi.stubEnv('VITE_API_URL', 'https://api.test/api/')
    fetchMock = vi.fn(); events = new EventTarget()
    vi.stubGlobal('fetch', fetchMock); vi.stubGlobal('window', events)
    api = await import('../src/lib/api.js')
    api.setAccessToken('old', 'user-a')
  })
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs() })

  it.each([
    { mode: 'development', dev: true, url: 'http://localhost:5000/api/auth/refresh' },
    { mode: 'production', dev: false, url: '/api/auth/refresh' }
  ])('uses the $mode API default when no URL is configured', async ({ dev, url }) => {
    vi.resetModules()
    vi.stubEnv('VITE_API_URL', undefined)
    vi.stubEnv('DEV', dev)
    const { refreshSession } = await import('../src/lib/api.js')

    fetchMock.mockResolvedValue(success(session('rotated')))
    await refreshSession()

    expect(fetchMock).toHaveBeenCalledWith(url, expect.objectContaining({
      method: 'POST',
      credentials: 'include'
    }))
  })

  it('sends credentials and only the memory token, retaining zero and false query values', async () => {
    api.setAccessToken('memory-token', 'user-a'); fetchMock.mockResolvedValue(success({ id: 'row' }))
    await api.apiRequest('/rows', { params: { page: 0, enabled: false, empty: '', nil: null, omitted: undefined } })
    expect(fetchMock.mock.calls[0][0]).toBe('https://api.test/api/rows?page=0&enabled=false')
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ credentials: 'include', headers: { Authorization: 'Bearer memory-token' } })
    expect(fetchMock.mock.calls[0][1].headers['Content-Type']).toBeUndefined()
  })
  it('cancels in-flight requests and does not start an already canceled operation', async () => {
    const controller = new AbortController()
    const request = () => api.apiRequest('/scan', { method: 'POST', signal: controller.signal })
    fetchMock.mockImplementationOnce((url, { signal }) => new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason))
    }))
    const pending = request()
    controller.abort()
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    await expect(request()).rejects.toMatchObject({ name: 'AbortError' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
  it('serializes JSON writes and surfaces backend field validation', async () => {
    fetchMock.mockResolvedValue(json(400, { success: false, message: 'Validation failed.', errors: [{ field: 'quantity', message: 'Use a positive quantity.' }] }))
    await expect(api.apiRequest('/rows', { method: 'POST', body: { quantity: -1 } })).rejects.toMatchObject({ status: 400, errors: [{ field: 'quantity', message: 'Use a positive quantity.' }] })
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ body: '{"quantity":-1}', headers: { 'Content-Type': 'application/json' } })
  })
  it('leaves multipart boundaries to fetch and retains the same body on refresh retry', async () => {
    const body = new FormData(); body.append('file', new Blob(['test']), 'test.txt')
    fetchMock.mockResolvedValueOnce(failure(401)).mockResolvedValueOnce(success(session('rotated'))).mockResolvedValueOnce(success({ id: 'uploaded' }))
    expect((await api.apiRequest('/attachments/Product/p', { method: 'POST', body })).data.id).toBe('uploaded')
    for (const index of [0, 2]) { expect(fetchMock.mock.calls[index][1].body).toBe(body); expect(fetchMock.mock.calls[index][1].headers['Content-Type']).toBeUndefined() }
    expect(fetchMock.mock.calls[2][1].headers.Authorization).toBe('Bearer rotated')
  })
  it('restores the signed-in user on startup and retries a write under that same user', async () => {
    api.setAccessToken(null)
    const body = { requestKey: 'submission-1' }
    fetchMock.mockResolvedValueOnce(success(session('startup-token', 'user-b')))
      .mockResolvedValueOnce(failure(401))
      .mockResolvedValueOnce(success(session('rotated-token', 'user-b')))
      .mockResolvedValueOnce(success({ id: 'adjustment' }))
    expect((await api.refreshSession()).user.id).toBe('user-b')
    expect((await api.apiRequest('/inventory/adjust', { method: 'POST', body })).data.id).toBe('adjustment')
    expect(fetchMock.mock.calls[1][1].headers.Authorization).toBe('Bearer startup-token')
    expect(fetchMock.mock.calls[3][1]).toMatchObject({ body: JSON.stringify(body), headers: { Authorization: 'Bearer rotated-token' } })
  })
  it('stops the pending adjustment when the shared refresh cookie belongs to another user', async () => {
    const expired = vi.fn()
    events.addEventListener('techstock:session-expired', expired)
    fetchMock.mockResolvedValueOnce(failure(401)).mockResolvedValueOnce(success(session('other-token', 'user-b')))
      .mockResolvedValueOnce(success({ id: 'should-never-be-written' }))
    await expect(api.apiRequest('/inventory/adjust', { method: 'POST', body: { requestKey: 'submission-1' } })).rejects.toMatchObject({ status: 401 })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(expired).toHaveBeenCalledOnce()
    await api.apiRequest('/rows')
    expect(fetchMock.mock.calls[2][1].headers.Authorization).toBeUndefined()
  })
  it('keeps a newly signed-in account when the previous account has a refresh in flight', async () => {
    const expired = vi.fn()
    events.addEventListener('techstock:session-expired', expired)
    let finishRefresh
    fetchMock.mockResolvedValueOnce(failure(401))
      .mockImplementationOnce(() => new Promise(resolve => { finishRefresh = resolve }))
      .mockResolvedValueOnce(success({}))
    const pending = api.apiRequest('/inventory/adjust', { method: 'POST', body: { requestKey: 'submission-1' } })
    await vi.waitFor(() => expect(finishRefresh).toBeTypeOf('function'))
    api.setAccessToken('new-login', 'user-b')
    finishRefresh(success(session('late-refresh')))
    await expect(pending).rejects.toMatchObject({ status: 401 })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(expired).not.toHaveBeenCalled()
    await api.apiRequest('/rows')
    expect(fetchMock.mock.calls[2][1].headers.Authorization).toBe('Bearer new-login')
  })
  it('does not submit a write from an unauthenticated tab under a refreshed account', async () => {
    api.setAccessToken(null)
    fetchMock.mockResolvedValueOnce(failure(401)).mockResolvedValueOnce(success(session('another-user', 'user-b')))
    await expect(api.apiRequest('/inventory/adjust', { method: 'POST', body: { requestKey: 'submission-1' } })).rejects.toMatchObject({ status: 401 })
    expect(fetchMock).toHaveBeenCalledOnce()
  })
  it('shares one in-flight refresh and resets the promise for a later refresh', async () => {
    let finish; fetchMock.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    const first = api.refreshSession(), second = api.refreshSession()
    expect(fetchMock).toHaveBeenCalledTimes(1); finish(success(session('one')))
    expect(await first).toEqual(await second)
    fetchMock.mockResolvedValueOnce(success(session('two'))); await api.refreshSession()
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
  it('refreshes and retries concurrent unauthorized requests with one refresh call', async () => {
    let finish
    fetchMock.mockImplementation(url => url.endsWith('/auth/refresh') ? new Promise(resolve => { finish = resolve }) : Promise.resolve(fetchMock.mock.calls.length <= 2 ? failure(401) : success({ id: url })))
    const first = api.apiRequest('/a'), second = api.apiRequest('/b')
    await vi.waitFor(() => expect(finish).toBeTypeOf('function'))
    finish(success(session('new'))); await Promise.all([first, second])
    expect(fetchMock.mock.calls.filter(([url]) => url.endsWith('/auth/refresh'))).toHaveLength(1)
  })
  it.each([403, 409, 429])('does not refresh a %i response', async status => {
    fetchMock.mockResolvedValue(failure(status, 'Original error'))
    await expect(api.apiRequest('/rows')).rejects.toMatchObject({ status, message: 'Original error' }); expect(fetchMock).toHaveBeenCalledOnce()
  })
  it('does not retry a 500 or expose its exception details, even when they look like ordinary text', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({
      message: 'Private failure from the warehouse server', errors: [{ field: 'name', message: 'Internal metadata' }],
      requestId: 'body-id'
    }), { status: 500, headers: { 'X-Request-ID': 'request-123' } }))
    await expect(api.apiRequest('/rows')).rejects.toMatchObject({
      status: 500, requestId: 'request-123', errors: [],
      message: 'We could not load the requested information. Try again in a moment. Request ID request-123.'
    })
    expect(fetchMock).toHaveBeenCalledOnce()
  })
  it.each([
    ['/auth/login', 'POST', 'We could not sign you in. Try again in a moment.'],
    ['/rows', 'POST', 'We could not confirm whether the change was saved. Check the record before trying again.'],
    ['/rows', 'DELETE', 'We could not confirm whether the change was saved. Check the record before trying again.']
  ])('tailors internal failures to %s %s', async (path, method, message) => {
    fetchMock.mockResolvedValue(failure(500, 'Internal server error.'))
    await expect(api.apiRequest(path, { method })).rejects.toMatchObject({ status: 500, message })
    expect(fetchMock).toHaveBeenCalledOnce()
  })
  it('does not tell users a write succeeded or failed when the session check was unavailable', async () => {
    fetchMock.mockResolvedValueOnce(failure(401)).mockResolvedValueOnce(failure(500))
    await expect(api.apiRequest('/rows', { method: 'POST' })).rejects.toMatchObject({
      status: 500, message: 'We could not check your session. Try again in a moment.'
    })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
  it.each([500, 502, 503, 504])('handles non-JSON %i failures for downloads', async status => {
    fetchMock.mockResolvedValue(new Response('<html>SQL error</html>', { status, headers: { 'X-Request-ID': 'req-42' } }))
    const error = await api.apiRequest('/download', { responseType: 'blob' }).catch(failure => failure)
    expect(error).toMatchObject({ status, errors: [], requestId: 'req-42' })
    expect(error.message).toContain('Request ID req-42.')
    expect(error.message).toContain('download the file')
    expect(error.message).not.toMatch(/html|SQL|5\d\d/i)
  })
  it('keeps actionable field validation and removes unsafe detail from an older API', async () => {
    fetchMock.mockResolvedValue(json(409, {
      message: 'PrismaClientKnownRequestError', requestId: 'req-99',
      errors: [null, { message: 'SQLSTATE[23000]: duplicate entry' }, { field: 'expectedStockUpdatedAt', message: 'Reload the balance.' }]
    }))
    await expect(api.apiRequest('/rows')).rejects.toMatchObject({
      status: 409, message: 'Reload the balance. Request ID req-99.',
      errors: [{ field: 'expectedStockUpdatedAt', message: 'Reload the balance.' }]
    })
  })
  it('rejects a failed response envelope and ignores malformed diagnostics and request IDs', async () => {
    fetchMock.mockResolvedValue(json(200, { success: false, message: { sql: 'SELECT *' }, errors: 'secret', requestId: 'unsafe /details' }))
    await expect(api.apiRequest('/rows')).rejects.toMatchObject({ status: 502, errors: [], requestId: undefined, message: expect.stringContaining('Try again') })
  })
  it('gives a connection hint when offline', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
    await expect(api.apiRequest('/rows')).rejects.toMatchObject({ status: 0, message: 'Cannot reach TechStock. Check your connection and try again.' })
    await expect(api.apiRequest('/rows', { method: 'PATCH' })).rejects.toMatchObject({ status: 0, message: expect.stringContaining('Check the record') })
  })
  it.each(['/auth/login', '/auth/logout', '/auth/refresh'])('does not refresh a rejected %s request', async path => {
    fetchMock.mockResolvedValue(failure(401))
    await expect(api.apiRequest(path, { method: 'POST' })).rejects.toMatchObject({ status: 401 })
    expect(fetchMock).toHaveBeenCalledOnce()
  })
  it('refreshes an expired token when loading the current account', async () => {
    const { getMe } = await import('../src/services/authService.js')
    fetchMock.mockResolvedValueOnce(failure(401)).mockResolvedValueOnce(success(session('rotated'))).mockResolvedValueOnce(success({ id: 'user-a' }))
    expect((await getMe()).data.id).toBe('user-a')
    expect(fetchMock.mock.calls[2][1].headers.Authorization).toBe('Bearer rotated')
  })
  it('retries a password change with the same body after refreshing the same account', async () => {
    const { changePassword } = await import('../src/services/authService.js')
    fetchMock.mockResolvedValueOnce(failure(401)).mockResolvedValueOnce(success(session('rotated'))).mockResolvedValueOnce(success(null))
    await changePassword('current-password', 'new-password')
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      'https://api.test/api/auth/change-password', 'https://api.test/api/auth/refresh', 'https://api.test/api/auth/change-password'
    ])
    expect(fetchMock.mock.calls[1][1].body).toBeUndefined()
    expect(fetchMock.mock.calls[2][1]).toMatchObject({
      method: 'POST', body: fetchMock.mock.calls[0][1].body, headers: { Authorization: 'Bearer rotated' }
    })
  })
  it('does not retry a password change if refresh switches accounts', async () => {
    const { changePassword } = await import('../src/services/authService.js')
    fetchMock.mockResolvedValueOnce(failure(401)).mockResolvedValueOnce(success(session('other-token', 'user-b')))
    await expect(changePassword('current-password', 'new-password')).rejects.toMatchObject({ status: 401 })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
  it('emits session expiry and clears the token when refresh is rejected', async () => {
    const expired = vi.fn(); events.addEventListener('techstock:session-expired', expired)
    fetchMock.mockResolvedValueOnce(failure(401)).mockResolvedValueOnce(failure(401))
    await expect(api.apiRequest('/rows')).rejects.toMatchObject({ status: 401 }); expect(expired).toHaveBeenCalledOnce()
    fetchMock.mockResolvedValueOnce(success([])); await api.apiRequest('/rows')
    expect(fetchMock.mock.calls[2][1].headers.Authorization).toBeUndefined()
  })
  it.each([429, 503])('preserves the session and original error during a temporary %i refresh failure', async status => {
    const expired = vi.fn(); events.addEventListener('techstock:session-expired', expired)
    fetchMock.mockResolvedValueOnce(failure(401)).mockResolvedValueOnce(failure(status, 'Try again later.'))
    await expect(api.apiRequest('/rows')).rejects.toMatchObject({ status, message: 'Try again later.' }); expect(expired).not.toHaveBeenCalled()
    fetchMock.mockResolvedValueOnce(success([])); await api.apiRequest('/rows')
    expect(fetchMock.mock.calls[2][1].headers.Authorization).toBe('Bearer old')
  })
  it('preserves the session during an offline refresh and permits a later retry', async () => {
    const expired = vi.fn(); events.addEventListener('techstock:session-expired', expired)
    fetchMock.mockResolvedValueOnce(failure(401)).mockRejectedValueOnce(new TypeError('offline'))
    await expect(api.apiRequest('/rows')).rejects.toMatchObject({ status: 0 }); expect(expired).not.toHaveBeenCalled()
    fetchMock.mockResolvedValueOnce(success(session('recovered'))); await api.refreshSession()
  })
  it('retries a request at most once and preserves errors from that retry', async () => {
    fetchMock.mockResolvedValueOnce(failure(401)).mockResolvedValueOnce(success(session('new'))).mockResolvedValueOnce(failure(409, 'Stock changed.'))
    await expect(api.apiRequest('/rows')).rejects.toMatchObject({ status: 409, message: 'Stock changed.' }); expect(fetchMock).toHaveBeenCalledTimes(3)
  })
  it('rejects malformed successful JSON and incomplete refresh responses as transport errors', async () => {
    fetchMock.mockResolvedValueOnce(new Response('<html>proxy response</html>', { status: 200 }))
    await expect(api.apiRequest('/rows')).rejects.toMatchObject({ status: 502 })
    fetchMock.mockResolvedValueOnce(success({})); await expect(api.refreshSession()).rejects.toMatchObject({ status: 502 })
  })
  it('downloads successful blobs while retaining JSON errors from denied downloads', async () => {
    fetchMock.mockResolvedValueOnce(new Response('document bytes', { status: 200 }))
    expect(await (await api.apiRequest('/files/f', { responseType: 'blob' })).text()).toBe('document bytes')
    fetchMock.mockResolvedValueOnce(failure(403, 'Access denied.'))
    await expect(api.apiRequest('/files/f', { responseType: 'blob' })).rejects.toMatchObject({ status: 403, message: 'Access denied.' })
  })
  it('bounds requests with an abort timeout', async () => {
    vi.useFakeTimers()
    fetchMock.mockImplementation((url, { signal }) => new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))))
    const assertion = expect(api.apiRequest('/rows')).rejects.toMatchObject({ status: 0, message: expect.stringContaining('too long') })
    await vi.advanceTimersByTimeAsync(15000); await assertion; expect(vi.getTimerCount()).toBe(0)
  })
  it.each(['json', 'blob', 'refresh'])('keeps the deadline during a stalled %s response body', async responseType => {
    vi.useFakeTimers()
    fetchMock.mockImplementation((url, { signal }) => Promise.resolve(new Response(new ReadableStream({
      start(controller) {
        signal.addEventListener('abort', () => controller.error(new DOMException('Aborted', 'AbortError')))
      }
    }), { status: 200 })))
    const pending = responseType === 'refresh' ? api.refreshSession() : api.apiRequest('/stalled', { responseType, timeoutMs: 250 })
    const assertion = expect(pending).rejects.toMatchObject({ status: 0, message: expect.stringContaining('too long') })
    await vi.advanceTimersByTimeAsync(responseType === 'refresh' ? 15000 : 250)
    await assertion
    expect(vi.getTimerCount()).toBe(0)
  })
})
