import { supportsCompanyArchive, supportsReceiptRegister } from '../lib/apiFeatures.js'
import { RecordAttachments } from '../components/RecordAttachments.jsx'
import RouteErrorBoundary from '../components/RouteErrorBoundary.jsx'
import { lazy, Suspense, useCallback, useEffect, useId, useRef, useState } from 'react'
import { Link, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom'
import * as Dropdown from '@radix-ui/react-dropdown-menu'
import { Activity, ArrowLeftRight, Bell, Blocks, Boxes, ChartNoAxesCombined, ChevronDown, ChevronLeft, ChevronRight, CircleAlert, CircleHelp, ClipboardList, FileClock, FileText, FolderTree, HardDrive, LayoutDashboard, Menu, Moon, Package, PackageCheck, PackageMinus, Plus, Search, Settings, ShieldCheck, Sun, Tags, Truck, Users, Warehouse, Wrench, X } from 'lucide-react'
import { useInventory } from '../context/InventoryContext.jsx'
import { can } from '../lib/permissions.js'
import { errorText, safeMessage } from '../lib/errors.js'
import { canOpenWorkspacePage, currentNavigationItem, permittedNavigation, workspaceLanding } from '../lib/navigation.js'
import { sectionsForLocation, shellSections } from '../lib/workspaceSections.js'
import { ActionMenu, Button, IconButton, LoadingSkeleton, Modal, Toast } from '../components/ui.jsx'

const GlobalSearch = lazy(() => import('../components/GlobalSearch.jsx'))

export const navigation = [
  {label:'Overview',items:[{label:'Dashboard',path:'/',icon:LayoutDashboard}]},
  {label:'Inventory',items:[{label:'Products',path:'/products',icon:Package},{label:'Categories',path:'/categories',icon:FolderTree},{label:'Brands',path:'/brands',icon:Tags},{label:'Stock Management',path:'/inventory/stock',icon:Boxes},{label:'Stock Conditions',path:'/inventory/conditions',icon:ShieldCheck},{label:'Stock Counts',path:'/inventory/stock-counts',icon:ClipboardList},{label:'Reservations',path:'/inventory/reservations',icon:PackageCheck},{label:'Scan & Labels',path:'/inventory/scanner',icon:Search},{label:'Serial Numbers',path:'/inventory/serial-numbers',icon:HardDrive},{label:'Warehouses',path:'/warehouses',icon:Warehouse},{label:'Stock Transfers',path:'/inventory/transfers',icon:ArrowLeftRight}]},
  {label:'Document Tracking',items:[
    {label:'Documents',path:'/documents',icon:FileText},
    ...(supportsCompanyArchive ? [{label:'Company Archive',path:'/documents/archive',icon:FolderTree}] : []),
    ...(supportsReceiptRegister ? [{label:'Purchase receipts',path:'/documents/receipts',icon:ClipboardList}] : []),
  ]},
  {label:'Procurement Management',items:[
    {label:'Procurement Overview',path:'/procurement/overview',icon:LayoutDashboard},
    {label:'Client Projects',path:'/procurement/projects',icon:ClipboardList},
    {label:'Procurement Calendar',path:'/procurement/calendar',icon:FileClock},
    {label:'Procuring Entities',path:'/procurement/clients',icon:Users},
    {label:'Procurement Reports',path:'/procurement/reports',icon:ChartNoAxesCombined},
  ]},
  {label:'Procurement',items:[{label:'Reorder Suggestions',path:'/procurement/reorder',icon:PackageCheck},{label:'Supplier Performance',path:'/procurement/supplier-performance',icon:ChartNoAxesCombined},{label:'Suppliers',path:'/procurement/suppliers',icon:Truck},{label:'Purchase Requests',path:'/procurement/purchase-requests',icon:FileText},{label:'RFQs & Quotations',path:'/procurement/rfqs',icon:FileText},{label:'Purchase Orders',path:'/procurement/purchase-orders',icon:ClipboardList},{label:'Receiving',path:'/procurement/receiving',icon:PackageCheck},{label:'Supplier Returns',path:'/procurement/supplier-returns',icon:PackageMinus},{label:'Purchase History',path:'/procurement/history',icon:FileClock}]},
  {label:'Asset Management',items:[{label:'Assets',path:'/assets',icon:Blocks},{label:'Assigned Equipment',path:'/assets/assigned',icon:Users},{label:'Warranty Tracking',path:'/assets/warranties',icon:ShieldCheck},{label:'Maintenance Records',path:'/assets/maintenance',icon:Wrench},{label:'Preventive Maintenance',path:'/assets/preventive-maintenance',icon:Wrench},{label:'Warranty Claims',path:'/assets/warranty-claims',icon:ShieldCheck}]},
  {label:'Monitoring',items:[{label:'Low Stock',path:'/monitoring/low-stock',icon:CircleAlert},{label:'Out of Stock',path:'/monitoring/out-of-stock',icon:PackageMinus},{label:'Expiring Warranty',path:'/monitoring/expiring-warranty',icon:FileClock},{label:'Stock Movement',path:'/monitoring/stock-movement',icon:Activity}]},
  {label:'Management',items:[{label:'Attachments',path:'/attachments',icon:FileText},{label:'Inventory Imports',path:'/imports',icon:FileText},{label:'Reports',path:'/reports',icon:ChartNoAxesCombined},{label:'Users',path:'/management/users',icon:Users},{label:'Roles & Permissions',path:'/management/roles',icon:ShieldCheck},{label:'Activity Logs',path:'/management/activity',icon:FileText}]},
  {label:'System',items:[{label:'Report Schedules',path:'/profile/report-schedules',icon:FileClock},{label:'System Health',path:'/system/health',icon:Activity},{label:'Backups',path:'/system/backups',icon:HardDrive},{label:'Retention',path:'/system/retention',icon:FileClock},{label:'API Documentation',path:'/system/docs',icon:FileText},{label:'Sessions',path:'/profile/sessions',icon:ShieldCheck},{label:'Settings',path:'/settings',icon:Settings}]}
]

function ScrollToTop() { const {pathname}=useLocation();useEffect(()=>{window.scrollTo({top:0,behavior:'instant'})},[pathname]);return null }

function Logo({ collapsed = false }) {
  const { settings } = useInventory()
  const customLogo = settings.logo
  return <Link to="/" aria-label="TechStock Inventory home" className="flex min-w-0 items-center gap-3">
    <span className="relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-brand-600 shadow-[0_4px_12px_rgba(36,88,217,.23)]">
      <img src={customLogo || '/cybence-logo.png'} alt="" width="36" height="36"
        className={customLogo ? 'h-full w-full object-cover' : 'h-full w-full bg-white object-contain p-1'} />
      <span className="absolute -right-1 -top-1 h-2 w-2 rounded-full border-2 border-white bg-emerald-400" />
    </span>
    {!collapsed && <span className="min-w-0">
      <strong className="block truncate font-display text-[15px] font-extrabold tracking-[-.04em]">TechStock</strong>
      <small className="block -mt-0.5 text-[10px] font-semibold uppercase tracking-[.19em] subtle">Inventory</small>
    </span>}
  </Link>
}

const sidebarGroupIcons = {
  Inventory: Boxes,
  'Document Tracking': FileText,
  'Procurement Management': ClipboardList,
  Procurement: Truck,
  'Asset Management': Blocks,
  Monitoring: Activity,
  Management: Users,
  System: Settings
}
const hiddenProcurementLinks = new Set(['/procurement/purchase-orders', '/procurement/rfqs', '/procurement/purchase-requests'])
const navigationFor = user => permittedNavigation(navigation, user, hiddenProcurementLinks)

const sidebarActive = 'bg-[color-mix(in_srgb,var(--accent)_9%,var(--surface))] text-[var(--accent)]'
const sidebarRow = 'flex w-full hover:bg-[var(--hover)] items-center rounded-[10px] text-left text-[13px] leading-5 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand-500'
const sidebarTopRow = 'min-h-11 gap-2.5 px-3 py-2 font-semibold lg:min-h-10'

function SidebarLink({ item, active, compact = false, nested = false, onClick }) {
  const spacing = nested ? 'min-h-11 px-2.5 py-1.5 lg:min-h-9' : sidebarTopRow

  return (
    <Link
      to={item.path}
      aria-current={active ? 'page' : undefined}
      aria-label={compact ? item.label : undefined}
      title={compact ? item.label : undefined}
      className={`${sidebarRow} ${spacing} ${compact ? 'justify-center' : ''} ${active ? sidebarActive + ' font-semibold' : ''}`}
      onClick={onClick}
    >
      {!nested && <item.icon size={17} strokeWidth={1.9} aria-hidden="true" className="shrink-0"/>}
      {!compact && <span className="min-w-0 break-words">{item.label}</span>}
    </Link>
  )
}

function SidebarGroup({ group, activeItem, compact, expanded, onToggle, onLinkClick }) {
  const panelId = useId()
  const trigger = useRef(null)
  const Icon = sidebarGroupIcons[group.label] ?? group.items[0].icon
  const current = group.items.includes(activeItem)

  function handleKeyDown(event) {
    if (expanded && event.key === 'Escape') {
      event.preventDefault()
      onToggle()
      trigger.current?.focus()
    }
  }

  return (
    <li onKeyDown={handleKeyDown}>
      <button
        type="button"
        ref={trigger}
        aria-expanded={expanded}
        aria-controls={panelId}
        aria-label={compact ? group.label : undefined}
        title={compact ? group.label : undefined}
        className={`${sidebarRow} ${sidebarTopRow} ${compact ? 'justify-center' : ''} ${current ? expanded ? 'text-[var(--accent)]' : sidebarActive : ''}`}
        onClick={onToggle}
      >
        <Icon size={17} strokeWidth={1.9} aria-hidden="true" className="shrink-0"/>
        {!compact && (
          <>
            <span className="min-w-0 flex-1 break-words">{group.label}</span>
            <ChevronRight
              size={14}
              aria-hidden="true"
              className={`shrink-0 opacity-70 transition-transform duration-200 ${expanded ? 'rotate-90' : ''}`}
            />
          </>
        )}
      </button>
      <div id={panelId} className={`grid transition-[grid-template-rows,opacity] duration-200 ${expanded ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'}`} inert={expanded ? undefined : ''}>
        <div className="min-h-0 overflow-hidden">
          <ul className="ml-5 space-y-0.5 border-l border-[var(--border)] py-1 pl-4">
            {group.items.map(item => (
              <li key={item.path}>
                <SidebarLink item={item} active={item === activeItem} nested onClick={onLinkClick}/>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </li>
  )
}

function Sidebar({ collapsed, onToggle, mobileOpen, onMobileClose, mobileTriggerRef }) {
  const compact = collapsed && !mobileOpen
  const closeDrawer = mobileOpen ? onMobileClose : undefined
  const closeButtonRef = useRef(null)
  const { pathname } = useLocation()
  const { user } = useInventory()
  const visibleNavigation = navigationFor(user)
  const activeItem = currentNavigationItem(pathname, visibleNavigation)
  const activeGroup = visibleNavigation.find(group => group.items.includes(activeItem))?.label
  const [expandedGroups, setExpandedGroups] = useState(() => activeGroup ? [activeGroup] : [])

  useEffect(() => {
    if (activeGroup) setExpandedGroups(groups => groups.includes(activeGroup) ? groups : [...groups, activeGroup])
  }, [activeGroup, pathname])
  useEffect(() => { onMobileClose() }, [onMobileClose, pathname])
  useEffect(() => {
    if (!mobileOpen) return

    const desktop = window.matchMedia('(min-width: 1024px)')
    const closeOnDesktop = () => { if (desktop.matches) onMobileClose() }

    closeButtonRef.current?.focus({ preventScroll: true })
    desktop.addEventListener('change', closeOnDesktop)
    return () => {
      desktop.removeEventListener('change', closeOnDesktop)
      mobileTriggerRef.current?.focus({ preventScroll: true })
    }
  }, [mobileOpen, mobileTriggerRef, onMobileClose])

  function toggleGroup(label) {
    setExpandedGroups(groups => !compact && groups.includes(label) ? groups.filter(item => item !== label) : [...new Set([...groups, label])])
    if (compact) onToggle()
  }
  function handleDrawerKeyDown(event) {
    if (mobileOpen && !event.defaultPrevented && event.key === 'Escape') onMobileClose()
  }

  return (
    <>
      <div
        aria-hidden="true"
        className={`fixed inset-0 z-40 bg-slate-950/45 transition lg:hidden ${mobileOpen ? 'visible opacity-100' : 'invisible opacity-0'}`}
        onClick={onMobileClose}
      />
      <aside
        id="inventory-sidebar"
        onKeyDown={handleDrawerKeyDown}
        className={`fixed inset-y-0 left-0 z-50 flex flex-col border-r border-[var(--border)] bg-[var(--surface)] duration-200 lg:z-30 ${mobileOpen ? 'visible translate-x-0 transition-transform' : 'invisible -translate-x-full transition-[width,transform,visibility] lg:visible lg:translate-x-0'} ${compact ? 'w-[72px]' : 'w-[254px]'}`}
      >
        <div className={`flex h-[60px] sm:h-[68px] shrink-0 items-center border-b divider ${compact ? 'justify-center px-3' : 'justify-between px-5'}`}>
          <Logo collapsed={compact}/>
          {!compact && (
            <div className="flex items-center">
              <IconButton ref={closeButtonRef} icon={X} label="Close navigation" onClick={onMobileClose} className="lg:hidden"/>
              <IconButton icon={ChevronLeft} label="Collapse sidebar" onClick={onToggle} className="hidden lg:inline-flex"/>
            </div>
          )}
        </div>
        <nav aria-label="Main navigation" className="flex-1 overflow-y-auto px-3 py-4">
          <ul className="space-y-1">
            {visibleNavigation.map(group => {
              const [firstItem] = group.items
              const dashboard = group.items.length === 1 && firstItem.path === '/'
              if (dashboard) {
                return (
                  <li key={group.label}>
                    <SidebarLink item={firstItem} active={firstItem === activeItem} compact={compact} onClick={closeDrawer}/>
                  </li>
                )
              }
              return (
                <SidebarGroup
                  key={group.label}
                  group={group}
                  activeItem={activeItem}
                  compact={compact}
                  expanded={!compact && expandedGroups.includes(group.label)}
                  onToggle={() => toggleGroup(group.label)}
                  onLinkClick={closeDrawer}
                />
              )
            })}
          </ul>
        </nav>
        {compact && (
          <div className="shrink-0 border-t divider p-3 text-center">
            <IconButton icon={ChevronRight} label="Expand sidebar" onClick={onToggle}/>
          </div>
        )}
      </aside>
    </>
  )
}



function NotificationMenu() { const {notifications,markNotification}=useInventory(); const navigate=useNavigate(); const unread=notifications.filter(n=>!n.read).length; return <Dropdown.Root><Dropdown.Trigger asChild><button aria-label={`Notifications, ${unread} unread`} className="relative flex h-9 w-9 items-center justify-center rounded-[10px] text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--text)]"><Bell size={18}/>{unread>0&&<span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full border-2 border-[var(--surface)] bg-rose-500"/>}</button></Dropdown.Trigger><Dropdown.Portal><Dropdown.Content align="end" sideOffset={8} className="menu-content !w-[min(92vw,390px)] !p-0"><div className="flex items-center justify-between border-b divider px-4 py-3"><div><div className="font-display text-sm font-bold">Notifications</div><div className="text-[11px] subtle">{unread} unread updates</div></div><button onClick={()=>markNotification(null)} className="text-xs font-semibold text-brand-600">Mark all read</button></div><div className="max-h-[400px] overflow-y-auto p-2">{notifications.map(n=><Dropdown.Item key={n.id} onSelect={()=>{markNotification(n.id);navigate(n.path)}} className={`menu-item !items-start !px-3 !py-3 ${n.read?'opacity-70':''}`}><span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.read?'bg-slate-300':n.type==='error'?'bg-rose-500':n.type==='warning'?'bg-amber-500':n.type==='success'?'bg-emerald-500':'bg-brand-500'}`}/><span><span className="block text-xs font-bold">{safeMessage(n.title, 'Notification')}</span><span className="mt-1 block text-xs leading-relaxed subtle">{n.message && errorText(n)}</span><span className="mt-1.5 block text-[10px] subtle">{n.time}</span></span></Dropdown.Item>)}</div></Dropdown.Content></Dropdown.Portal></Dropdown.Root> }

const quickAddActions = {
  '/products': { label: 'Add product', permission: 'products.CREATE', icon: Package, to: '/products/new' },
  '/procurement/purchase-orders': { label: 'Create purchase order', permission: 'purchasing.CREATE', icon: ClipboardList, to: '/procurement/purchase-orders/new' },
  '/inventory/stock': { label: 'Adjust stock', permission: 'inventory.EDIT', icon: Boxes, to: '/inventory/stock?adjust=1' },
  '/procurement/suppliers': { label: 'Add supplier', permission: 'suppliers.CREATE', icon: Truck, to: '/procurement/suppliers?add=1' },
}

function WorkspacePage({ pathname }) {
  const { user, loadWorkspace } = useInventory()
  const allowed = canOpenWorkspacePage(user, pathname)
  const sections = sectionsForLocation(pathname)
  const [pending, setPending] = useState(sections.length > 0)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    if (!allowed || !sections.length) return
    let live = true
    setPending(true)
    setError('')
    loadWorkspace(sections).catch(failure => { if (live) setError(failure.message) })
      .finally(() => { if (live) setPending(false) })
    return () => { live = false }
  }, [allowed, sections, loadWorkspace, retry])

  if (!allowed) {
    const landing = workspaceLanding(navigationFor(user))
    if (pathname === '/') return <Navigate to={landing} replace/>
    return <div className="panel space-y-3 p-6" role="alert">
      <h1 className="text-xl font-bold">Access restricted</h1>
      <p className="text-sm subtle">Your role does not allow this page.</p>
      <Link className="inline-block text-sm font-semibold text-brand-600" to={landing}>Go to your workspace</Link>
    </div>
  }
  if (error) return <div className="panel space-y-3 p-6" role="alert">
    <h1 className="text-xl font-bold">Could not load this page’s data</h1>
    <p className="text-sm subtle">{error}</p>
    <Button onClick={() => setRetry(value => value + 1)}>Try again</Button>
  </div>
  if (pending) return <div aria-busy="true"><LoadingSkeleton rows={6}/></div>
  return <><Suspense fallback={<LoadingSkeleton rows={6}/>}><Outlet/></Suspense><RecordAttachments/></>
}

export default function DashboardLayout() {
  const { toast, user, logout, loadWorkspace } = useInventory()
  const [shellError, setShellError] = useState('')
  const [shellRetry, setShellRetry] = useState(0)
  useEffect(() => {
    let live = true
    setShellError('')
    loadWorkspace(shellSections).catch(failure => { if (live) setShellError(failure.message) })
    return () => { live = false }
  }, [user?.id, loadWorkspace, shellRetry])
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const mobileTriggerRef = useRef(null)
  const closeMobileNavigation = useCallback(() => setMobileOpen(false), [])
  const [dark,setDark]=useState(()=>localStorage.getItem('techstock-theme')==='dark'); const location=useLocation(),quickAdd=quickAddActions[location.pathname],navigate=useNavigate(); useEffect(()=>{document.documentElement.classList.toggle('dark',dark);localStorage.setItem('techstock-theme',dark?'dark':'light')},[dark]); useEffect(()=>{const handler=e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();setPaletteOpen(true)}if(e.key==='Escape')setPaletteOpen(false)};window.addEventListener('keydown',handler);return()=>window.removeEventListener('keydown',handler)},[]); const item=location.pathname==='/profile/preferences'?{label:'My Preferences',path:'/profile/preferences'}:location.pathname.startsWith('/procurement/receipts/')?{label:'Purchase Receipt',path:'/procurement/receipts'}:location.pathname==='/profile'?{label:'My Profile',path:'/profile'}:location.pathname.startsWith('/serial-numbers/')?{label:'Serial Numbers',path:'/inventory/serial-numbers'}:location.pathname==='/inventory/labels'?{label:'Scan & Labels',path:'/inventory/scanner'}:currentNavigationItem(location.pathname,navigation); const group=location.pathname.startsWith('/procurement/receipts/')?{label:'Procurement'}:location.pathname.startsWith('/profile')?{label:'Account'}:navigation.find(g=>g.items.some(i=>i.path===item?.path)); return <div className="min-h-screen bg-[var(--canvas)]"><ScrollToTop/><Sidebar collapsed={collapsed} onToggle={()=>setCollapsed(v=>!v)} mobileOpen={mobileOpen} onMobileClose={closeMobileNavigation} mobileTriggerRef={mobileTriggerRef}/><div inert={mobileOpen ? '' : undefined} className={`flex min-h-screen flex-col transition-[margin] duration-200 ${collapsed?'lg:ml-[72px]':'lg:ml-[254px]'}`}><header className="sticky top-0 z-20 flex h-[60px] items-center justify-between gap-1 border-b divider bg-[var(--surface)] px-2 sm:h-[68px] sm:gap-3 sm:px-6 xl:px-7"><div className="flex min-w-0 items-center gap-1 sm:gap-3"><IconButton ref={mobileTriggerRef} icon={Menu} label="Open navigation" aria-controls="inventory-sidebar" aria-expanded={mobileOpen} onClick={()=>setMobileOpen(true)} className="lg:hidden"/><div className="hidden min-w-0 items-center gap-2 text-xs sm:flex"><span className="subtle hidden whitespace-nowrap xl:inline">{group?.label||'Overview'}</span><ChevronRight size={13} className="subtle hidden shrink-0 xl:block"/><span className="truncate font-semibold">{item?.label||'Dashboard'}</span></div><span className="truncate text-[13px] font-semibold sm:hidden">{item?.label||'Dashboard'}</span></div><div className="flex shrink-0 items-center gap-0 min-[380px]:gap-1 sm:gap-2 xl:gap-2.5"><button onClick={()=>setPaletteOpen(true)} className="hidden h-9 w-[min(21vw,252px)] items-center justify-between rounded-[10px] border border-[var(--border)] bg-[var(--surface-muted)] px-3 text-xs subtle transition hover:border-brand-100 hover:bg-[var(--hover)] md:flex"><span className="flex items-center gap-2"><Search size={15}/>Search anything</span><kbd className="hidden xl:inline-block rounded border border-[var(--border)] bg-[var(--surface)] px-1.5 py-0.5 text-[10px]">Ctrl K</kbd></button><IconButton icon={Search} label="Search" onClick={()=>setPaletteOpen(true)} className="md:hidden"/>{quickAdd && can(user,quickAdd.permission)&&<ActionMenu trigger={<Button size="sm" icon={Plus} aria-label="Quick add" className="!px-2.5 sm:!px-3.5"><span className="hidden lg:inline">Quick add</span><ChevronDown size={13} className="hidden lg:block"/></Button>} items={[{...quickAdd,onSelect:()=>navigate(quickAdd.to)}]} />}<NotificationMenu/><IconButton icon={CircleHelp} label="Help" className="hidden sm:inline-flex" onClick={()=>setHelpOpen(true)}/><IconButton icon={dark?Sun:Moon} label={dark?'Switch to light mode':'Switch to dark mode'} onClick={()=>setDark(v=>!v)}/><ActionMenu trigger={<button aria-label="Open profile menu" className="sm:ml-1 flex items-center gap-2 rounded-xl p-1 hover:bg-[var(--hover)]"><span className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-900 text-[10px] font-bold text-white dark:bg-brand-500">{`${user?.firstName?.[0]||""}${user?.lastName?.[0]||""}`}</span><span className="hidden text-left xl:block"><span className="block text-xs font-bold">{user?.firstName} {user?.lastName}</span><span className="block text-[10px] subtle">{user?.role}</span></span><ChevronDown size={13} className="hidden subtle xl:block"/></button>} items={[{label:'My Profile',icon:Users,onSelect:()=>navigate('/profile')},{label:'Sessions',icon:ShieldCheck,onSelect:()=>navigate('/profile/sessions')},{label:'My Preferences',icon:Settings,onSelect:()=>navigate('/profile/preferences')},...(can(user,'settings.VIEW')?[{label:'Account Settings',icon:Settings,onSelect:()=>navigate('/settings')}]:[]),...(can(user,'users.VIEW')?[{label:'Activity',icon:Activity,onSelect:()=>navigate('/management/activity')}]:[]),{separator:true},{label:'Logout',icon:ArrowLeftRight,onSelect:async()=>{await logout();navigate('/login')}}]} /></div></header><main className="mx-auto w-full min-w-0 max-w-[1620px] flex-1 px-4 py-5 sm:px-6 sm:py-6 xl:px-7">{shellError && <div role="alert" className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border divider p-3 text-sm"><span>Could not load notifications or workspace settings.</span><Button size="sm" variant="secondary" onClick={() => setShellRetry(value => value + 1)}>Retry workspace information</Button></div>}<RouteErrorBoundary key={location.pathname}><div className="page-enter"><WorkspacePage pathname={location.pathname}/></div></RouteErrorBoundary></main><footer className="mx-auto w-full max-w-[1620px] px-4 pb-5 text-[11px] subtle sm:px-6 xl:px-7">© 2026 TechStock Inventory <span className="mx-2">·</span> Inventory workspace</footer></div>{paletteOpen && <Suspense fallback={<span role="status" className="sr-only">Loading search…</span>}><GlobalSearch open onOpenChange={setPaletteOpen}/></Suspense>}<Modal open={helpOpen} onOpenChange={setHelpOpen} title="Help & shortcuts" description="Find your way around TechStock Inventory."><div className="space-y-4 text-sm"><div className="rounded-xl bg-[var(--surface-muted)] p-4"><div className="font-semibold">Global search</div><p className="mt-1 text-xs subtle">Press Ctrl + K to find products, serial numbers, purchase requests, RFQs, quotations, orders, receipts, transfers, suppliers, assets and warranty claims.</p></div><div className="rounded-xl bg-[var(--surface-muted)] p-4"><div className="font-semibold">Inventory workflow</div><p className="mt-1 text-xs subtle">Create products, receive purchase orders to add stock, and use Stock Management to record adjustments.</p></div><div className="rounded-xl bg-[var(--surface-muted)] p-4"><div className="font-semibold">Warehouse transfers</div><p className="mt-1 text-xs subtle">Submit a transfer for approval, ship it from the source, then receive it at the destination.</p></div><p className="text-xs subtle">Need more help? Contact your system administrator.</p></div></Modal><Toast toast={toast}/></div> }

