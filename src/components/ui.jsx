import { cloneElement, forwardRef, isValidElement, useEffect, useId, useMemo, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import * as Dropdown from '@radix-ui/react-dropdown-menu'
import { ArrowDown, ArrowDownUp, ArrowRight, ArrowUp, BatteryCharging, Box, Camera, Check, ChevronLeft, ChevronRight, CircleAlert, Cpu, Ellipsis, HardDrive, Laptop, LoaderCircle, Monitor, Package, Plus, Printer, Search, Server, Shield, SlidersHorizontal, Wifi, X } from 'lucide-react'
import { errorText } from '../lib/errors.js'
import { number } from '../lib/format.js'
import { filterTableRows } from '../lib/tableSearch.js'

export const Button=forwardRef(function Button({children,variant='primary',size='md',icon:Icon,loading=false,className='',...props},ref) {
  const variants={primary:'bg-brand-600 text-white hover:bg-brand-700 shadow-[0_3px_8px_rgba(36,88,217,.16)]',secondary:'border bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--hover)]',ghost:'text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--hover)]',danger:'bg-rose-600 text-white hover:bg-rose-700'}
  const sizes={sm:'h-8 px-3 text-xs',md:'h-9 px-3.5 text-[13px]',lg:'h-10 px-4 text-sm'}
  return <button {...props} ref={ref} disabled={props.disabled||loading} className={`inline-flex shrink-0 items-center justify-center gap-2 rounded-[10px] border border-transparent font-semibold transition-all duration-150 active:scale-[.98] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-100 ${variants[variant]} ${variant==='secondary'?'!border-[var(--border)]':''} ${sizes[size]} ${className}`}>{loading?<LoaderCircle size={15} className="animate-spin"/>:Icon?<Icon size={15} strokeWidth={2}/>:null}{children}</button>
})
export const IconButton=forwardRef(function IconButton({icon:Icon,label,className='',...props},ref) { return <button {...props} ref={ref} aria-label={label} title={label} className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] text-[var(--muted)] transition hover:bg-[var(--hover)] hover:text-[var(--text)] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-100 ${className}`}><Icon size={18}/></button> })
export function Card({children,className=''}) { return <div className={`panel ${className}`}>{children}</div> }
export function PageHeader({ eyebrow, title, subtitle, actions, children }) {
  return <div className="mb-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
    <div className="min-w-0 [overflow-wrap:anywhere]">
      {eyebrow && <div className="mb-1.5 text-xs font-bold uppercase tracking-[.13em] text-[var(--accent)]">{eyebrow}</div>}
      <h1 className="font-display text-[25px] font-extrabold leading-tight tracking-[-.04em] sm:text-[29px]">{title}</h1>
      {subtitle && <p className="mt-1.5 max-w-3xl text-[13px] leading-relaxed subtle sm:text-sm">{subtitle}</p>}
    </div>
    {actions && <div className="flex min-w-0 flex-wrap items-center gap-2">{actions}</div>}
    {children}
  </div>
}
export function SectionHeading({title,subtitle,action}) { return <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-display text-[15px] font-bold tracking-tight">{title}</h2>{subtitle&&<p className="mt-1 text-xs subtle">{subtitle}</p>}</div>{action}</div> }
const badgeColors={
  'In Stock':'bg-emerald-50 text-emerald-700 ring-emerald-100 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/20',Active:'bg-emerald-50 text-emerald-700 ring-emerald-100 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/20',Available:'bg-emerald-50 text-emerald-700 ring-emerald-100 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/20',Received:'bg-emerald-50 text-emerald-700 ring-emerald-100 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/20',Completed:'bg-emerald-50 text-emerald-700 ring-emerald-100 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/20',Operational:'bg-emerald-50 text-emerald-700 ring-emerald-100 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/20',Approved:'bg-emerald-50 text-emerald-700 ring-emerald-100 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/20',
  'Low Stock':'bg-amber-50 text-amber-700 ring-amber-100 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-500/20','Expiring Soon':'bg-amber-50 text-amber-700 ring-amber-100 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-500/20',Partial:'bg-amber-50 text-amber-700 ring-amber-100 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-500/20',Pending:'bg-amber-50 text-amber-700 ring-amber-100 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-500/20','Pending Approval':'bg-amber-50 text-amber-700 ring-amber-100 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-500/20',Scheduled:'bg-amber-50 text-amber-700 ring-amber-100 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-500/20',
  'Out of Stock':'bg-rose-50 text-rose-700 ring-rose-100 dark:bg-rose-500/10 dark:text-rose-300 dark:ring-rose-500/20',Expired:'bg-rose-50 text-rose-700 ring-rose-100 dark:bg-rose-500/10 dark:text-rose-300 dark:ring-rose-500/20',Defective:'bg-rose-50 text-rose-700 ring-rose-100 dark:bg-rose-500/10 dark:text-rose-300 dark:ring-rose-500/20',Lost:'bg-rose-50 text-rose-700 ring-rose-100 dark:bg-rose-500/10 dark:text-rose-300 dark:ring-rose-500/20',Cancelled:'bg-rose-50 text-rose-700 ring-rose-100 dark:bg-rose-500/10 dark:text-rose-300 dark:ring-rose-500/20',
  Assigned:'bg-blue-50 text-blue-700 ring-blue-100 dark:bg-blue-500/10 dark:text-blue-300 dark:ring-blue-500/20',Ordered:'bg-blue-50 text-blue-700 ring-blue-100 dark:bg-blue-500/10 dark:text-blue-300 dark:ring-blue-500/20','In Transit':'bg-blue-50 text-blue-700 ring-blue-100 dark:bg-blue-500/10 dark:text-blue-300 dark:ring-blue-500/20','Stock In':'bg-blue-50 text-blue-700 ring-blue-100 dark:bg-blue-500/10 dark:text-blue-300 dark:ring-blue-500/20',Transfer:'bg-blue-50 text-blue-700 ring-blue-100 dark:bg-blue-500/10 dark:text-blue-300 dark:ring-blue-500/20',
  Inactive:'bg-slate-100 text-slate-600 ring-slate-200 dark:bg-slate-500/10 dark:text-slate-300 dark:ring-slate-500/20',Draft:'bg-slate-100 text-slate-600 ring-slate-200 dark:bg-slate-500/10 dark:text-slate-300 dark:ring-slate-500/20'
}
export function Badge({children,tone,className=''}) { return <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ring-inset ${badgeColors[tone||children]||'bg-slate-100 text-slate-600 ring-slate-200 dark:bg-slate-500/10 dark:text-slate-300 dark:ring-slate-500/20'} ${className}`}>{children}</span> }
const productIcons={gpu:Cpu,storage:HardDrive,network:Wifi,power:BatteryCharging,server:Server,camera:Camera,printer:Printer,laptop:Laptop,memory:Cpu,desktop:Monitor,accessory:Box,software:Shield}
const productColors={gpu:'bg-indigo-50 text-indigo-600 dark:bg-indigo-500/10',storage:'bg-sky-50 text-sky-600 dark:bg-sky-500/10',network:'bg-cyan-50 text-cyan-600 dark:bg-cyan-500/10',power:'bg-amber-50 text-amber-600 dark:bg-amber-500/10',server:'bg-violet-50 text-violet-600 dark:bg-violet-500/10',camera:'bg-rose-50 text-rose-600 dark:bg-rose-500/10',printer:'bg-teal-50 text-teal-600 dark:bg-teal-500/10',laptop:'bg-blue-50 text-blue-600 dark:bg-blue-500/10',memory:'bg-purple-50 text-purple-600 dark:bg-purple-500/10',desktop:'bg-slate-100 text-slate-600 dark:bg-slate-500/10',accessory:'bg-orange-50 text-orange-600 dark:bg-orange-500/10',software:'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10'}
export function ProductVisual({product,size='md'}) { const Icon=productIcons[product?.kind]||Package; return <div className={`flex shrink-0 items-center justify-center overflow-hidden rounded-xl ring-1 ring-inset ring-black/[.03] ${productColors[product?.kind]||'bg-slate-100 text-slate-600'} ${size==='lg'?'h-20 w-20':size==='sm'?'h-9 w-9':'h-11 w-11'}`}>{product?.image?<img src={product.image} alt="" className="h-full w-full object-cover"/>:<Icon size={size==='lg'?35:size==='sm'?17:21} strokeWidth={1.7}/>}</div> }
export function ProductCell({product,secondary='model'}) { return <div className="flex w-[min(43vw,210px)] items-center gap-2 sm:gap-3"><ProductVisual product={product}/><div className="min-w-0"><div className="line-clamp-2 whitespace-normal font-semibold text-[var(--text)] [overflow-wrap:anywhere]" title={product?.name}>{product?.name||'—'}</div><div className="mt-0.5 truncate text-xs subtle">{product?.[secondary]||product?.sku||'—'}</div></div></div> }
export function StatCard({label,value,change,icon:Icon,tone='blue',hint,valueClassName=''}) { const tones={blue:'bg-blue-50 text-blue-600 dark:bg-blue-500/10 dark:text-blue-300',green:'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-300',amber:'bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-300',rose:'bg-rose-50 text-rose-600 dark:bg-rose-500/10 dark:text-rose-300',violet:'bg-violet-50 text-violet-600 dark:bg-violet-500/10 dark:text-violet-300'}; return <Card className="group min-w-0 p-4 transition duration-200 hover:-translate-y-0.5 hover:shadow-lg sm:p-5"><div className="flex items-start justify-between"><span className={`flex h-9 w-9 items-center justify-center rounded-xl ${tones[tone]}`}><Icon size={18} strokeWidth={1.9}/></span>{change&&<span className={`flex items-center gap-0.5 rounded-full px-2 py-1 text-[11px] font-bold ${change.startsWith('-')?'bg-rose-50 text-rose-600 dark:bg-rose-500/10':'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10'}`}>{change.startsWith('-')?<ArrowDown size={11}/>:<ArrowUp size={11}/ >}{change.replace(/^[-+]/,'')}</span>}</div><div className={`mt-4 font-display text-[25px] font-extrabold tracking-[-.05em] sm:text-[27px] ${valueClassName}`}>{value}</div><div className="mt-1 text-xs font-medium subtle">{label}</div>{hint&&<div className="mt-2 text-[11px] subtle">{hint}</div>}</Card> }
export function SearchInput({value,onChange,placeholder='Search...',label=placeholder,className=''}) { return <div className={`relative ${className}`}><Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--muted)]"/><input className="field pl-10" value={value} onChange={e=>onChange(e.target.value)} placeholder={placeholder} aria-label={label} title={label}/></div> }
export function Field({ label, error, required, children, className = '' }) {
  const fieldId = useId()
  const labelable = isValidElement(children) && (children.type === Select || ['input', 'select', 'textarea'].includes(children.type))
  const controlId = labelable ? children.props.id || fieldId : undefined
  const errorId = fieldId + '-error'
  const control = labelable ? cloneElement(children, {
    id: controlId,
    'aria-required': required || children.props['aria-required'],
    'aria-invalid': error ? true : children.props['aria-invalid'],
    'aria-describedby': [children.props['aria-describedby'], error && errorId].filter(Boolean).join(' ') || undefined
  }) : children
  const labelContent = <>{label}{required && <span aria-hidden="true" className="ml-1 text-rose-500">*</span>}</>
  return <div className={className}>
    {controlId ? <label className="label" htmlFor={controlId}>{labelContent}</label> : <span className="label">{labelContent}</span>}
    {control}
    {error && <p id={errorId} role="alert" className="mt-1.5 text-xs text-rose-600">{error}</p>}
  </div>
}
export function Select({value,onChange,options,placeholder='All',className='',...props}) { return <select {...props} className={`field truncate ${className}`} value={value} onChange={e=>onChange(e.target.value)}><option value="">{placeholder}</option>{options.map(o=>typeof o==='string'?<option key={o} value={o}>{o}</option>:<option key={o.value} value={o.value}>{o.label}</option>)}</select> }
export function EmptyState({icon:Icon=Package,title='Nothing here yet',description,action}) { return <div className="flex flex-col items-center justify-center px-5 py-10 text-center [overflow-wrap:anywhere] sm:py-14"><div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-[var(--accent)] dark:bg-brand-500/10"><Icon size={25}/></div><h3 className="font-display text-base font-bold">{title}</h3>{description&&<p className="mt-1.5 max-w-sm text-sm subtle">{description}</p>}{action&&<div className="mt-5">{action}</div>}</div> }
export function LoadingSkeleton({rows=5}) { return <Card className="overflow-hidden p-5"><div className="skeleton mb-6 h-6 w-40 rounded-lg"/>{Array.from({length:rows},(_,i)=><div key={i} className="mb-4 flex gap-4"><div className="skeleton h-10 w-10 rounded-xl"/><div className="flex-1"><div className="skeleton mb-2 h-3.5 w-1/3 rounded"/><div className="skeleton h-3 w-2/3 rounded"/></div></div>)}</Card> }
export function Modal({open,onOpenChange,onCloseAutoFocus,title,description,children,footer,width='max-w-lg'}) { return <Dialog.Root open={open} onOpenChange={onOpenChange}><Dialog.Portal><Dialog.Overlay className="modal-overlay"/><Dialog.Content onCloseAutoFocus={onCloseAutoFocus} className={`modal-content ${width}`}><div className="flex items-start justify-between gap-4 border-b divider p-4 [overflow-wrap:anywhere] sm:px-6 sm:py-5"><div><Dialog.Title className="font-display text-lg font-bold tracking-tight">{title}</Dialog.Title>{description&&<Dialog.Description className="mt-1 text-sm subtle">{description}</Dialog.Description>}</div><Dialog.Close asChild><IconButton icon={X} label="Close dialog" className="-mr-1 -mt-1"/></Dialog.Close></div><div className="p-4 sm:px-6 sm:py-5">{children}</div>{footer&&<div className="flex flex-wrap justify-end gap-2 border-t divider p-4 sm:px-6">{footer}</div>}</Dialog.Content></Dialog.Portal></Dialog.Root> }
export function ActionMenu({items,trigger}) { return <Dropdown.Root><Dropdown.Trigger asChild>{trigger||<IconButton icon={Ellipsis} label="Open actions"/>}</Dropdown.Trigger><Dropdown.Portal><Dropdown.Content align="end" sideOffset={5} className="menu-content">{items.map((item,i)=>item.separator?<Dropdown.Separator key={i} className="my-1 h-px bg-[var(--border)]"/>:<Dropdown.Item key={item.label} disabled={item.disabled} className={`menu-item ${item.danger?'text-rose-600':''} ${item.disabled?'opacity-40':''}`} onSelect={item.onSelect}>{item.icon&&<item.icon size={15}/>}<span>{item.label}</span></Dropdown.Item>)}</Dropdown.Content></Dropdown.Portal></Dropdown.Root> }
export function Tabs({items,active,onChange}) { return <div role="tablist" className="flex gap-1 overflow-x-auto border-b divider">{items.map(item=><button key={item} role="tab" aria-selected={active===item} onClick={()=>onChange(item)} className={`relative whitespace-nowrap px-4 py-3 text-[13px] font-semibold transition ${active===item?'text-brand-600 dark:text-brand-500':'subtle hover:text-[var(--text)]'}`}>{item}{active===item&&<span className="absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-brand-600"/>}</button>)}</div> }
export function DataTable({rows: records,columns,rowKey='id',selectable=false,bulkActions,emptyTitle='No records found',emptyDescription='Try adjusting your search or filters.',emptyAction,pageSize=10,searchLabel}) {
  const [search, setSearch] = useState('')
  const term = searchLabel ? search.trim() : ''
  const rows = term ? filterTableRows(records, columns, term) : records
  const [sort,setSort]=useState(null),[direction,setDirection]=useState('asc'),[page,setPage]=useState(1),[perPage,setPerPage]=useState(pageSize),[selected,setSelected]=useState([]),[hidden,setHidden]=useState([])
  useEffect(()=>setPage(1),[rows.length,perPage])
  const visible=columns.filter(c=>!hidden.includes(c.key))
  const sorted=useMemo(()=>{if(!sort)return rows; const col=columns.find(c=>c.key===sort);return [...rows].sort((a,b)=>{const av=col.sortValue?col.sortValue(a):a[sort],bv=col.sortValue?col.sortValue(b):b[sort];return (typeof av==='number'&&typeof bv==='number'?av-bv:String(av??'').localeCompare(String(bv??'')))*(direction==='asc'?1:-1)})},[rows,sort,direction,columns])
  const maxPage=Math.max(1,Math.ceil(sorted.length/perPage)); const currentPage=Math.min(page,maxPage); const display=sorted.slice((currentPage-1)*perPage,currentPage*perPage)
  const toggleAll=checked=>setSelected(checked?display.map(row=>row[rowKey]):[])
  const toggleRow=id=>setSelected(s=>s.includes(id)?s.filter(x=>x!==id):[...s,id])
  const changeSort=key=>{if(sort===key)setDirection(d=>d==='asc'?'desc':'asc');else {setSort(key);setDirection('asc')}}
  const pin = 'sticky right-0 z-[1] w-12 px-2 shadow-[-1px_0_var(--border)]'
  return <Card className="overflow-hidden">
    <div className="flex flex-wrap items-center justify-between gap-3 border-b divider px-4 py-3 sm:px-5">
      <div className="text-xs font-semibold tabular-nums subtle">
        {searchLabel && <SearchInput value={search} onChange={value => { setSearch(value); setPage(1); setSelected([]) }} placeholder={searchLabel} />}
        {number(rows.length)} {rows.length === 1 ? 'record' : 'records'}
        {selected.length > 0 && <span className="ml-2 text-[var(--accent)]">· {selected.length} selected</span>}
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {selected.length > 0 && bulkActions?.(selected, () => setSelected([]))}
        <ActionMenu trigger={<Button size="sm" variant="ghost" icon={SlidersHorizontal}>Columns</Button>}
          items={columns.filter(column => column.key !== 'actions').map(column => ({
            label: `${hidden.includes(column.key) ? 'Show' : 'Hide'} ${column.label}`,
            icon: hidden.includes(column.key) ? Plus : Check,
            onSelect: () => setHidden(keys => keys.includes(column.key) ? keys.filter(key => key !== column.key) : [...keys, column.key])
          }))} />
      </div>
    </div>
    {rows.length === 0 ? <EmptyState title={term ? "No matching records" : emptyTitle} description={term ? "Try another search term." : emptyDescription} action={term ? undefined : emptyAction} /> : <>
      <div className="overflow-x-auto">
        <table className="min-w-full border-collapse text-left text-[13px] tabular-nums">
          <thead><tr className="table-head">
            {selectable && <th className="w-10 px-3 py-3 sm:px-4">
              <input aria-label="Select current page" type="checkbox" checked={display.length > 0 && display.every(row => selected.includes(row[rowKey]))}
                onChange={event => toggleAll(event.target.checked)} className="accent-brand-600" />
            </th>}
            {visible.map(column => {
              const sortedBy = sort === column.key
              const SortIcon = !sortedBy ? ArrowDownUp : direction === 'asc' ? ArrowUp : ArrowDown
              return <th key={column.key} scope="col" aria-label={column.key === 'actions' ? 'Actions' : undefined}
                aria-sort={sortedBy ? (direction === 'asc' ? 'ascending' : 'descending') : undefined}
                className={`whitespace-nowrap py-3 text-xs font-semibold ${column.pinned ? pin + ' table-head' : 'px-4'} ${column.align === 'right' ? 'text-right' : ''}`}>
                {column.sortable === false ? column.label : <button type="button" className="inline-flex items-center gap-1.5 hover:text-[var(--text)]" onClick={() => changeSort(column.key)}>
                  {column.label}<SortIcon aria-hidden="true" size={12} className={sortedBy ? 'text-[var(--accent)]' : 'opacity-60'} />
                </button>}
              </th>
            })}
          </tr></thead>
          <tbody>{display.map((row, index) => <tr key={row[rowKey] ?? index} className="table-row border-t bg-[var(--surface)] transition-colors">
            {selectable && <td className="px-3 py-3 sm:px-4">
              <input aria-label={`Select row ${index + 1}`} type="checkbox" checked={selected.includes(row[rowKey])}
                onChange={() => toggleRow(row[rowKey])} className="accent-brand-600" />
            </td>}
            {visible.map(column => <td key={column.key} className={`whitespace-nowrap py-3.5 ${column.pinned ? pin + ' bg-inherit' : 'px-4'} ${column.align === 'right' ? 'text-right' : ''}`}>
              {column.render ? column.render(row) : row[column.key] ?? '—'}
            </td>)}
          </tr>)}</tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t divider px-4 py-3 text-xs tabular-nums subtle sm:px-5">
        <div className="flex flex-wrap items-center gap-2">
          Showing {Math.min((currentPage - 1) * perPage + 1, rows.length)}–{Math.min(currentPage * perPage, rows.length)} of {rows.length}
          <select aria-label="Rows per page" value={perPage} onChange={event => setPerPage(Number(event.target.value))}
            className="ml-2 rounded-lg border divider bg-[var(--surface)] px-2 py-1 text-[var(--text)]">
            {[5, 10, 20, 50].map(count => <option key={count} value={count}>{count} rows</option>)}
          </select>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <span>Page {currentPage} of {maxPage}</span>
          <IconButton icon={ChevronLeft} label="Previous page" disabled={currentPage === 1} onClick={() => setPage(page => page - 1)} />
          <IconButton icon={ChevronRight} label="Next page" disabled={currentPage === maxPage} onClick={() => setPage(page => page + 1)} />
        </div>
      </div>
    </>}
  </Card>
}

export function FilterBar({ children, onReset }) {
  return <Card className="mb-4 p-4">
    <div className="flex flex-col gap-3 min-[370px]:flex-row min-[370px]:flex-wrap min-[370px]:items-center min-[370px]:[&>select]:grow min-[370px]:max-sm:[&>select]:basis-[calc(50%-6px)] min-[370px]:max-sm:[&>select]:text-xs sm:[&>select]:basis-52 sm:[&>select]:max-w-xs [&>div.relative]:min-w-0 [&>div.relative]:grow sm:[&>div.relative]:max-w-lg">
      {children}
      {onReset && <Button size="sm" variant="ghost" className="self-start min-[370px]:self-center" onClick={onReset}>Reset filters</Button>}
    </div>
  </Card>
}
export function InfoGrid({items,columns='md:grid-cols-3'}) { return <div className={`grid min-w-0 gap-x-8 gap-y-5 [overflow-wrap:anywhere] sm:grid-cols-2 ${columns}`}>{items.map(([label,value])=><div key={label}><div className="text-xs subtle">{label}</div><div className="mt-1.5 text-[13px] font-semibold">{value||'—'}</div></div>)}</div> }
export function InlineLink({children,onClick}) { return <button onClick={onClick} className="inline-flex items-center gap-1 text-xs font-bold text-brand-600 hover:text-brand-700 dark:text-brand-500">{children}<ArrowRight size={13}/></button> }
export function Toast({ toast }) {
  const [dismissed, setDismissed] = useState(null)
  if (!toast || dismissed === toast) return null
  const failed = toast.kind === 'error'
  const warning = toast.kind === 'warning'
  const Icon = failed || warning ? CircleAlert : Check
  const tone = failed ? 'bg-rose-50 text-rose-600' : warning ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-600'
  return <div className="fixed bottom-5 right-5 z-[110] flex max-w-[min(90vw,380px)] items-center gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-sm font-medium shadow-xl page-enter">
    <div className={'flex h-7 w-7 shrink-0 items-center justify-center rounded-full ' + tone}><Icon size={15} aria-hidden="true"/></div>
    <span role={failed ? 'alert' : 'status'} className="min-w-0 [overflow-wrap:anywhere]">{errorText(toast)}</span>
    <IconButton icon={X} label="Dismiss notification" onClick={() => setDismissed(toast)}/>
  </div>
}
export function MetricStrip({items}) { return <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">{items.map(item=><StatCard key={item.label} {...item}/>)}</div> }
