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
    <section className="panel p-4 sm:p-5 [container:widget/inline-size]" aria-labelledby={titleId}>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id={titleId} className="font-display text-[17px] font-bold tracking-tight">{title}</h2>
          {subtitle && <p className="mt-1 text-[13px] subtle">{subtitle}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  )
}

function PanelMessage({ title, detail, onRetry, retryLabel = 'Try again' }) {
  return (
    <div className="flex min-h-40 flex-col items-center justify-center gap-4 px-3 text-center text-sm [overflow-wrap:anywhere]">
      <div role={onRetry ? 'alert' : undefined}>
        <p className="font-bold">{title}</p>
        {detail && <p className="mt-1.5 max-w-md subtle">{detail}</p>}
      </div>
      {onRetry && <Button variant="secondary" icon={RefreshCw} onClick={onRetry}>{retryLabel}</Button>}
    </div>
  )
}

function PanelLoading({ label, chart = false }) {
  return (
    <div role="status" className="py-3">
      <span className="sr-only">{label}</span>
      {chart ? (
        <div aria-hidden="true" className="skeleton h-60" />
      ) : (
        <div aria-hidden="true" className="grid gap-4 [&>span]:h-10">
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
    <Link to={to} className="inline-flex items-center gap-1 rounded text-[13px] font-bold text-[var(--accent)] hover:underline">
      {children}
      <ArrowRight size={15} aria-hidden="true" />
    </Link>
  )
}

function InventorySummary({ cards, summary, loading }) {
  return (
    <dl className="flex flex-wrap gap-px overflow-hidden rounded-2xl border border-[#213c64] bg-[#32496b] text-white shadow-card" aria-label="Inventory totals" aria-busy={loading}>
      {cards.map(key => {
        const { label, field, icon: Icon, tone, format = number, note } = metrics[key]
        const amount = summary?.[field]
        const value = loading ? '—' : format(amount)
        return (
          <div className="group min-w-0 flex-[1_0_calc(50%-1px)] bg-[#172f53] px-3 py-4 [@container_overview_(min-width:35rem)]:basis-[calc(33.33%-1px)] [@container_overview_(min-width:68rem)]:px-5 [@container_overview_(min-width:61rem)]:basis-0 [@container_overview_(min-width:61rem)]:py-5" key={key} data-metric={key} data-tone={Number(amount) > 0 ? tone : undefined}>
            <dt className="flex items-center gap-2 text-xs font-medium text-blue-100 [&>svg]:shrink-0"><Icon size={16} aria-hidden="true" />{label}</dt>
            <dd className="mt-2 font-display text-xl font-bold tracking-tight tabular-nums [overflow-wrap:anywhere] group-data-[tone=warning]:text-amber-300 group-data-[tone=critical]:text-rose-300 [@container_overview_(min-width:36rem)]:text-2xl data-[compact=true]:!text-lg" data-compact={value.length > 11}>
              {loading ? <span className="block h-7 w-16 animate-pulse rounded bg-white/15 motion-reduce:animate-none" aria-hidden="true" /> : value}
            </dd>
            {note && <dd className="mt-0.5 text-[11px] text-blue-100/80">{note}</dd>}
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
        <select aria-label="Inventory chart period" className="field w-auto max-w-full py-2 text-[13px] font-medium" value={period} onChange={event => onPeriodChange(event.target.value)}>
          {periods.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      }
    >
      {status === 'loading' && <PanelLoading label="Loading inventory movement" chart />}
      {status === 'error' && <PanelMessage title="Unable to load inventory movement" detail={error} onRetry={onRetry} />}
      {status === 'success' && (hasMovement ? (
        <>
          <ul className="mb-4 flex flex-wrap gap-x-6 gap-y-1.5 text-[13px] subtle [&_strong]:tabular-nums [&_strong]:text-[var(--text)]" aria-label="Movement totals for this period">
            <li className="flex items-center gap-2"><span className="w-5 border-t-[3px] border-[var(--accent)]" aria-hidden="true" />Stock in <strong>{number(totals.stockIn)}</strong></li>
            <li className="flex items-center gap-2"><span className="w-5 border-t-2 border-dashed border-[var(--dashboard-stock-out)]" aria-hidden="true" />Stock out <strong>{number(totals.stockOut)}</strong></li>
          </ul>
          <div className="h-52 min-w-0 sm:h-60">
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <AreaChart data={data} margin={{ top: 8, right: 16, left: 0, bottom: 0 }} accessibilityLayer>
                <CartesianGrid stroke="var(--border)" vertical={false} />
                <XAxis
                  dataKey="date" axisLine={false} tickLine={false} tickMargin={10} minTickGap={24}
                  tick={{ fill: 'var(--muted)', fontSize: 11 }}
                  tickFormatter={value => formatMovementDate(value)}
                  interval="preserveStartEnd"
                />
                <YAxis
                  width={42} axisLine={false} tickLine={false} tickMargin={8} allowDecimals={false}
                  tick={{ fill: 'var(--muted)', fontSize: 11 }}
                  tickFormatter={value => compactNumber.format(value)}
                />
                <Tooltip
                  contentStyle={tooltipStyle}
                  labelFormatter={value => formatMovementDate(value, true)}
                  formatter={value => number(value)}
                />
                <Area
                  type="monotone" dataKey="stockIn" name="Stock in" stroke="var(--accent)"
                  strokeWidth={2.5} fill="var(--accent)" fillOpacity={0.12} isAnimationActive={false}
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
        <ul className="max-h-72 space-y-5 overflow-y-auto rounded pr-1" aria-label="Category stock breakdown" tabIndex={0}>
          {data.map(category => {
            const share = category.quantity / total
            return (
              <li key={category.id}>
                <div className="mb-2 grid grid-cols-[minmax(0,1fr)_auto_3.25rem] items-baseline gap-2 text-[13px] font-semibold tabular-nums [overflow-wrap:anywhere]">
                  <span>{category.name}</span>
                  <span className="text-right">{number(category.quantity)}<span className="sr-only"> units</span></span>
                  <span className="text-right font-medium subtle">{share < 0.001 ? '<0.1%' : percent.format(share)}</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-[var(--hover)]" aria-hidden="true">
                  <span className="block h-full rounded-full bg-[var(--accent)]" style={{ width: share * 100 + '%' }} />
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

const stockColumns = 'items-center gap-x-3 [@container_widget_(min-width:33rem)]:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)_6rem_6rem]'

function LowStockPanel({ products, loading }) {
  return (
    <DashboardPanel title="Low stock products" action={<DashboardLink to="/monitoring/low-stock">View all</DashboardLink>}>
      {loading ? <PanelLoading label="Loading low stock products" /> : products.length ? (
        <>
          <div className={`${stockColumns} hidden border-b divider pb-2.5 text-xs font-semibold subtle [@container_widget_(min-width:33rem)]:grid`} aria-hidden="true">
            <span>Product</span><span>Warehouse</span><span className="text-right">On hand / Min.</span><span className="text-right">Status</span>
          </div>
          <ul className="divide-y divide-[var(--border)]">
            {products.slice(0, 5).map(product => {
              const status = productStatus({
                stock: product.quantity, reserved: product.reservedQuantity, min: product.minimumStock, reorder: product.reorderPoint
              })
              const locations = product.stocks.map(stock => stock.warehouse.name).join(', ')
              return (
                <li key={product.id}>
                  <Link to={'/products/' + product.id} className={`${stockColumns} grid grid-cols-[minmax(0,1fr)_auto] gap-y-2 rounded-lg py-3 text-[13px] [overflow-wrap:anywhere] hover:bg-[var(--hover)]`}>
                    <div className="col-span-2 flex min-w-0 items-center gap-3 [@container_widget_(min-width:33rem)]:col-span-1">
                      <ProductVisual product={{ ...product, image: assetUrl(product.image) }} size="sm" />
                      <div className="min-w-0">
                        <p className="font-semibold">{product.name}</p>
                        <div className="mt-1 flex flex-wrap gap-x-1.5 text-xs subtle">
                          <span>{product.sku}</span>
                          <span aria-hidden="true">·</span>
                          <span>{product.category.name}</span>
                        </div>
                      </div>
                    </div>
                    <div className="min-w-0 text-xs subtle [@container_widget_(min-width:33rem)]:text-[13px]">
                      <span className="sr-only">Warehouse </span>
                      {locations || '—'}
                    </div>
                    <div className="text-right text-xs tabular-nums [@container_widget_(min-width:33rem)]:text-[13px]">
                      <span className="mb-0.5 block text-[11px] subtle [@container_widget_(min-width:33rem)]:hidden" aria-hidden="true">On hand / min.</span>
                      <span className="sr-only">On hand </span><strong>{number(product.quantity)}</strong>
                      <span aria-hidden="true"> / </span>
                      <span className="sr-only">Minimum </span>{number(product.minimumStock)}
                    </div>
                    <Badge className="justify-self-start [@container_widget_(min-width:33rem)]:justify-self-end">{status}</Badge>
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
        <ol className="max-h-[24rem] overflow-y-auto rounded pl-1 pr-1 text-[13px] [overflow-wrap:anywhere]" aria-label="Latest inventory events" tabIndex={0}>
          {activity.map(entry => (
            <li key={entry.id} className="relative border-l divider pb-5 pl-5 last:border-transparent last:pb-0">
              <span aria-hidden="true" className="absolute -left-1 top-1.5 size-2 rounded-full bg-[var(--accent)] ring-4 ring-[var(--surface)]" />
              <p className="font-medium leading-relaxed">{entry.description}</p>
              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs subtle">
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
    <div className="min-w-0 space-y-5 [container:overview/inline-size] [--dashboard-stock-out:#087c7a] dark:[--dashboard-stock-out:#62cbc5]">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-display text-2xl font-extrabold tracking-tight sm:text-[28px]">Inventory Dashboard</h1>
        {preferences && (
          <div className="grid w-full items-center gap-2.5 [@container_overview_(min-width:26rem)]:grid-cols-[minmax(0,1fr)_auto] [@container_overview_(min-width:44rem)]:w-[26rem]">
            <label className="relative min-w-0">
              <Warehouse className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 subtle" size={16} aria-hidden="true" />
              <select aria-label="Dashboard warehouse" className="field truncate pl-9 pr-2" value={warehouse} onChange={event => setWarehouse(event.target.value)}>
                <option value="">All accessible warehouses</option>
                {warehouses.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}
              </select>
            </label>
            <Link to="/profile/preferences" className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-[10px] border divider bg-[var(--surface)] px-4 text-sm font-semibold hover:bg-[var(--hover)]"><SlidersHorizontal size={16} aria-hidden="true" />Customize</Link>
          </div>
        )}
      </header>

      {preferences?.warehouseWarning && <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-900/30 dark:text-amber-200" role="status">{preferences.warehouseWarning}</p>}

      {error ? (
        <div className="panel p-4 sm:p-5 [container:widget/inline-size]">
          <PanelMessage title="Unable to load the dashboard" detail={error} onRetry={retryDashboard} retryLabel="Retry dashboard" />
        </div>
      ) : !preferences ? (
        <div className="panel p-4 sm:p-5 [container:widget/inline-size]"><PanelLoading label="Loading dashboard preferences" /></div>
      ) : (
        <div className="grid grid-cols-1 gap-5">
          {cards.length > 0 && <InventorySummary cards={cards} summary={summary} loading={overviewLoading} />}
          {summary && Number(summary.totalProducts) === 0 && Number(summary.totalInventoryUnits) === 0 && (
            <div className="panel p-4 sm:p-5 [container:widget/inline-size]">
              <PanelMessage title="No inventory in this view" detail="Stock levels and movement will appear after products are stocked in these warehouses." />
            </div>
          )}
          {panelRows.map(([first, second]) => {
            const layout = !second ? ''
              : widePanels.has(first) === widePanels.has(second) ? '[@container_overview_(min-width:52rem)]:grid-cols-2'
                : widePanels.has(first)
                  ? '[@container_overview_(min-width:52rem)]:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]'
                  : '[@container_overview_(min-width:52rem)]:grid-cols-[minmax(0,1fr)_minmax(0,1.7fr)]'
            return (
              <div className={`grid min-w-0 grid-cols-1 gap-5 ${layout}`} key={first}>
                {panels[first]}
                {second && panels[second]}
              </div>
            )
          })}
          {cards.length === 0 && charts.length === 0 && (
            <div className="panel p-4 sm:p-5 [container:widget/inline-size]"><PanelMessage title="No dashboard sections selected" detail="Use Customize to choose which totals and sections to show." /></div>
          )}
        </div>
      )}
    </div>
  )
}
