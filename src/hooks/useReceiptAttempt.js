import { useState } from 'react'

export function createReceiptAttempt() {
  let request = null

  return {
    get uncertain() { return request !== null },
    async post(payload, send) {
      const retrying = request !== null
      request ??= { ...payload, requestKey: crypto.randomUUID() }
      try {
        const result = await send(request)
        request = null
        return result
      } catch (error) {
        const status = error.status
        const mayHaveCommitted = !status || status >= 500 || status === 408 || (retrying && [401, 403, 429].includes(status))
        if (!mayHaveCommitted) request = null
        throw error
      }
    }
  }
}

export function useReceiptAttempt() {
  const [attempt] = useState(createReceiptAttempt)
  const [uncertain, setUncertain] = useState(false)

  async function post(payload, send) {
    try { return await attempt.post(payload, send) }
    finally { setUncertain(attempt.uncertain) }
  }

  return { uncertain, post }
}
