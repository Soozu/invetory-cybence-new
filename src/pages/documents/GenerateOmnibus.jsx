import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, Download } from 'lucide-react'
import { Button, Card, PageHeader } from '../../components/ui.jsx'
import { DocumentError } from './DocumentActions.jsx'
import { downloadExport, trackingRequest } from './documentTracking.js'

export default function GenerateOmnibus() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function generate(event) {
    event.preventDefault()
    if (busy) return
    const body = Object.fromEntries(new FormData(event.currentTarget))
    setBusy(true)
    setError('')
    try {
      const blob = await trackingRequest('/omnibus', { method: 'POST', body, responseType: 'blob' })
      downloadExport({ blob, filename: 'Omnibus-Sworn-Statement.docx' })
    } catch (failure) {
      setError(failure.message)
    } finally {
      setBusy(false)
    }
  }

  return <>
    <Link to="/documents" className="mb-4 inline-flex items-center gap-2 text-xs font-semibold subtle hover:text-brand-600">
      <ArrowLeft aria-hidden="true" size={15} />Documents
    </Link>
    <PageHeader title="Generate Omnibus" />
    <Card className="max-w-2xl p-4 sm:p-6">
      <form className="space-y-4" onSubmit={generate}>
        <fieldset disabled={busy} className="space-y-4">
          <label className="block sm:max-w-xs">
            <span className="label">Signature date</span>
            <input className="field w-full" name="date" type="date" min="1901-01-01" max="9999-12-31" required />
          </label>
          <label className="block">
            <span className="label">Project title</span>
            <input className="field w-full" name="projectTitle" maxLength={240} required />
          </label>
          <label className="block">
            <span className="label">Client name</span>
            <input className="field w-full" name="clientName" maxLength={120} required />
          </label>
          <label className="block">
            <span className="label">Signatory name</span>
            <input className="field w-full" name="signatoryName" maxLength={120} required />
          </label>
          <label className="block">
            <span className="label">Signatory address</span>
            <input className="field w-full" name="signatoryAddress" maxLength={240} required />
          </label>
          <label className="block">
            <span className="label">Signatory role</span>
            <select className="field w-full" name="signatoryRole" defaultValue="" required>
              <option value="" disabled>Select the signatory role</option>
              <option value="Sole Proprietor">Sole Proprietor</option>
              <option value="Authorized Representative">Authorized Representative</option>
            </select>
          </label>
        </fieldset>
        {error && <DocumentError message={error} />}
        <Button type="submit" icon={Download} loading={busy}>Download Word document</Button>
      </form>
    </Card>
  </>
}
