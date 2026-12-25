import { Search } from 'lucide-react'

export function SearchField({ label, value, onChange, placeholder, maxLength = 120 }) {
  return <label className="block min-w-44 flex-1">
    <span className="mb-1.5 block text-xs font-semibold">{label}</span>
    <span className="relative block">
      <Search aria-hidden="true" size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 subtle" />
      <input className="field w-full !pl-9" type="search" value={value} onChange={event => onChange(event.target.value)}
        placeholder={placeholder} maxLength={maxLength} />
    </span>
  </label>
}

export function DateFilters({ from, to, onChange }) {
  return <>
    <label className="block text-xs font-semibold">From date
      <input className="field mt-1.5 block" type="date" min="1901-01-01" max={to || '9999-12-31'} value={from}
        onChange={event => onChange('from', event.target.value)} />
    </label>
    <label className="block text-xs font-semibold">To date
      <input className="field mt-1.5 block" type="date" min={from || '1901-01-01'} max="9999-12-31" value={to}
        onChange={event => onChange('to', event.target.value)} />
    </label>
  </>
}

export function SortField({ value, onChange, name, date, defaultLabel, label = 'Sort by' }) {
  return <label className="block text-xs font-semibold">{label}
    <select className="field mt-1.5 block min-w-40" value={value} onChange={event => onChange(event.target.value)}>
      {defaultLabel && <option value="">{defaultLabel}</option>}
      <option value="az">{name} A–Z</option>
      <option value="za">{name} Z–A</option>
      {date && <>
        <option value="newest">{date}, newest first</option>
        <option value="oldest">{date}, oldest first</option>
      </>}
    </select>
  </label>
}
