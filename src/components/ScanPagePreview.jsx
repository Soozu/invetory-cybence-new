import { useEffect, useRef, useState } from 'react'
import { drawPreview, fullPage, resizeCrop } from '../lib/documentScan.js'

const corners = [['left', 'top'], ['right', 'top'], ['left', 'bottom'], ['right', 'bottom']]
const percent = value => (value * 100) + '%'

function CropHandles({ crop, onChange }) {
  const bounds = useRef(null)
  function drag(event, x, y) {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
    const rect = bounds.current.getBoundingClientRect()
    onChange(resizeCrop(crop, x, y, (event.clientX - rect.left) / rect.width, (event.clientY - rect.top) / rect.height))
  }
  function nudge(event, x, y) {
    const amount = event.shiftKey ? 0.05 : 0.01
    const move = { ArrowLeft: [-amount, 0], ArrowRight: [amount, 0], ArrowUp: [0, -amount], ArrowDown: [0, amount] }[event.key]
    if (!move) return
    event.preventDefault()
    onChange(resizeCrop(crop, x, y, crop[x] + move[0], crop[y] + move[1]))
  }
  return <div ref={bounds} className="absolute inset-0">
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      <div className="absolute border-2 border-brand-500 shadow-[0_0_0_2000px_rgba(8,21,46,0.55)]" style={{
        left: percent(crop.left), top: percent(crop.top), width: percent(crop.right - crop.left), height: percent(crop.bottom - crop.top),
      }}>
        <div className="absolute inset-x-1/3 inset-y-0 border-x border-brand-400/50"/>
        <div className="absolute inset-x-0 inset-y-1/3 border-y border-brand-400/50"/>
      </div>
    </div>
    {corners.map(([x, y]) => <button type="button" key={x + y} aria-label={'Adjust ' + y + ' ' + x + ' corner'}
      className="absolute grid h-10 w-10 -translate-x-1/2 -translate-y-1/2 cursor-move touch-none place-items-center rounded-full"
      style={{ left: percent(crop[x]), top: percent(crop[y]) }}
      onPointerDown={event => event.currentTarget.setPointerCapture(event.pointerId)}
      onPointerMove={event => drag(event, x, y)} onKeyDown={event => nudge(event, x, y)}>
      <span className="h-4 w-4 rounded-full border-2 border-white bg-brand-600 shadow-md"/>
    </button>)}
  </div>
}

export default function ScanPagePreview({ page, number, thumbnail = false, crop, onCrop }) {
  const canvas = useRef(null)
  const [failed, setFailed] = useState(false)
  const editing = Boolean(crop)
  useEffect(() => {
    const controller = new AbortController()
    setFailed(false)
    drawPreview(canvas.current, editing ? { ...page, crop: fullPage } : page, thumbnail, controller.signal)
      .catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [page, thumbnail, editing])

  return <div className="relative max-w-full">
    <canvas ref={canvas} aria-hidden={thumbnail} role={thumbnail ? undefined : 'img'} aria-label={thumbnail ? undefined : 'Preview page ' + number}
      className={'block h-auto max-w-full bg-white shadow-md ' + (thumbnail ? 'max-h-12' : 'max-h-[30dvh] sm:max-h-[min(40dvh,390px)]')}/>
    {failed && <span className="absolute inset-0 grid place-items-center bg-[var(--surface)] text-xs" role="alert">Preview unavailable</span>}
    {editing && !failed && <CropHandles crop={crop} onChange={onCrop}/>}
  </div>
}
