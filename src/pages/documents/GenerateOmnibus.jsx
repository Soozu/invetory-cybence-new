import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, BriefcaseBusiness, Download, PenLine } from 'lucide-react'
import { Button, PageHeader } from '../../components/ui.jsx'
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
    <PageHeader title="Generate Omnibus" subtitle="Enter the project and signatory details to download the sworn statement as a Word document." />
    <form className="space-y-5" onSubmit={generate}>
      <div className="grid gap-5 md:grid-cols-2">
        <fieldset disabled={busy} className="panel space-y-4 p-4 sm:p-6" aria-labelledby="project-title">
          <h2 id="project-title" className="flex items-center gap-2 font-display font-bold">
            <BriefcaseBusiness aria-hidden="true" size={18} className="text-[var(--accent)]" /> Project details
          </h2>
          <label className="block min-w-0">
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
        </fieldset>
        <fieldset disabled={busy} className="panel space-y-4 p-4 sm:p-6" aria-labelledby="signatory-title">
          <h2 id="signatory-title" className="flex items-center gap-2 font-display font-bold">
            <PenLine aria-hidden="true" size={18} className="text-[var(--accent)]" /> Signatory details
          </h2>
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
      </div>
      {error && <DocumentError message={error} />}
      <div className="flex justify-end">
        <Button type="submit" icon={Download} loading={busy}>Download Word document</Button>
      </div>
    </form>
  </>
}
