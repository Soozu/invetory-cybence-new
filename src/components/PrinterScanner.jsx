import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, LoaderCircle, RefreshCw, ScanLine } from 'lucide-react'
import { Button, IconButton } from './ui.jsx'
import { connections, scanFromPrinter, scanLimit, scannerOptions } from '../lib/localScanner.js'

const sourceNames = { flatbed: 'Scanner glass', feeder: 'Feeder · one side', duplex: 'Feeder · both sides' }

// An empty id lists scanners. A selected id queries just that scanner's capabilities.
function useOptions(driver, id, revision) {
  const [result, setResult] = useState(null)
  useEffect(() => {
    if (!driver) return
    const controller = new AbortController()
    const finish = (data, error) => {
      if (!controller.signal.aborted) setResult({ driver, id, revision, data, error })
    }
    scannerOptions(driver, id, controller.signal).then(data => finish(data), error => finish([], error.message))
    return () => controller.abort()
  }, [driver, id, revision])
  if (driver && result?.driver === driver && result.id === id && result.revision === revision) return result
  return { data: [], loading: Boolean(driver) }
}

export default function PrinterScanner({ drivers, previous, remaining, onScanned, back, allowBatch }) {
  const [sort, setSort] = useState(true)
  const [driver, setDriver] = useState(previous?.driver || drivers[0])
  const [revision, setRevision] = useState(0)
  const [choice, setChoice] = useState(previous || {})
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const active = useRef(null)
  useEffect(() => () => active.current?.abort(), [])

  const devices = useOptions(driver, '', revision)
  const id = devices.data.find(device => device.id === choice.id)?.id ||
    (!choice.id && devices.data.length === 1 ? devices.data[0].id : '')
  const options = useOptions(id ? driver : '', id, revision)
  const sources = options.data.filter(item => scanLimit(item.source, remaining))
  const selected = sources.find(item => item.source === choice.source) || sources[0]
  const source = selected?.source
  const feeder = source === 'feeder' || source === 'duplex'
  const dpi = selected?.dpi.includes(choice.dpi) ? choice.dpi : selected?.dpi.at(-1)
  const limit = scanLimit(source, remaining)
  const failure = error || devices.error || options.error
  const offerWindowsDriver = drivers.includes('wia') && driver !== 'wia' && !busy &&
    (failure || (!devices.loading && !devices.data.length) || (id && !options.loading && !selected))

  function choose(next) {
    setError('')
    setChoice(next)
  }

  function changeDriver(next) {
    setDriver(next)
    // Device identifiers belong to the old driver. Never retry a capture automatically.
    choose({})
  }

  async function start() {
    if (active.current || !id || !limit || !dpi) return
    const controller = new AbortController()
    active.current = controller
    setBusy('Scanning…')
    setError('')
    try {
      const selection = { driver, id, source, dpi }
      const file = await scanFromPrinter(selection, remaining, controller.signal)
      controller.signal.throwIfAborted()
      setBusy('Preparing pages…')
      await onScanned(file, selection, controller.signal, allowBatch && feeder && sort)
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure.message || 'Could not scan the page. Try again.')
    } finally {
      active.current = null
      if (!controller.signal.aborted) setBusy('')
    }
  }

  return <div className="space-y-4">
    <fieldset disabled={Boolean(busy)} className="min-w-0 space-y-4">
      <div className="flex items-end gap-2">
        <label className="min-w-0 flex-1 text-xs font-semibold">Scanner
          <select autoFocus className="field mt-1 truncate" value={id} disabled={!devices.data.length}
            onChange={event => choose({ id: event.target.value })}>
            {!id && <option value="" disabled>{devices.loading ? 'Looking for scanners…' : devices.data.length ? 'Choose a scanner' : 'No scanners found'}</option>}
            {devices.data.map(device => <option key={device.id} value={device.id}>{device.name}</option>)}
          </select>
        </label>
        <IconButton type="button" label="Refresh scanners" icon={devices.loading ? LoaderCircle : RefreshCw}
          disabled={devices.loading} className="mb-0.5 border divider disabled:[&>svg]:animate-spin"
          onClick={() => { setError(''); setRevision(value => value + 1) }}/>
      </div>
      <label className="block text-xs font-semibold">Connection
        <select className="field mt-1 truncate" value={driver}
          onChange={event => changeDriver(event.target.value)}>
          {drivers.map(value => <option key={value} value={value}>{connections[value]}</option>)}
        </select>
      </label>
      {selected && <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="min-w-0 text-xs font-semibold">Paper source
          <select className="field mt-1 disabled:appearance-none disabled:!opacity-100" value={source} disabled={sources.length === 1}
            onChange={event => choose({ id, source: event.target.value, dpi })}>
            {sources.map(item => <option key={item.source} value={item.source}>{sourceNames[item.source]}</option>)}
          </select>
        </label>
        <label className="min-w-0 text-xs font-semibold">Resolution
          <select className="field mt-1 disabled:appearance-none disabled:!opacity-100" value={dpi} disabled={selected.dpi.length === 1}
            onChange={event => choose({ id, source, dpi: Number(event.target.value) })}>
            {selected.dpi.map(value => <option key={value} value={value}>{value} dpi</option>)}
          </select>
        </label>
      </div>}
      {allowBatch && feeder && <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" checked={sort} className="mt-1" onChange={event => setSort(event.target.checked)}/>
        <span><strong>Sort by client after scanning</strong>
          <span className="block text-xs leading-5 subtle">Review separate quotes, delivery receipts and billing statements before filing.</span>
        </span>
      </label>}
    </fieldset>
    {failure ? <p role="alert" className="text-sm text-rose-700 dark:text-rose-300">{failure}</p>
      : <p className="rounded-lg bg-[var(--surface-muted)] p-3 text-sm leading-5 subtle" role="status">
        {busy || (devices.loading ? 'Looking for scanners…' : options.loading ? 'Checking scanner settings…'
          : !id && devices.data.length ? 'Choose the scanner holding your document. For a missing Wi-Fi scanner, try the network connection.'
          : !id ? 'Check the scanner’s power and connection, then refresh or choose another connection.'
          : !selected ? 'No compatible paper source is available. Try another connection or import a file.'
          : source === 'flatbed' ? 'Place one page face down on the glass. You can add more pages after each scan.'
          : source === 'duplex' ? 'Load up to ' + limit / 2 + (limit === 2 ? ' sheet.' : ' sheets.') + ' Both sides will be scanned.'
          : 'Load up to ' + limit + (limit === 1 ? ' sheet' : ' sheets') + ' in the feeder.')}
      </p>}
    {offerWindowsDriver && <Button type="button" variant="secondary" onClick={() => changeDriver('wia')}>
      Try Windows scanners (WIA)
    </Button>}
    <div className="flex flex-wrap items-center justify-between gap-2 border-t divider pt-4">
      <Button type="button" variant="secondary" icon={busy ? undefined : ArrowLeft} onClick={back}>{busy ? 'Cancel' : 'Back'}</Button>
      <Button type="button" icon={ScanLine} loading={Boolean(busy)} disabled={!selected} onClick={start}>
        {busy || (source === 'flatbed' ? 'Scan page' : 'Start scan')}
      </Button>
    </div>
  </div>
}
