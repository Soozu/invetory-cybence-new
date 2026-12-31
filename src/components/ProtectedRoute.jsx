import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { AlertCircle, RefreshCw } from 'lucide-react'
import { useInventory } from '../context/InventoryContext.jsx'
import { Button, LoadingSkeleton } from './ui.jsx'
import { openPage } from '../lib/privateUrls.js'

export default function ProtectedRoute() {
  const { authState, authError, retryConnection } = useInventory()
  const location = useLocation()
  if (authState === 'loading') return <div className="mx-auto max-w-4xl px-5 py-20"><LoadingSkeleton rows={6}/></div>
  if (authState === 'error') return <div className="flex min-h-screen items-center justify-center bg-[var(--canvas)] p-5"><div className="panel max-w-md p-8 text-center"><AlertCircle className="mx-auto text-rose-500" size={30}/><h1 className="mt-4 font-display text-xl font-bold">Cannot load inventory</h1><p className="mt-2 text-sm subtle">{authError}</p><Button className="mt-6" icon={RefreshCw} onClick={retryConnection}>Try again</Button></div></div>
  if (authState === 'password-changed') return <Navigate to="/login" state={{ passwordChanged: true }} replace/>
  if (authState !== 'authenticated') return <Navigate to="/login" state={{ from: `${location.pathname}${location.search}${location.hash}` }} replace/>
  // On a reload the router sees the encrypted address before session restore.
  if (location.pathname.startsWith('/p/')) {
    const target = openPage(location.pathname)
    if (target) return <Navigate to={target} state={location.state} replace/>
    return <main role="alert" className="panel mx-auto mt-12 max-w-md space-y-3 p-6">
      <p>This link is invalid or belongs to a different account.</p>
      <a className="underline" href="/">Go to dashboard</a>
    </main>
  }
  return <Outlet/>
}
