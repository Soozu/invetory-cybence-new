import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { createPortal } from 'react-dom'
import { Printer, ScanLine, SlidersHorizontal } from 'lucide-react'
import { useInventory } from '../../context/InventoryContext.jsx'
import { can } from '../../lib/permissions.js'
import { Button, Card, EmptyState, LoadingSkeleton, PageHeader } from '../../components/ui.jsx'
import ScanInput from '../../components/ScanInput.jsx'
import InventoryLabel from '../../components/InventoryLabel.jsx'
import * as api from '../../services/barcodeService.js'

export function Scanner() {
  const [result, setResult] = useState(null), [error, setError] = useState(''), [loading, setLoading] = useState(false), [code, setCode] = useState('')
  const latest = useRef(0)
  async function scan(value) { const request = ++latest.current; setCode(value); setLoading(true); setError(''); try { const response = await api.lookup(value); if (request === latest.current) setResult(response.data) } catch (err) { if (request === latest.current) setError(err.message) } finally { if (request === latest.current) setLoading(false) } }
  return <>
    <PageHeader eyebrow="Inventory" title="Scan & Labels" subtitle="Find a record to view its details or print a label." />
    <Card className="mb-5 p-4 sm:p-5">
      <h2 className="mb-3 font-display font-bold">Barcode, SKU, serial number or asset tag</h2>
      <ScanInput global disabled={loading} onScan={scan} label="Scan or enter barcode, SKU, serial or asset tag" placeholder="Scan or enter an identifier" />
      <p className="mt-3 text-xs leading-relaxed subtle">Use a USB scanner or type the identifier and press Enter.</p>
    </Card>
    {loading ? <LoadingSkeleton rows={3} />
      : error ? <Card><EmptyState title="Lookup unavailable" description={error} action={<Button onClick={() => scan(code)}>Retry lookup</Button>} /></Card>
      : result?.length ? <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {result.map(item => <Card key={`${item.type}-${item.id}`} className="flex flex-col p-5 [overflow-wrap:anywhere]">
          <div className="text-xs font-semibold uppercase tracking-wide subtle">{item.type}</div>
          <h2 className="mt-2 font-display font-bold">{item.title}</h2>
          <p className="mt-1 text-sm subtle">{item.identifier}</p>
          {item.status && <p className="mt-2 text-xs">Status: {item.status.toLowerCase().replaceAll('_', ' ')}</p>}
          <div className="mt-auto pt-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-t divider pt-4 text-sm font-semibold text-[var(--accent)]">
              {item.route && <Link className="hover:underline" to={item.route}>Open record</Link>}
              <Link className="inline-flex items-center gap-2 hover:underline" to={`/inventory/labels?type=${item.type}&id=${item.id}`}>
                <Printer aria-hidden="true" size={16} />Print label
              </Link>
            </div>
          </div>
        </Card>)}
      </div> : <Card>
        {result ? <EmptyState icon={ScanLine} title="No accessible match" description={`No record matches “${code}” in the warehouses you can access.`} />
          : <EmptyState icon={ScanLine} title="Ready to scan" description="Search products, serial numbers, assets and warehouses." />}
      </Card>}
  </>
}

export function LabelPrinter() {
  const [params] = useSearchParams(), { user, notify, refreshData } = useInventory()
  const type = params.get('type') || 'product', id = params.get('id') || ''
  const [data, setData] = useState(null), [error, setError] = useState(''), [loading, setLoading] = useState(true), [mode, setMode] = useState('qr'), [format, setFormat] = useState('40x30'), [copies, setCopies] = useState(1), [pending, setPending] = useState(false), [version, setVersion] = useState(0), [readyLabels, setReadyLabels] = useState({})
  const labelKey = data ? `${mode}:${data.qrValue}:${data.identifier}` : ''
  const allReady = data && Array.from({ length: copies }, (_, index) => readyLabels[`${labelKey}:${index}`]).every(Boolean)
  useEffect(() => { if (!id) { setLoading(false); return } let active = true; setLoading(true); setError(''); api.labelData(type, id).then(response => { if (active) setData(response.data) }).catch(err => { if (active) setError(err.message) }).finally(() => { if (active) setLoading(false) }); return () => { active = false } }, [type, id, version])
  async function generate() { setPending(true); setError(''); try { await api.generateProductBarcode(id); await refreshData(); notify('Product barcode ready.'); setVersion(v => v + 1) } catch (err) { setError(err.message) } finally { setPending(false) } }
  if (!id) return <Card><EmptyState title="Choose a record to label" description="Scan an identifier and select Print label from its result." action={<Link className="font-semibold text-brand-600" to="/inventory/scanner">Open scanner</Link>}/></Card>
  const isSheet = format === 'a4'
  function renderLabels(forPrint) {
    return Array.from({ length: copies }, (_, index) => {
      const key = `${labelKey}:${index}`
      return <InventoryLabel key={key} data={data} mode={mode} format={format}
        onReady={forPrint ? () => setReadyLabels(previous => previous[key] ? previous : { ...previous, [key]: true }) : undefined} />
    })
  }

  return <>
    <PageHeader eyebrow="Inventory" title="Print inventory labels" subtitle="Labels contain identifiers only. Set print scaling to 100%."
      actions={<Button icon={Printer} disabled={loading || Boolean(error) || !data || !allReady || pending || (mode === 'barcode' && !/^[\x20-\x7E]{1,40}$/.test(data.identifier))} onClick={() => window.print()}>Print labels</Button>} />
    <div className="grid items-start gap-5 lg:grid-cols-[19rem_minmax(0,1fr)]">
      <Card className="space-y-4 p-4 sm:p-5">
        <h2 className="flex items-center gap-2 font-display font-bold">
          <SlidersHorizontal size={17} aria-hidden="true" className="text-[var(--accent)]" /> Label settings
        </h2>
        <label className="block">
          <span className="label">Encoding</span>
          <select className="field" aria-label="Label encoding" value={mode} onChange={event => setMode(event.target.value)}>
            <option value="qr">QR code</option>
            <option value="barcode">Code 128 barcode</option>
          </select>
        </label>
        <label className="block">
          <span className="label">Layout</span>
          <select className="field" aria-label="Label layout" value={format} onChange={event => setFormat(event.target.value)}>
            <option value="40x30">40 × 30 mm</option>
            <option value="50x25">50 × 25 mm</option>
            <option value="a4">A4 sheet (50 × 25 mm)</option>
          </select>
        </label>
        <label className="block">
          <span className="label">Copies</span>
          <input aria-label="Label copies" type="number" min="1" max="100" className="field" value={copies}
            onChange={event => setCopies(Math.max(1, Math.min(100, Math.trunc(Number(event.target.value)) || 1)))} />
        </label>
        {type === 'product' && can(user, 'products.EDIT') &&
          <Button loading={pending} className="w-full" variant="secondary" onClick={generate}>Generate product barcode</Button>}
        <p className="border-t divider pt-4 text-xs leading-relaxed subtle">Use QR for long or non-ASCII identifiers. Test one label with your scanner before printing a batch.</p>
      </Card>
      {error ? <Card><EmptyState title="Label unavailable" description={error}
        action={<Button onClick={() => setVersion(v => v + 1)}>Retry label</Button>} /></Card>
        : loading ? <LoadingSkeleton rows={2} /> : data && <>
          <Card className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b divider px-5 py-4">
              <h2 className="font-display font-bold">Preview</h2>
              <span className="text-xs font-medium tabular-nums subtle">{copies} {copies === 1 ? 'label' : 'labels'} · {isSheet ? 'A4' : format.replace('x', ' × ') + ' mm'}</span>
            </div>
            <div className="max-h-[65vh] overflow-auto bg-[var(--surface-muted)] p-4 sm:p-6">
              <div className={isSheet ? 'mx-auto grid w-max grid-cols-[repeat(3,50mm)] bg-white p-[10mm] shadow-sm' : 'flex min-h-60 flex-wrap content-center justify-center gap-4'}>
                {renderLabels(false)}
              </div>
            </div>
          </Card>
          <style>{`@media print { @page { size: ${format === 'a4' ? 'A4' : format === '40x30' ? '40mm 30mm' : '50mm 25mm'}; margin: ${format === 'a4' ? '10mm' : '0'}; } }`}</style>
          {createPortal(<div className="inventory-print-root hidden print:block">
            <div className={isSheet ? 'grid grid-cols-[repeat(3,50mm)]' : ''}>{renderLabels(true)}</div>
          </div>, document.body)}
        </>}
    </div>
  </>
}
