import { useEffect, useId, useState } from 'react'
import { Link } from 'react-router-dom'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { ArrowRight, Boxes, CircleAlert, Package, PackageMinus, RefreshCw, SlidersHorizontal, Truck, Wallet, Warehouse } from 'lucide-react'
import { Badge, Button, ProductVisual } from '../components/ui.jsx'
import { useInventory } from '../context/InventoryContext.jsx'
import { assetUrl } from '../lib/api.js'
import { number, peso, productStatus } from '../lib/format.js'
import { getCategoryDistribution, getDashboardMovements, getDashboardOverview } from '../services/dashboardService.js'
import { getPreferences } from '../services/workspaceService.js'
import './Dashboard.css'

const periods = [
  ['7d', '7 days'],
  ['30d', '30 days'],
  ['3m', '3 months'],
  ['6m', '6 months'],
  ['1y', '1 year']
]

const metrics = {
  products: { label: 'Total products', field: 'totalProducts', icon: Package },
  units: { label: 'Inventory units', field: 'totalInventoryUnits', icon: Boxes },
  value: { label: 'Inventory value', field: 'inventoryValue', icon: Wallet, format: peso, note: 'At purchase cost' },
  low: { label: 'Low stock', field: 'lowStock', icon: CircleAlert, tone: 'warning' },
  out: { label: 'Out of stock', field: 'outOfStock', icon: PackageMinus, tone: 'critical' },
  suppliers: { label: 'Active suppliers', field: 'activeSuppliers', icon: Truck }
}

const widePanels = new Set(['movement', 'lowStock'])
const loadingRequest = { status: 'loading', data: null, error: '' }
const percent = new Intl.NumberFormat('en-PH', { style: 'percent', maximumFractionDigits: 1 })
const compactNumber = new Intl.NumberFormat('en-PH', { notation: 'compact', maximumFractionDigits: 1 })
const tooltipStyle = {
  background: 'var(--surface)',
  border: '1px solid var(--border)',
  borderRadius: 10,
  color: 'var(--text)',
  fontSize: 12
}

function formatMovementDate(value, detailed = false) {
  const monthly = value.length === 7
  const date = new Date(value + (monthly ? '-01' : '') + 'T00:00:00Z')
  if (Number.isNaN(date.valueOf())) return value
  return date.toLocaleDateString('en-PH', {
    month: detailed ? 'long' : 'short',
    day: monthly ? undefined : 'numeric',
    year: detailed ? 'numeric' : monthly ? '2-digit' : undefined,
    timeZone: 'UTC'
  })
}

function DashboardPanel({ title, subtitle, action, children }) {
  const titleId = useId()
  return (
    <section className="dashboard-panel" aria-labelledby={titleId}>
      <div className="dashboard-panel-header">
        <div>
          <h2 id={titleId} className="font-display">{title}</h2>
          {subtitle && <p>{subtitle}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  )
}

function PanelMessage({ title, detail, onRetry, retryLabel = 'Try again' }) {
  return (
    <div className="dashboard-panel-message">
      <div role={onRetry ? 'alert' : undefined}>
        <p>{title}</p>
        {detail && <p>{detail}</p>}
      </div>
      {onRetry && <Button variant="secondary" icon={RefreshCw} onClick={onRetry}>{retryLabel}</Button>}
    </div>
  )
}

function PanelLoading({ label, chart = false }) {
  return (
    <div role="status" className="dashboard-loading">
      <span className="sr-only">{label}</span>
      {chart ? (
        <div aria-hidden="true" className="skeleton dashboard-chart-skeleton" />
      ) : (
        <div aria-hidden="true" className="dashboard-list-skeleton">
          <span className="skeleton" />
          <span className="skeleton" />
          <span className="skeleton" />
        </div>
      )}
    </div>
  )
}

function DashboardLink({ to, children }) {
  return (
    <Link to={to} className="dashboard-panel-link">
      {children}
      <ArrowRight size={15} aria-hidden="true" />
    </Link>
  )
}

function InventorySummary({ cards, summary, loading }) {
  return (
    <dl className="dashboard-summary" aria-label="Inventory totals" aria-busy={loading}>
      {cards.map(key => {
        const { label, field, icon: Icon, tone, format = number, note } = metrics[key]
        const amount = summary?.[field]
        const value = loading ? '—' : format(amount)
        return (
          <div className="dashboard-metric" key={key} data-metric={key} data-tone={Number(amount) > 0 ? tone : undefined}>
            <dt><Icon size={16} aria-hidden="true" />{label}</dt>
            <dd className="dashboard-metric-value" data-compact={value.length > 11}>
              {loading ? <span className="skeleton dashboard-metric-skeleton" aria-hidden="true" /> : value}
            </dd>
            {note && <dd className="dashboard-metric-note">{note}</dd>}
          </div>
        )
      })}
    </dl>
  )
}

function MovementPanel({ request, period, onPeriodChange, onRetry }) {
  const { status, data, error } = request
  const totals = data?.reduce((sum, point) => ({
    stockIn: sum.stockIn + point.stockIn,
    stockOut: sum.stockOut + point.stockOut
  }), { stockIn: 0, stockOut: 0 })
  const hasMovement = totals && (totals.stockIn > 0 || totals.stockOut > 0)

  return (
    <DashboardPanel
      title="Inventory movement"
      subtitle="Units added and removed"
      action={
        <select aria-label="Inventory chart period" className="field dashboard-period" value={period} onChange={event => onPeriodChange(event.target.value)}>
          {periods.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      }
    >
      {status === 'loading' && <PanelLoading label="Loading inventory movement" chart />}
      {status === 'error' && <PanelMessage title="Unable to load inventory movement" detail={error} onRetry={onRetry} />}
      {status === 'success' && (hasMovement ? (
        <>
          <ul className="dashboard-movement-legend" aria-label="Movement totals for this period">
            <li><span aria-hidden="true" />Stock in <strong>{number(totals.stockIn)}</strong></li>
            <li><span aria-hidden="true" />Stock out <strong>{number(totals.stockOut)}</strong></li>
          </ul>
          <div className="dashboard-movement-plot">
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <AreaChart data={data} margin={{ top: 8, right: 16, left: 0, bottom: 0 }} accessibilityLayer>
                <CartesianGrid stroke="var(--border)" vertical={false} />
                <XAxis
                  dataKey="date" axisLine={false} tickLine={false} tickMargin={10} minTickGap={24}
                  tick={{ fill: 'var(--dashboard-muted)', fontSize: 11 }}
                  tickFormatter={value => formatMovementDate(value)}
                  interval="preserveStartEnd"
                />
                <YAxis
                  width={42} axisLine={false} tickLine={false} tickMargin={8} allowDecimals={false}
                  tick={{ fill: 'var(--dashboard-muted)', fontSize: 11 }}
                  tickFormatter={value => compactNumber.format(value)}
                />
                <Tooltip
                  contentStyle={tooltipStyle}
                  labelFormatter={value => formatMovementDate(value, true)}
                  formatter={value => number(value)}
                />
                <Area
                  type="monotone" dataKey="stockIn" name="Stock in" stroke="var(--dashboard-stock-in)"
                  strokeWidth={2.5} fill="var(--dashboard-stock-in)" fillOpacity={0.12} isAnimationActive={false}
                />
                <Area
                  type="monotone" dataKey="stockOut" name="Stock out" stroke="var(--dashboard-stock-out)"
                  strokeWidth={2} strokeDasharray="5 4" fill="none" isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </>
      ) : (
        <PanelMessage title="No movement in this period" detail="Receipts, adjustments, transfers, and asset assignments will appear here." />
      ))}
    </DashboardPanel>
  )
}

function CategoryPanel({ request, onRetry }) {
  const { status, data, error } = request
  const total = data?.reduce((sum, category) => sum + category.quantity, 0)

  return (
    <DashboardPanel title="Stock by category" subtitle="Share of units on hand">
      {status === 'loading' && <PanelLoading label="Loading category data" />}
      {status === 'error' && <PanelMessage title="Unable to load category stock" detail={error} onRetry={onRetry} />}
      {status === 'success' && (total > 0 ? (
        <ul className="dashboard-category-list" aria-label="Category stock breakdown" tabIndex={0}>
          {data.map(category => {
            const share = category.quantity / total
            return (
              <li key={category.id}>
                <div className="dashboard-category-label">
                  <span>{category.name}</span>
                  <span className="dashboard-category-units">{number(category.quantity)}<span className="sr-only"> units</span></span>
                  <span className="dashboard-category-share">{share < 0.001 ? '<0.1%' : percent.format(share)}</span>
                </div>
                <div className="dashboard-category-track" aria-hidden="true">
                  <span style={{ width: share * 100 + '%' }} />
                </div>
              </li>
            )
          })}
        </ul>
      ) : (
        <PanelMessage title="No stock by category yet" detail="Categories appear here when their products have stock on hand." />
      ))}
    </DashboardPanel>
  )
}

function LowStockPanel({ products, loading }) {
  return (
    <DashboardPanel title="Low stock products" action={<DashboardLink to="/monitoring/low-stock">View all</DashboardLink>}>
      {loading ? <PanelLoading label="Loading low stock products" /> : products.length ? (
        <>
          <div className="dashboard-stock-columns" aria-hidden="true">
            <span>Product</span><span>Warehouse</span><span>On hand / Min.</span><span>Status</span>
          </div>
          <ul className="dashboard-stock-list">
            {products.slice(0, 5).map(product => {
              const status = productStatus({
                stock: product.quantity, reserved: product.reservedQuantity, min: product.minimumStock, reorder: product.reorderPoint
              })
              const locations = product.stocks.map(stock => stock.warehouse.name).join(', ')
              return (
                <li key={product.id}>
                  <Link to={'/products/' + product.id} className="dashboard-stock-row">
                    <div className="dashboard-stock-product">
                      <ProductVisual product={{ ...product, image: assetUrl(product.image) }} size="sm" />
                      <div>
                        <p>{product.name}</p>
                        <div className="dashboard-stock-meta">
                          <span>{product.sku}</span>
                          <span aria-hidden="true">·</span>
                          <span>{product.category.name}</span>
                        </div>
                      </div>
                    </div>
                    <div className="dashboard-stock-location">
                      <span className="sr-only">Warehouse </span>
                      {locations || '—'}
                    </div>
                    <div className="dashboard-stock-level">
                      <span className="dashboard-stock-level-label" aria-hidden="true">On hand / min.</span>
                      <span className="sr-only">On hand </span><strong>{number(product.quantity)}</strong>
                      <span aria-hidden="true"> / </span>
                      <span className="sr-only">Minimum </span>{number(product.minimumStock)}
                    </div>
                    <Badge className="dashboard-stock-status">{status}</Badge>
                  </Link>
                </li>
              )
            })}
          </ul>
        </>
      ) : <PanelMessage title="No low stock products" />}
    </DashboardPanel>
  )
}

function ActivityPanel({ activity, loading }) {
  return (
    <DashboardPanel title="Recent activity" action={<DashboardLink to="/monitoring/stock-movement">View activity</DashboardLink>}>
      {loading ? <PanelLoading label="Loading recent activity" /> : activity.length ? (
        <ol className="dashboard-activity-list" aria-label="Latest inventory events" tabIndex={0}>
          {activity.map(entry => (
            <li key={entry.id}>
              <p>{entry.description}</p>
              <div className="dashboard-activity-meta">
                <span>{entry.user ? [entry.user.firstName, entry.user.lastName].filter(Boolean).join(' ') : 'System'}</span>
                <time dateTime={entry.createdAt}>{new Date(entry.createdAt).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' })}</time>
              </div>
            </li>
          ))}
        </ol>
      ) : <PanelMessage title="No activity records yet" />}
    </DashboardPanel>
  )
}

export default function Dashboard() {
  const { products, movements, warehouses } = useInventory()
  const [preferences, setPreferences] = useState(null)
  const [preferencesError, setPreferencesError] = useState('')
  const [warehouse, setWarehouse] = useState('')
  const [period, setPeriod] = useState('30d')
  const [overview, setOverview] = useState(loadingRequest)
  const [movement, setMovement] = useState(loadingRequest)
  const [category, setCategory] = useState(loadingRequest)
  const [preferencesRetry, setPreferencesRetry] = useState(0)
  const [overviewRetry, setOverviewRetry] = useState(0)
  const [movementRetry, setMovementRetry] = useState(0)
  const [categoryRetry, setCategoryRetry] = useState(0)

  useEffect(() => {
    let active = true
    setPreferencesError('')
    getPreferences().then(({ data }) => {
      if (!active) return
      setPreferences(data)
      setWarehouse(data.effectiveWarehouseId || '')
      setPeriod(data.dashboard.defaultPeriod || '30d')
    }).catch(error => {
      if (active) setPreferencesError(error.message || 'Unable to load dashboard preferences.')
    })
    return () => { active = false }
  }, [preferencesRetry])

  useEffect(() => {
    if (!preferences) return
    let active = true
    setOverview(loadingRequest)
    getDashboardOverview(warehouse).then(data => {
      if (active) setOverview({ status: 'success', data })
    }).catch(error => {
      if (active) setOverview({ status: 'error', error: error.message || 'Unable to load dashboard totals.' })
    })
    return () => { active = false }
  }, [warehouse, preferences, products, movements, overviewRetry])

  useEffect(() => {
    if (!preferences) return
    let active = true
    setMovement(loadingRequest)
    getDashboardMovements(period, warehouse).then(({ data }) => {
      if (!active) return
      const points = (Array.isArray(data) ? data : []).map(point => ({
        date: point.date,
        stockIn: Number(point.stockIn) || 0,
        stockOut: Number(point.stockOut) || 0
      }))
      setMovement({ status: 'success', data: points })
    }).catch(error => {
      if (active) setMovement({ status: 'error', error: error.message })
    })
    return () => { active = false }
  }, [period, warehouse, preferences, movements, movementRetry])

  useEffect(() => {
    if (!preferences) return
    let active = true
    setCategory(loadingRequest)
    getCategoryDistribution(warehouse).then(({ data }) => {
      if (!active) return
      const categories = (Array.isArray(data) ? data : [])
        .map(item => ({ ...item, quantity: Number(item.quantity) }))
        .filter(item => item.quantity > 0)
      setCategory({ status: 'success', data: categories })
    }).catch(error => {
      if (active) setCategory({ status: 'error', error: error.message })
    })
    return () => { active = false }
  }, [warehouse, preferences, products, movements, categoryRetry])

  const summary = overview.data?.summary
  const overviewLoading = overview.status === 'loading'
  const error = preferencesError || overview.error
  const { cards = [], charts = [] } = preferences?.dashboard || {}
  const panels = {
    movement: <MovementPanel request={movement} period={period} onPeriodChange={setPeriod} onRetry={() => setMovementRetry(count => count + 1)} />,
    category: <CategoryPanel request={category} onRetry={() => setCategoryRetry(count => count + 1)} />,
    lowStock: <LowStockPanel products={overview.data?.low || []} loading={overviewLoading} />,
    activity: <ActivityPanel activity={overview.data?.activity || []} loading={overviewLoading} />
  }
  const panelRows = []
  for (let index = 0; index < charts.length; index += 2) {
    panelRows.push(charts.slice(index, index + 2))
  }

  function retryDashboard() {
    if (preferences) setOverviewRetry(count => count + 1)
    else setPreferencesRetry(count => count + 1)
  }

  return (
    <div className="inventory-dashboard">
      <header className="dashboard-titlebar">
        <h1 className="font-display">Inventory Dashboard</h1>
        {preferences && (
          <div className="dashboard-controls">
            <label className="dashboard-warehouse">
              <span className="dashboard-warehouse-label"><Warehouse size={15} aria-hidden="true" /> Warehouse</span>
              <select aria-label="Dashboard warehouse" className="field" value={warehouse} onChange={event => setWarehouse(event.target.value)}>
                <option value="">All accessible warehouses</option>
                {warehouses.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}
              </select>
            </label>
            <Link to="/profile/preferences" className="dashboard-customize"><SlidersHorizontal size={16} aria-hidden="true" />Customize</Link>
          </div>
        )}
      </header>

      {preferences?.warehouseWarning && <p className="dashboard-warning" role="status">{preferences.warehouseWarning}</p>}

      {error ? (
        <div className="dashboard-panel">
          <PanelMessage title="Unable to load the dashboard" detail={error} onRetry={retryDashboard} retryLabel="Retry dashboard" />
        </div>
      ) : !preferences ? (
        <div className="dashboard-panel"><PanelLoading label="Loading dashboard preferences" /></div>
      ) : (
        <div className="dashboard-body">
          {cards.length > 0 && <InventorySummary cards={cards} summary={summary} loading={overviewLoading} />}
          {summary && Number(summary.totalProducts) === 0 && Number(summary.totalInventoryUnits) === 0 && (
            <div className="dashboard-panel">
              <PanelMessage title="No inventory in this view" detail="Stock levels and movement will appear after products are stocked in these warehouses." />
            </div>
          )}
          {panelRows.map(([first, second]) => {
            const layout = !second ? undefined
              : widePanels.has(first) === widePanels.has(second) ? 'balanced'
                : widePanels.has(first) ? 'wide-first' : 'wide-second'
            return (
              <div className="dashboard-panel-row" key={first} data-layout={layout}>
                {panels[first]}
                {second && panels[second]}
              </div>
            )
          })}
          {cards.length === 0 && charts.length === 0 && (
            <div className="dashboard-panel"><PanelMessage title="No dashboard sections selected" detail="Use Customize to choose which totals and sections to show." /></div>
          )}
        </div>
      )}
    </div>
  )
}
