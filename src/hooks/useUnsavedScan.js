import { useEffect } from 'react'

// Keep confidential pages in memory. Ask before a refresh or tab close
// discards them instead of persisting receipt images in browser storage.
export function useUnsavedScan(active) {
  useEffect(() => {
    if (!active) return
    const warn = event => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [active])
}
