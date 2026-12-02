import { expect, it } from 'vitest'
import JsBarcode from 'jsbarcode'
import QRCode from 'qrcode'

it('encodes inventory identifiers as Code 128 or QR labels', () => {
  const barcode = {}
  JsBarcode(barcode, 'PRD-00000001', { format: 'CODE128' })
  expect(barcode.encodings[0].data.length).toBeGreaterThan(0)

  const qr = QRCode.create('TS:serial:SERIAL-123', { errorCorrectionLevel: 'M' })
  expect(qr.modules.size).toBeGreaterThan(20)
})
