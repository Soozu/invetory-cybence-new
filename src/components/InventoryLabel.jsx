import { useEffect, useRef, useState } from 'react'
import JsBarcode from 'jsbarcode'
import QRCode from 'qrcode'

export default function InventoryLabel({ data, mode = 'qr', format = '40x30', onReady }) {
  const barcodeRef = useRef(null), [qr, setQr] = useState(''), [error, setError] = useState('')
  const readyRef = useRef(onReady)
  readyRef.current = onReady
  useEffect(() => {
    let active = true; setError(''); setQr('')
    if (mode === 'qr') QRCode.toDataURL(data.qrValue, { errorCorrectionLevel: 'M', margin: 2, width: 256 }).then(value => { if (active) setQr(value) }).catch(() => { if (active) setError('Unable to generate this QR label.') })
    else {
      try { JsBarcode(barcodeRef.current, data.identifier, { format: 'CODE128', width: 2, height: 48, margin: 8, displayValue: false }); readyRef.current?.() }
      catch { setError('This identifier cannot be encoded in Code 128. Use QR instead.') }
    }
    return () => { active = false }
  }, [data, mode])
  const compact = format === '40x30'
  return <article className={`flex shrink-0 break-inside-avoid flex-col items-center justify-center overflow-hidden border border-dashed border-neutral-300 bg-white p-[2mm] text-center font-[Arial,sans-serif] text-[7px] leading-[1.2] text-[#111] [overflow-wrap:anywhere] print:border-0 ${
    compact ? 'h-[30mm] w-[40mm]' : 'h-[25mm] w-[50mm]'
  } ${format === 'a4' ? '' : 'print:break-after-page'}`}>
    <div className="line-clamp-2 max-w-full text-[8px] font-bold">{data.title}</div>
    <div className="max-w-full">{data.sku || data.type}</div>
    {mode === 'qr'
      ? qr && <img className={compact ? 'size-[17mm] object-contain' : 'size-[13mm] object-contain'}
          onLoad={() => readyRef.current?.()} src={qr} alt={`QR identifier ${data.identifier}`} />
      : <svg ref={barcodeRef} className="h-[12mm] max-w-full" aria-label={`Barcode ${data.identifier}`} role="img" />}
    <div className="max-w-full font-mono">{data.identifier}</div>
    {data.serialNumber && data.serialNumber !== data.identifier && <div className="max-w-full">S/N: {data.serialNumber}</div>}
    {error && <p role="alert" className="text-xs text-rose-700">{error}</p>}
  </article>
}
