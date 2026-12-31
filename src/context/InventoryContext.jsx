import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { ApiError, apiRequest, assetUrl } from '../lib/api.js'
import { errorText } from '../lib/errors.js'
import { can } from '../lib/permissions.js'
import { purchaseOrderStatus, purchaseOrderSummary } from '../lib/purchaseOrders.js'
import { createDraftAndSubmit } from '../lib/workflowWrites.js'
import { createWorkspaceLoader, sectionsForLocation, stockSections } from '../lib/workspaceSections.js'
import * as usersApi from '../services/userService.js'
import * as auth from '../services/authService.js'
import * as productsApi from '../services/productService.js'
import * as inventoryApi from '../services/inventoryService.js'
import * as ordersApi from '../services/purchaseOrderService.js'

const InventoryContext = createContext(null)
const empty = {
  products: [], stockLocations: {}, stockBalances: {}, transferDestinations: [], defaultWarehouseId: null, categories: [], brands: [], warehouses: [], suppliers: [],
  orders: [], transfers: [], movements: [], serials: [], assets: [], maintenance: [],
  users: [], roles: [], permissionCatalog: [], logs: [], notifications: [], permissions: {},
  settings: {}, dashboardSummary: null
}
const enumValue = value => value?.toUpperCase().replaceAll(' ', '_')
const requiredId = (rows, name, label) => {
  const id = rows.find(row => row.name === name)?.id
  if (!id) throw new Error(`Choose a valid ${label}.`)
  return id
}
const orderSections = ['orders', 'notifications']
const transferSections = ['transfers', 'notifications']

export function InventoryProvider({ children }) {
  const [data, setData] = useState(empty)
  const [user, setUser] = useState(null)
  const [authState, setAuthState] = useState('loading')
  const [authError, setAuthError] = useState('')
  const [toast, setToast] = useState(null)
  const [pendingOperations, setPendingOperations] = useState(0)
  const { pathname } = useLocation()
  const activePath = useRef(pathname)
  activePath.current = pathname
  const authAttempt = useRef(0)
  const notify = useCallback((message, kind = 'success') => setToast({ id: Date.now(), message, kind }), [])
  const workspace = useMemo(() => createWorkspaceLoader(async sections => {
    const response = await apiRequest('/bootstrap', { params: { sections: sections.join(',') } })
    const next = response.data
    if (!next || typeof next !== 'object' || Array.isArray(next)) throw new ApiError(502, 'The server returned invalid workspace data.')
    if (Object.hasOwn(next, 'products')) return { ...next, products: next.products.map(product => ({ ...product, image: assetUrl(product.image) })) }
    return next
  }, patch => setData(current => ({ ...current, ...patch }))), [])
  const loadWorkspace = workspace.load
  const refreshData = useCallback(sections => {
    return workspace.load(sections ?? [...sectionsForLocation(activePath.current), 'notifications'], true)
  }, [workspace])

  const applySession = useCallback(account => {
    workspace.reset()
    setData({ ...empty, defaultWarehouseId: account?.defaultWarehouseId || null })
    setUser(account)
    setToast(null)
  }, [workspace])

  const restore = useCallback(async () => {
    const attempt = ++authAttempt.current
    setAuthState('loading')
    setAuthError('')
    try {
      const session = await auth.restoreSession()
      if (attempt !== authAttempt.current) return
      applySession(session.user)
      setAuthState('authenticated')
    } catch (error) {
      if (attempt !== authAttempt.current) return
      if (error.status === 401) {
        applySession(null)
        setAuthState('unauthenticated')
      } else {
        setAuthError(errorText(error))
        setAuthState('error')
      }
    }
  }, [applySession])
  useEffect(() => { restore() }, [restore])
  useEffect(() => {
    const expired = () => {
      authAttempt.current++
      applySession(null)
      setAuthError('Your session ended. Sign in again to continue.')
      setAuthState('unauthenticated')
    }
    window.addEventListener('techstock:session-expired', expired)
    return () => window.removeEventListener('techstock:session-expired', expired)
  }, [applySession])

  const login = async (email, password, remember) => {
    const attempt = ++authAttempt.current
    try {
      const loggedIn = await auth.login(email, password, remember)
      if (attempt !== authAttempt.current) throw new ApiError(401, 'The sign-in request was superseded.')
      applySession(loggedIn)
      setAuthError('')
      setAuthState('authenticated')
      return loggedIn
    } catch (error) {
      if (attempt === authAttempt.current && authState === 'loading') setAuthState('unauthenticated')
      throw error
    }
  }
  const logout = async ({ passwordChanged = false } = {}) => {
    const attempt = ++authAttempt.current
    let warning = ''
    workspace.reset()
    try { await auth.logout() }
    catch (error) {
      if (!passwordChanged && error.status !== 401) warning = errorText({
        message: 'We could not confirm sign-out with the server. Close the browser if this is a shared device.',
        requestId: error.requestId
      })
    }
    finally {
      if (attempt === authAttempt.current) {
        applySession(null)
        setAuthError(warning)
        setAuthState(passwordChanged ? 'password-changed' : 'unauthenticated')
      }
    }
  }
  const run = async (operation, success, propagateError = false, sections) => {
    const attempt = authAttempt.current
    setPendingOperations(count => count + 1)
    try {
      const result = await operation()
      if (attempt !== authAttempt.current) throw new ApiError(401, 'The signed-in account changed.')
      const message = typeof success === 'function' ? success(result) : success
      try {
        await refreshData(sections)
        if (message && attempt === authAttempt.current) notify(message)
      } catch (failure) {
        if (attempt === authAttempt.current) notify(errorText({
          message: `${message || 'Changes saved.'} Reload the page to see the latest data.`,
          requestId: failure?.requestId
        }), 'warning')
      }
      if (attempt !== authAttempt.current) throw new ApiError(401, 'The signed-in account changed.')
      return result
    } catch (error) {
      if (propagateError) throw error
      if (attempt === authAttempt.current) notify(errorText(error), 'error')
      return null
    } finally {
      setPendingOperations(count => Math.max(0, count - 1))
    }
  }
  const productPayload = async product => ({
    name: product.name.trim(), sku: product.sku.trim(), barcode: product.barcode || null,
    categoryId: requiredId(data.categories, product.category, 'category'),
    brandId: requiredId(data.brands, product.brand, 'brand'),
    defaultSupplierId: productsApi.productSupplierId(product, data),
    model: product.model || null, description: product.description || null, unit: product.unit || 'pcs',
    minimumStock: product.min === '' ? undefined : Number(product.min), maximumStock: Number(product.max) || 0,
    reorderPoint: Number(product.reorder) || 0, purchaseCost: Number(product.cost) || 0,
    warrantyMonths: Number.parseInt(product.warranty, 10) || 0,
    lifetimeWarranty: product.warranty === 'Lifetime',
    trackSerialNumbers: Boolean(product.serialTracking),
    image: await productsApi.uploadProductImage(product.image)
  })
  const saveProduct = (product, { propagateError = false } = {}) => run(async () => {
    const payload = await productPayload(product)
    const response = product.id ? await productsApi.updateProduct(product.id, payload) : await productsApi.createProduct(payload)
    return response.data.id
  }, product.id ? 'Product updated.' : 'Product created.', propagateError, ['catalog'])
  const archiveProduct = id => {
    const reactivate = data.products.find(product => product.id === id)?.inactive
    return run(() => reactivate ? productsApi.updateProduct(id, { status: 'ACTIVE' }) : productsApi.archiveProduct(id),
      reactivate ? 'Product reactivated.' : 'Product archived.', false, ['catalog'])
  }
  const adjustStock = form => run(() => inventoryApi.adjustStock({
    requestKey: form.requestKey,
    ...(form.type === 'Correction' ? { expectedQuantity: form.expectedQuantity, expectedStockUpdatedAt: form.expectedStockUpdatedAt } : {}),
    productId: form.productId,
    warehouseId: form.warehouseId,
    type: enumValue(form.type), quantity: form.quantity, reason: form.reason,
    referenceNumber: form.reference || undefined, notes: form.notes || undefined,
    returnCondition: form.type === 'Return' ? form.returnCondition || 'AVAILABLE' : undefined,
    serialNumbers: form.serialNumbers?.split(/[\n,]+/).map(value => value.trim()).filter(Boolean)
  }), 'Stock updated.', true, stockSections)
  const createTransfer = form => run(() => createDraftAndSubmit(
    () => inventoryApi.createTransfer({
      sourceWarehouseId: requiredId(data.warehouses, form.from, 'source warehouse'),
      destinationWarehouseId: requiredId(data.transferDestinations, form.to, 'destination warehouse'),
      notes: form.notes || null,
      items: [{ productId: form.productId, quantity: Number(form.quantity) }]
    }),
    can(user, 'inventory.EDIT') ? id => inventoryApi.transferAction(id, 'submit') : undefined
  ), result => {
    if (result.submissionError) return undefined
    return result.submitted ? 'Transfer submitted for approval.' : 'Transfer saved as draft.'
  }, true, transferSections)
  const transferAction = (id, action, { propagateError = false } = {}) => run(() => inventoryApi.transferAction(id, action),
    ({ submit: 'Transfer submitted.', approve: 'Transfer approved.', ship: 'Transfer shipped.', receive: 'Transfer received.', cancel: 'Transfer cancelled.' })[action],
    propagateError, ['ship', 'receive'].includes(action) ? ['transfers', ...stockSections] : transferSections)
  const addSupplier = supplier => run(() => apiRequest('/suppliers', { method: 'POST', body: {
    companyName: supplier.name, contactPerson: supplier.contact || null, email: supplier.email || null,
    phone: supplier.phone || null, address: supplier.address || null, taxId: supplier.taxId || null,
    paymentTerms: supplier.terms || null, notes: supplier.notes || null
  } }), 'Supplier added.', false, ['suppliers'])
  const addCategory = category => run(() => apiRequest('/categories', { method: 'POST', body: {
    name: category.name, description: category.description || null,
    parentId: category.parent ? requiredId(data.categories, category.parent, 'parent category') : null
  } }), 'Category added.', false, ['catalog'])
  const addBrand = brand => run(() => apiRequest('/brands', { method: 'POST', body: {
    name: brand.name, description: brand.description || null, logo: brand.logo || null
  } }), 'Brand added.', false, ['catalog'])
  const toggleCategory = name => {
    const record = data.categories.find(item => item.name === name)
    return run(() => apiRequest(`/categories/${record.id}`, { method: 'PUT', body: { status: record.status === 'Active' ? 'INACTIVE' : 'ACTIVE' } }), 'Category status updated.', false, ['catalog'])
  }
  const toggleBrand = name => {
    const record = data.brands.find(item => item.name === name)
    return run(() => apiRequest(`/brands/${record.id}`, { method: 'PUT', body: { status: record.status === 'Active' ? 'INACTIVE' : 'ACTIVE' } }), 'Brand status updated.', false, ['catalog'])
  }
  const addWarehouse = warehouse => run(() => apiRequest('/warehouses', { method: 'POST', body: {
    name: warehouse.name, address: warehouse.location || null,
    managerId: data.users.find(user => user.name === warehouse.manager)?.id || null
  } }), 'Warehouse added.', false, ['warehouses'])
  const orderPayload = form => ({
      supplierId: form.supplierId, warehouseId: form.warehouseId,
      expectedDelivery: form.expected || null, reference: form.reference || null, notes: form.notes || null,
      tax: Number(form.tax) || 0, shipping: Number(form.shipping) || 0,
      items: form.lines.map(line => ({ productId: line.productId, quantity: Number(line.quantity), unitCost: Number(line.cost) }))
  })
  const editOrder = (id, form) => run(async () => {
    const response = await ordersApi.updatePurchaseOrder(id, { ...orderPayload(form), expectedUpdatedAt: form.expectedUpdatedAt })
    return response.data.id
  }, 'Purchase order updated.', false, orderSections)
  const orderAction = (id, action, { propagateError = false } = {}) => run(async () => {
    const attempt = authAttempt.current
    const response = await ordersApi.purchaseOrderAction(id, action)
    setData(current => attempt === authAttempt.current ? { ...current, orders: current.orders.map(order => order.id === id
      ? { ...order, status: purchaseOrderStatus(response.data.status), updatedAt: response.data.updatedAt }
      : order) } : current)
    return response
  }, ({ submit: 'Purchase order submitted.', approve: 'Purchase order approved.', order: 'Purchase order marked ordered.', cancel: 'Purchase order cancelled.' })[action], propagateError, orderSections)
  const createOrder = async (form, status = 'Draft') => {
    const attempt = authAttempt.current
    const result = await run(() => createDraftAndSubmit(
      () => ordersApi.createPurchaseOrder(orderPayload(form)),
      status === 'Draft' ? undefined : id => ordersApi.purchaseOrderAction(id, 'submit')
    ), outcome => {
      if (outcome.submissionError) return undefined
      return outcome.submitted ? 'Purchase order submitted.' : 'Purchase order saved as draft.'
    }, true, orderSections)
    setData(current => attempt !== authAttempt.current || current.orders.some(order => order.id === result.record.id) ? current : {
      ...current, orders: [purchaseOrderSummary(result.record), ...current.orders]
    })
    return result
  }
  const receiveOrder = (orderId, body) => run(() => ordersApi.receivePurchaseOrder(orderId, body), 'Purchase order received.', true, ['orders', ...stockSections])
  const setSerialStatus = (id, status) => run(() => apiRequest(`/serial-numbers/${id}/status`, {
    method: 'PATCH', body: { status: enumValue(status) }
  }), 'Serial status updated.', false, [])
  const markNotification = id => run(() => apiRequest(id ? `/notifications/${id}/read` : '/notifications/read-all', { method: 'POST' }), undefined, false, ['notifications'])
  const saveSettings = settings => run(() => apiRequest('/settings', { method: 'PUT', body: {
    companyName: settings.company || '', companyLogo: settings.logo || '',
    email: settings.email || '', phone: settings.phone || '', address: settings.address || '',
    currency: 'PHP',
    ...(data.warehouses.some(warehouse => warehouse.name === settings.defaultWarehouse)
      ? { defaultWarehouseId: data.warehouses.find(warehouse => warehouse.name === settings.defaultWarehouse).id }
      : {}),
    lowStockNotifications: Boolean(settings.lowStockAlerts), warrantyNotifications: Boolean(settings.warrantyAlerts),
    weeklySummary: Boolean(settings.weeklySummary), defaultMinimumStock: Number(settings.defaultMinStock) || 0
  } }), 'Settings saved.', false, ['settings', 'catalog', 'notifications'])
  const addUser = account => run(() => {
    const [firstName, ...rest] = account.name.trim().split(/\s+/)
    return usersApi.createUser({
      firstName, lastName: rest.join(' ') || firstName, email: account.email,
      password: account.password,
      roleId: data.roles.find(role => role.name === account.role)?.id,
      warehouseIds: account.warehouseIds || [], defaultWarehouseId: account.defaultWarehouseId || null
    })
  }, 'User added.', false, ['users'])
  const setUserWarehouses = (id, value) => run(async () => {
    const response = await usersApi.updateWarehouseAssignments(id, { warehouseIds: value.warehouseIds, defaultWarehouseId: value.defaultWarehouseId || null })
    if (id === user?.id) setUser(current => current?.id === id ? { ...current, ...response.data } : current)
    return response
  }, 'Warehouse access saved.', false, ['users', 'warehouses'])
  const toggleUser = id => run(() => apiRequest(`/users/${id}/change-status`, { method: 'POST', body: {
    status: data.users.find(user => user.id === id)?.status === 'Active' ? 'INACTIVE' : 'ACTIVE'
  } }), 'User status updated.', false, ['users'])
  const setPermission = (role, module, action, enabled) => run(() => {
    const roleRecord = data.roles.find(item => item.name === role)
    const permission = data.permissionCatalog.find(item => item.module === module.toLowerCase() && item.action === action.toUpperCase())
    if (!roleRecord || !permission) throw new Error('Unknown role or permission.')
    const current = roleRecord.permissionIds.filter(id => id !== permission.id)
    return apiRequest(`/roles/${roleRecord.id}/permissions`, { method: 'PUT', body: {
      permissionIds: enabled ? [...current, permission.id] : current
    } })
  }, 'Permissions saved.', false, ['users'])

  return <InventoryContext.Provider value={{
    ...data, user, authState, authError, isMutating: pendingOperations > 0, retryConnection: restore, login, logout, loadWorkspace, refreshData, notify, toast,
    saveProduct, archiveProduct, adjustStock, createTransfer, transferAction,
    addSupplier, addCategory, addBrand, toggleCategory, toggleBrand, addWarehouse, createOrder, editOrder, orderAction,
    receiveOrder,
    setSerialStatus, markNotification, saveSettings, addUser, setUserWarehouses, toggleUser, setPermission
  }}>{children}</InventoryContext.Provider>
}

export function useInventory() {
  const value = useContext(InventoryContext)
  if (!value) throw new Error('InventoryProvider missing')
  return value
}
