import React from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, RouterProvider, useBlocker } from 'react-router-dom'
import App from './App.jsx'
import { linkAddress, routerWindow } from './lib/privateUrls.js'
import { Button, Modal } from './components/ui.jsx'
import { InventoryProvider } from './context/InventoryContext.jsx'
import { createNavigationGuard, UnsavedChangesContext } from './hooks/useUnsavedScan.js'

function Workspace() {
  const [active, setActive] = React.useState(false)
  const [guard] = React.useState(() => createNavigationGuard(window, setActive))
  const blocker = useBlocker(guard.shouldBlock)

  // Filing a scan can close the editor and navigate in the same event.
  React.useEffect(() => {
    if (!active && blocker.state === 'blocked') blocker.proceed()
  }, [active, blocker])

  return <UnsavedChangesContext.Provider value={guard}>
    <InventoryProvider><App /></InventoryProvider>
    {active && blocker.state === 'blocked' && <Modal open title="Discard unsaved changes?"
      description="Leaving this page will discard your unsaved work."
      onOpenChange={open => { if (!open) blocker.reset() }}>
      <div className="flex justify-end gap-2">
        <Button type="button" autoFocus variant="secondary" onClick={blocker.reset}>Keep editing</Button>
        <Button type="button" variant="danger" onClick={blocker.proceed}>Discard and leave</Button>
      </div>
    </Modal>}
  </UnsavedChangesContext.Provider>
}

const router = createBrowserRouter([{
  path: '*',
  element: <Workspace />,
  errorElement: <main className="panel mx-auto mt-12 max-w-md space-y-3 p-6" role="alert">
    <h1 className="text-xl font-bold">TechStock could not load</h1>
    <p>Reload the application. If this keeps happening, contact your administrator.</p>
    <Button onClick={() => window.location.reload()}>Reload application</Button>
  </main>
}], { window: routerWindow(window) })

// Links copied or opened in a new tab should use the same private format.
const createHref = router.createHref
router.createHref = to => linkAddress(createHref(to))

// Fetch the signed-in layout alongside session restoration on a page reload.
if (window.location.pathname.startsWith('/p/')) import('./layouts/DashboardLayout.jsx').catch(() => {})

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <RouterProvider router={router}/>
  </React.StrictMode>
)
