const sectionFields = {
  catalog: ['products', 'stockLocations', 'stockBalances', 'defaultMinimumStock', 'categories', 'brands'],
  warehouses: ['warehouses', 'transferDestinations', 'defaultWarehouseId'],
  suppliers: ['suppliers'], orders: ['orders'], transfers: ['transfers'], movements: ['movements'], serials: ['serials'],
  assets: ['assets', 'maintenance'],
  users: ['users', 'permissions', 'roles', 'permissionCatalog'],
  activity: ['logs'], notifications: ['notifications'], settings: ['settings'], dashboard: ['dashboardSummary']
}

export const shellSections = ['notifications', 'settings']
export const stockSections = ['catalog', 'warehouses', 'serials', 'movements', 'notifications']

const routeGroups = [
  [/^\/$/, ['catalog', 'movements', 'warehouses']],
  [/^\/products\/(?:new|[^/]+\/edit)$/, ['catalog', 'suppliers']],
  [/^\/products\/[^/]+$/, ['catalog', 'warehouses', 'serials', 'orders', 'settings']],
  [/^\/products$/, ['catalog', 'warehouses', 'serials', 'suppliers', 'settings']],
  [/^\/(?:categories|brands)$/, ['catalog']],
  [/^\/inventory\/(?:stock-counts(?:\/.*)?|conditions)$/, ['warehouses']],
  [/^\/inventory\/stock$/, ['catalog', 'warehouses', 'settings']],
  [/^\/inventory\/transfers$/, ['transfers', 'catalog', 'warehouses', 'settings']],
  [/^\/inventory\/reservations$/, ['catalog', 'warehouses']],
  [/^\/warehouses\/[^/]+$/, ['catalog', 'warehouses', 'movements', 'transfers', 'users']],
  [/^\/warehouses$/, ['catalog', 'warehouses', 'users']],
  [/^\/monitoring\/(?:low-stock|out-of-stock)$/, ['catalog', 'orders']],
  [/^\/(?:assets\/warranties|monitoring\/expiring-warranty)$/, ['assets', 'serials', 'catalog']],
  [/^\/assets\/assigned$/, ['warehouses']],
  [/^\/assets$/, ['catalog', 'serials', 'warehouses']],
  [/^\/procurement\/(?:reorder|supplier-performance|supplier-returns)$/, ['warehouses']],
  [/^\/procurement\/suppliers\/[^/]+$/, ['suppliers', 'catalog', 'orders']],
  [/^\/procurement\/suppliers$/, ['suppliers']],
  [/^\/procurement\/purchase-requests\/(?:new|[^/]+\/edit)$/, ['catalog', 'warehouses']],
  [/^\/procurement\/purchase-requests\/[^/]+$/, ['catalog', 'suppliers']],
  [/^\/procurement\/purchase-requests$/, ['warehouses']],
  [/^\/procurement\/rfqs\/(?:new|[^/]+\/edit)$/, ['catalog', 'suppliers', 'warehouses']],
  [/^\/procurement\/rfqs\/[^/]+\/comparison$/, ['catalog']],
  [/^\/procurement\/rfqs$/, ['warehouses']],
  [/^\/procurement\/purchase-orders\/new$/, ['catalog', 'suppliers', 'warehouses', 'settings']],
  [/^\/procurement\/purchase-orders\/[^/]+\/edit$/, ['orders', 'catalog', 'suppliers', 'warehouses', 'settings']],
  [/^\/procurement\/(?:purchase-orders|receiving)\/[^/]+$/, ['orders', 'catalog']],
  [/^\/procurement\/(?:purchase-orders|receiving|history)$/, ['orders']],
  [/^\/(?:imports|profile\/preferences)$/, ['warehouses']],
  [/^\/reports$/, ['warehouses', 'catalog', 'suppliers']],
  [/^\/management\/users$/, ['users', 'warehouses']],
  [/^\/(?:management\/roles|profile\/sessions)$/, ['users']],
  [/^\/profile$/, ['users', 'activity']],
  [/^\/settings$/, ['settings', 'warehouses']],
  [/^\/documents\/(?:new|[^/]+\/edit)$/, ['catalog']],
  [/^\/documents\/(?!quotes$|clients$|omnibus$|receipts$)[^/]+$/, ['catalog', 'warehouses']]
]

const noSections = []

export function sectionsForLocation(pathname) {
  const path = pathname.toLowerCase().replace(/\/+$/, '') || '/'
  return routeGroups.find(([pattern]) => pattern.test(path))?.[1] || noSections
}

function sectionData(data, sections) {
  return Object.fromEntries(sections.flatMap(section => sectionFields[section])
    .filter(field => Object.hasOwn(data, field)).map(field => [field, data[field]]))
}

export function createWorkspaceLoader(fetchSections, apply) {
  let generation = 0
  let sequence = 0
  const pending = new Map()
  const latest = new Map()

  function reset() {
    generation++
    pending.clear()
    latest.clear()
  }

  async function load(requested, refresh = false) {
    const sections = [...new Set(requested)]
    const requests = new Set()
    const missing = sections.filter(section => {
      const running = !refresh && pending.get(section)
      if (running) requests.add(running)
      return !running
    })

    if (missing.length) {
      const account = generation
      const revision = ++sequence
      const request = fetchSections(missing).then(data => {
        if (account !== generation) throw new Error('The signed-in account changed.')
        const currentSections = missing.filter(section => latest.get(section) === revision)
        if (currentSections.length) apply(sectionData(data, currentSections))
        return data
      }).finally(() => {
        for (const section of missing) if (pending.get(section) === request) pending.delete(section)
      })
      for (const section of missing) {
        latest.set(section, revision)
        pending.set(section, request)
      }
      requests.add(request)
    }

    const results = await Promise.all(requests)
    return sectionData(Object.assign({}, ...results), sections)
  }

  return { load, reset }
}
