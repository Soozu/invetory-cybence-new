import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { useInventory } from '../src/context/InventoryContext.jsx'
import ProtectedRoute from '../src/components/ProtectedRoute.jsx'
import Profile from '../src/pages/management/Profile.jsx'

vi.mock('../src/context/InventoryContext.jsx', () => ({ useInventory: vi.fn() }))
vi.mock('react-router-dom', () => ({
  useNavigate: () => vi.fn(),
  useLocation: () => ({ pathname: '/profile', search: '', hash: '' }),
  Navigate: ({ to, state }) => JSON.stringify({ to, state })
}))

const account = { id: 'user-a', firstName: 'Morgan', lastName: 'Cruz', role: 'Warehouse Staff' }

it('redirects only a completed password change with the sign-in confirmation', () => {
  useInventory.mockReturnValue({ authState: 'password-changed' })
  expect(renderToStaticMarkup(<ProtectedRoute/>)).toContain('passwordChanged')
  useInventory.mockReturnValue({ authState: 'unauthenticated' })
  const loggedOut = renderToStaticMarkup(<ProtectedRoute/>)
  expect(loggedOut).toContain('/profile')
  expect(loggedOut).not.toContain('passwordChanged')
})

it.each([
  { role: 'Warehouse Staff', warehouseIds: [], label: 'No warehouse access' },
  { role: 'Warehouse Staff', warehouseIds: ['w1'], label: '1 assigned warehouse' },
  { role: 'Warehouse Staff', warehouseIds: ['w1', 'w2'], label: '2 assigned warehouses' },
  { role: 'Administrator', warehouseIds: [], label: 'All warehouses' }
])('shows $label without access to the user directory', ({ role, warehouseIds, label }) => {
  useInventory.mockReturnValue({ user: { ...account, role, warehouseIds }, users: [], logs: [] })
  expect(renderToStaticMarkup(<Profile/>)).toContain(label)
})

it('keeps assigned warehouse names and matches recent activity by account ID only', () => {
  const users = [{ id: account.id, name: 'Morgan Cruz', warehouse: 'North Warehouse' }]
  const logs = [
    { id: '1', userId: 'user-b', user: 'Morgan Cruz', description: 'Another account' },
    { id: '2', userId: account.id, user: 'Former name', description: 'Own activity' },
    { id: '3', user: 'Morgan Cruz', description: 'Missing account ID' }
  ]
  useInventory.mockReturnValue({ user: { ...account, permissions: ['users.VIEW'] }, users, logs })
  const html = renderToStaticMarkup(<Profile/>)
  expect(html).toContain('North Warehouse')
  expect(html).toContain('Own activity')
  expect(html).not.toContain('Another account')
  expect(html).not.toContain('Missing account ID')
})
