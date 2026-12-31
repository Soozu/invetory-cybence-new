import { createContext, useContext, useLayoutEffect } from 'react'

export const UnsavedChangesContext = createContext(null)

// A receipt and its scanner can both be dirty. Share one router blocker and one
// unload listener, keeping only registrations here, never the confidential data.
export function createNavigationGuard(target, setActive) {
  const registrations = new Set()
  function warn(event) {
    event.preventDefault()
    event.returnValue = ''
  }

  function register() {
    function release() {
      if (registrations.delete(release) && !registrations.size) {
        target.removeEventListener('beforeunload', warn)
        setActive(false)
      }
    }
    if (!registrations.size) {
      target.addEventListener('beforeunload', warn)
      setActive(true)
    }
    registrations.add(release)
    return release
  }

  function shouldBlock({ currentLocation, nextLocation }) {
    // A query can select a different attachment record on the same page.
    return registrations.size > 0 && (currentLocation.pathname !== nextLocation.pathname ||
      currentLocation.search !== nextLocation.search)
  }

  return { register, shouldBlock }
}

export function useUnsavedChanges(active) {
  const guard = useContext(UnsavedChangesContext)
  useLayoutEffect(() => {
    if (active) return guard.register()
  }, [active, guard])
}
