import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Toast } from '../src/components/ui.jsx'
import { errorText, safeMessage, safeRequestId } from '../src/lib/errors.js'

describe('notification text', () => {
  it('replaces stored diagnostics without interpreting quantities and product names as errors', () => {
    for (const message of [
      'Error 500', '500 Internal Server Error', 'Request failed (500).', '500', 'Bad Gateway',
      'Invalid prisma.warehouseStock.update() invocation', 'P2002', 'ER_DUP_ENTRY', 'SQLSTATE[23000]',
      'SELECT id, name FROM inventory', 'SELECT DISTINCT id AS item FROM inventory',
      'SequelizeDatabaseError', 'TypeError: failed at db.js:7:28', '<html>Oops</html>',
      'mysql://private-user@host/db', 'Error SQL', 'Request failed with status code 500', '500: unknown'
    ]) expect(safeMessage(message, 'Try again.')).toBe('Try again.')
    for (const message of [
      '500 units remain', 'SQL Server 2022 license', 'P2500 adapter is out of stock.', 'Select an item from this warehouse.',
      'Stock changed. Reload the balance.', 'The file exceeds the 500 KB limit.'
    ]) expect(safeMessage(message)).toBe(message)
  })

  it('preserves controlled service feedback and displays a request reference once', () => {
    const message = 'Printer unavailable. Check the connection.'
    const response = { status: 503, message, errors: [{ message }], requestId: 'req-42' }
    const text = errorText(response)
    expect(text).toBe(message + ' Request ID req-42.')
    expect(errorText({ ...response, message: text })).toBe(text)
    for (const id of ['Error 500', 'req-123\nsecret', '<script>', {}, 'a'.repeat(101)]) {
      expect(safeRequestId(id)).toBeUndefined()
    }
  })

  it('announces actionable errors with a dismiss button and treats successes as status updates', () => {
    const error = renderToStaticMarkup(<Toast toast={{ kind: 'error', message: 'Error 500: SQLSTATE[23000]', requestId: 'req-99' }}/>)
    expect(error).toContain('role="alert"')
    expect(error).toContain('Dismiss notification')
    expect(error).toContain('Request ID req-99.')
    expect(error).not.toMatch(/SQLSTATE|Error 500/)
    const success = renderToStaticMarkup(<Toast toast={{ kind: 'success', message: '500 units remain' }}/>)
    expect(success).toContain('role="status"')
    expect(success).toContain('500 units remain')
    expect(renderToStaticMarkup(<Toast toast={null}/>)).toBe('')
  })
})
