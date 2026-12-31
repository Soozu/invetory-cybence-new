const retryMessage = 'We could not complete your request. Try again in a moment.'
const requestFailures = {
  login: 'We could not sign you in. Try again in a moment.',
  refresh: 'We could not check your session. Try again in a moment.',
  read: 'We could not load the requested information. Try again in a moment.',
  download: 'We could not download the file. Try again in a moment.',
  write: 'We could not confirm whether the change was saved. Check the record before trying again.'
}
const statusMessages = {
  0: 'Cannot reach TechStock. Check your connection and try again.',
  400: 'Check the information you entered and try again.',
  401: 'Sign in again to continue.',
  403: 'You do not have permission to do that.',
  404: 'The requested record could not be found. Refresh the page and try again.',
  409: 'The record may have changed. Refresh it and review your changes.',
  413: 'The upload is too large. Choose a smaller file.',
  422: 'Check the information you entered and try again.',
  429: 'Too many requests. Wait a moment and try again.',
  502: 'TechStock could not load the response. Try again in a moment.',
  503: 'TechStock is temporarily unavailable. Try again in a moment.',
  504: 'The server took too long to respond. Try again in a moment.'
}

// Older notifications and upstream proxies may contain raw diagnostics.
const diagnostics = [
  /\bSELECT\b.{1,512}?\bFROM\b/,
  /\b(?:prisma\w*|sequelize\w*|typeorm|knex|orm|sqlstate\w*|sqlite_\w+|DATABASE_URL|ER_[A-Z_]+|ECONN\w+|ENOENT|ETIMEDOUT)\b/i,
  /^(?:code\s*:\s*)?P[1-6]\d{3}(?:$|:)|\b(?:error|code)\s+P[1-6]\d{3}\b/i,
  /\b(?:mysql|mariadb|postgres(?:ql)?|sqlserver|mongodb):\/\/|\b(?:mysql|mariadb|postgres(?:ql)?|sql|database|query)\s+(?:error|exception|syntax|failed|query|constraint|connection)\b/i,
  /\berror\s+(?:mysql|sql)\b|\b(?:sql|mysql)\s*:|\b(?:select\s+[^,\s]+(?:,\s*[^,\s]+)*\s+from|insert\s+into|update\s+\S+\s+set|delete\s+from|(?:alter|create|drop)\s+table|duplicate entry|unknown column|foreign key|unique constraint|syntax error)\b/i,
  /(?:<!doctype|<\/?[a-z][^>]*>|node_modules|(?:^|\s)at\s+.{0,512}:\d+:\d+|\b(?:TypeError|ReferenceError|SyntaxError|RangeError|QueryFailedError|stack trace)\b)/i,
  /\b(?:internal server error|bad gateway|gateway timeout|service unavailable|(?:http(?:\/[\d.]+)?|status(?: code)?|error|request failed)\s*[:( -]*5\d\d|5\d\d\s*[-:]?\s*(?:server )?error)\b|^5\d\d\s*[:-]|^(?:request failed|server error|error|sql|5\d\d)[.!]?$/i
]

export function safeMessage(value, fallback = retryMessage) {
  if (typeof value !== 'string') return fallback
  const message = value.trim().replace(/\s+/g, ' ')
  return !message || diagnostics.some(pattern => pattern.test(message)) ? fallback : message
}

export function safeRequestId(value) {
  return typeof value === 'string' && /^[a-z0-9][a-z0-9._-]{0,99}$/i.test(value) && safeMessage(value, '') ? value : undefined
}

export function validationIssues(errors) {
  if (!Array.isArray(errors)) return []
  const issues = []
  for (const issue of errors) {
    const message = safeMessage(typeof issue === 'string' ? issue : issue?.message, '')
    if (!message) continue
    const field = typeof issue?.field === 'string' && /^[\w.-]+$/.test(issue.field) ? issue.field : ''
    issues.push({ field, message })
  }
  return issues
}

export function errorText(error) {
  // A generic 500 may contain arbitrary exception data, even in its field list.
  const internal = error?.status === 500
  const details = internal ? [] : validationIssues(error?.errors)
  let text = internal ? '' : safeMessage(typeof error === 'string' ? error : error?.message, '')
  if (/^validation failed\.?$/i.test(text)) text = ''
  for (const { message } of details) {
    if (!text.includes(message)) text = text ? text + ' ' + message : message
  }
  if (!text && error?.status >= 500 && Object.hasOwn(requestFailures, error.requestKind)) text = requestFailures[error.requestKind]
  if (!text) text = Object.hasOwn(statusMessages, error?.status) ? statusMessages[error.status] : retryMessage
  if (error?.requestKind === 'write' && [0, 408].includes(error.status) && !text.includes('Check the record')) {
    text += ' Check the record before trying again.'
  }
  const id = safeRequestId(error?.requestId)
  return id && !text.includes('Request ID ' + id) ? text + ' Request ID ' + id + '.' : text
}
