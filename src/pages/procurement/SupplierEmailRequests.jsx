import { useEffect, useId, useState } from 'react'
import { Check, Mail, Paperclip } from 'lucide-react'
import { Badge, Button, InfoGrid, Modal } from '../../components/ui.jsx'
import { useInventory } from '../../context/InventoryContext.jsx'
import { errorText } from '../../lib/errors.js'
import { downloadXlsx } from '../../lib/export.js'
import { can } from '../../lib/permissions.js'
import { attachmentBlob, uploadAttachment } from '../../services/attachmentService.js'
import {
  ErrorLine, FormDialog, FormField, Resource, Section, employeeName, linkStyle, manilaStamp, projectEndpoint,
  useProjectAction, useProjectData, valueFrom, viewable,
} from './ProjectUi.jsx'

function AddSuppliers({ project, choices, rows, onClose, onSaved }) {
  const [selected,setSelected] = useState([])
  const action = useProjectAction()
  const available = choices.filter(supplier => !rows.some(row => row.supplierId === supplier.id))
  return <FormDialog title="Add suppliers" description="Select suppliers to include in this RFQ's sourcing list."
    onClose={onClose} action={action} disabled={!selected.length} saveLabel="Add selected suppliers" onSubmit={() => action.perform(
      () => valueFrom(projectEndpoint(project.id) + '/suppliers/invite', { method:'POST', body:{ supplierIds:selected } }), 'Suppliers added.', onSaved,
    )}>
    <div className="grid gap-2 sm:grid-cols-2">
      {available.map(supplier => <label key={supplier.id} className="flex items-center gap-2 rounded-lg border divider p-3 text-sm">
        <input type="checkbox" checked={selected.includes(supplier.id)} onChange={event => setSelected(current => event.target.checked
          ? [...current,supplier.id] : current.filter(id => id !== supplier.id))}/>
        <span className="min-w-0 break-words">{supplier.companyName}</span>
      </label>)}
      {!available.length && <p className="text-sm subtle">All active suppliers are already listed.</p>}
    </div>
    <Button type="button" size="sm" variant="secondary" onClick={() => downloadXlsx(project.rfq.rfqNumber + '-sourcing.xlsx',
      ['Item','Description','Specifications','Quantity','Unit'], project.rfq.items.map(item => [item.itemNumber,item.description,item.specifications,item.quantity,item.unit]))}>
      Download RFQ items
    </Button>
  </FormDialog>
}

function PrepareEmail({ path, choices, rows, onClose, onSaved }) {
  const [supplierId,setSupplier] = useState('')
  const [recipient,setRecipient] = useState('')
  const [instructions,setInstructions] = useState('')
  const action = useProjectAction()
  const available = choices.filter(supplier => !rows.some(row => row.supplierId === supplier.id && row.invitedAt))
  function chooseSupplier(id) {
    setSupplier(id)
    setRecipient(rows.find(row => row.supplierId === id)?.emailRecipient || available.find(row => row.id === id)?.email || '')
  }
  return <FormDialog title="Prepare supplier email" description="Save a pricing request with the RFQ items and specifications."
    action={action} onClose={onClose} saveLabel="Save email draft" disabled={!supplierId || !recipient.trim()}
    onSubmit={() => action.perform(() => valueFrom(path + '/email-draft', { method:'POST', body:{ supplierId,recipient,instructions } }), 'Email draft saved.', onSaved)}>
    <FormField label="Supplier" required value={supplierId} onChange={chooseSupplier}
      options={available.map(row => ({ value:row.id,label:row.companyName }))} placeholder="Choose a supplier"/>
    <FormField label="Recipient email" type="email" required maxLength={254} value={recipient} onChange={setRecipient}/>
    <FormField label="Instructions for the supplier" multiline maxLength={1000} value={instructions} onChange={setInstructions}/>
  </FormDialog>
}

function EmailDraft({ path, row, canUpload, onClose, onProof }) {
  const state = useProjectData(path + '/' + row.id + '/email-draft')
  const action = useProjectAction()
  const messageId = useId()
  return <Modal open width="max-w-2xl" onOpenChange={open => !open && onClose()} title="Supplier email draft" description={row.supplier.companyName}>
    <Resource state={state} rows={2}>{draft => {
      const [mailbox,domain] = draft.emailRecipient.split('@')
      const subjectUrl = 'mailto:' + encodeURIComponent(mailbox) + '@' + domain + '?subject=' + encodeURIComponent(draft.emailSubject)
      const composeUrl = subjectUrl + '&body=' + encodeURIComponent(draft.emailBody)
      const fitsCompose = composeUrl.length <= 1800
      return <div className="space-y-4">
        <InfoGrid items={[
          ['Recipient',<span className="break-all">{draft.emailRecipient}</span>], ['Subject',draft.emailSubject],
        ]} columns="sm:grid-cols-2"/>
        <div>
          <label className="label" htmlFor={messageId}>Message</label>
          <textarea id={messageId} className="field min-h-44 resize-y" readOnly value={draft.emailBody}/>
        </div>
        {!draft.invitedAt && <div className="flex flex-wrap gap-2">
          <a href={fitsCompose ? composeUrl : subjectUrl}
            className="inline-flex h-9 items-center gap-2 rounded-[10px] bg-brand-600 px-3.5 text-[13px] font-semibold text-white hover:bg-brand-700 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-100">
            <Mail size={15} aria-hidden/>Open email app
          </a>
          <Button variant="secondary" type="button" onClick={() => action.perform(() => navigator.clipboard.writeText(draft.emailBody), 'Message copied.')}>Copy message</Button>
        </div>}
        {!draft.invitedAt && !fitsCompose && <p className="text-sm subtle">Copy the full message into your email app before sending.</p>}
        <ErrorLine message={action.error}/>
        {canUpload && !row.emailConfirmedAt && <div className="flex flex-wrap items-center justify-between gap-3 border-t divider pt-4">
          <p className="text-sm subtle">After sending, take a screenshot from your Sent folder.</p>
          <Button variant="secondary" type="button" icon={Paperclip} onClick={() => onProof(draft)}>Upload sent screenshot</Button>
        </div>}
      </div>
    }}</Resource>
  </Modal>
}

function ConfirmEmail({ row, onClose, onSaved }) {
  const [upload,setUpload] = useState(null)
  const fileId = useId()
  const action = useProjectAction()
  return <FormDialog title={row.proof ? 'Replace sent screenshot' : 'Confirm supplier email'}
    description="Use a screenshot from Sent showing the recipient, subject, and sent date."
    action={action} onClose={onClose} saveLabel={row.proof ? 'Save screenshot' : 'Confirm send'} disabled={!upload} onSubmit={() => action.perform(
      async () => (await uploadAttachment('ProjectSupplierInvitation', row.id, upload.file, upload.key, { supersedesId:row.proof?.id })).data,
      'Sent screenshot saved.', onSaved,
    )}>
    <InfoGrid items={[
      ['Supplier',row.supplier.companyName], ...(row.emailRecipient ? [['Recipient',row.emailRecipient]] : []),
    ]} columns="sm:grid-cols-2"/>
    <div className="rounded-xl border divider p-4">
      <label className="label" htmlFor={fileId}>Sent email screenshot</label>
      <input id={fileId} type="file" accept="image/png,image/jpeg,image/webp" className="block w-full min-w-0 rounded-md text-sm focus-visible:outline-brand-500"
        disabled={action.busy} onChange={event => {
          const file = event.target.files?.[0]
          setUpload(file ? { file,key:crypto.randomUUID() } : null)
          action.clear()
        }}/>
      <p className="mt-2 text-xs subtle">PNG, JPEG or WebP</p>
    </div>
  </FormDialog>
}

function ProofPreview({ row, canUpload, onClose, onReplace }) {
  const [image,setImage] = useState(null)
  const [error,setError] = useState('')
  const [attempt,retry] = useState(0)
  useEffect(() => {
    let url, live = true
    setImage(null)
    setError('')
    attachmentBlob(row.proof.id).then(blob => {
      if (!live) return
      url = URL.createObjectURL(blob)
      setImage(url)
    }).catch(error => { if (live) setError(errorText(error)) })
    return () => { live = false; if (url) URL.revokeObjectURL(url) }
  }, [row.proof.id,attempt])
  return <Modal open width="max-w-3xl" onOpenChange={open => !open && onClose()} title="Email send confirmed" description={row.supplier.companyName}>
    <div className="space-y-4">
      <InfoGrid items={[
        ['Recipient',row.emailRecipient], ['Recorded',manilaStamp(row.proof.createdAt)], ['Recorded by',employeeName(row.proof.uploadedBy)],
      ].filter(([,value]) => value)} columns="sm:grid-cols-3"/>
      <ErrorLine message={error} retry={() => retry(value => value + 1)}/>
      {image && <div className="overflow-hidden rounded-xl border divider bg-[var(--surface-muted)]">
        <img alt="Sent email screenshot" src={image} className="mx-auto block max-h-[52vh] w-full object-contain"/>
      </div>}
      {!image && !error && <p role="status" className="text-sm subtle">Loading screenshot…</p>}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t divider pt-4">
        {image && <a className={linkStyle + ' text-sm'} href={image} download={row.proof.fileName}>Download screenshot</a>}
        <div className="ml-auto flex flex-wrap gap-2">
          {canUpload && <Button variant="secondary" type="button" onClick={onReplace}>Replace screenshot</Button>}
          <Button type="button" onClick={onClose}>Done</Button>
        </div>
      </div>
    </div>
  </Modal>
}

export default function SupplierEmailRequests({ project, choices, rows, canPrepare, refresh }) {
  const { user } = useInventory()
  const [dialog,setDialog] = useState(null)
  const canUpload = viewable(user,'EDIT') && can(user,{ all:['attachments.VIEW','attachments.CREATE'] })
  const path = projectEndpoint(project.id) + '/suppliers'
  const close = () => setDialog(null)
  function openProof(row) {
    setDialog({ type:'confirm', row })
  }
  return <>
    <Section title="Supplier pricing requests" action={canPrepare && <div className="flex flex-wrap gap-2">
      <Button type="button" variant="secondary" onClick={() => setDialog({ type:'add' })} disabled={!choices}>Add suppliers</Button>
      <Button type="button" icon={Mail} onClick={() => setDialog({ type:'prepare' })} disabled={!choices?.some(supplier =>
        !rows.some(row => row.supplierId === supplier.id && row.invitedAt))}>Prepare email</Button>
    </div>}>
      <p className="mb-3 text-sm subtle">Send from your email app, then upload a screenshot to confirm the send.</p>
      {rows.length ? <ul className="divide-y divide-[var(--border)] overflow-hidden rounded-xl border divider">
        {rows.map(row => <li key={row.id} className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3 p-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="break-words text-sm font-semibold">{row.supplier.companyName}</p>
              {row.emailConfirmedAt ? <Badge tone="Available"><Check size={13} aria-hidden/>Send confirmed</Badge>
                : <Badge tone={row.emailRecipient || row.invitedAt ? 'Pending' : 'Draft'}>
                  {row.emailRecipient || row.invitedAt ? 'Screenshot needed' : 'Supplier added'}
                </Badge>}
              {row.respondedAt && <Badge tone="Available">Offer recorded</Badge>}
            </div>
            {row.emailRecipient && <p className="mt-1 break-all text-xs subtle">{row.emailRecipient}</p>}
            {row.emailConfirmedAt && <p className="mt-1 text-xs subtle">Confirmed {manilaStamp(row.emailConfirmedAt)}</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            {row.emailRecipient && <Button type="button" size="sm" variant="secondary" onClick={() => setDialog({ type:'draft', row })}>Open draft</Button>}
            {row.proof && <Button type="button" size="sm" variant="secondary" icon={Paperclip}
              onClick={() => setDialog({ type:'preview', row })}>View screenshot</Button>}
            {canUpload && (row.emailRecipient || row.invitedAt) && !row.emailConfirmedAt && <Button type="button" size="sm" variant="secondary" icon={Paperclip}
              onClick={() => openProof(row)}>Upload sent screenshot</Button>}
          </div>
        </li>)}
      </ul> : <p className="rounded-lg border divider p-3 text-sm subtle">No supplier pricing requests yet.</p>}
    </Section>
    {dialog?.type === 'add' && <AddSuppliers project={project} choices={choices} rows={rows} onClose={close} onSaved={() => { close(); refresh() }}/>}
    {dialog?.type === 'prepare' && <PrepareEmail path={path} choices={choices} rows={rows} onClose={close} onSaved={row => {
      setDialog({ type:'draft', row }); refresh()
    }}/>}
    {dialog?.type === 'draft' && <EmailDraft path={path} row={dialog.row} canUpload={canUpload} onClose={close} onProof={openProof}/>}
    {dialog?.type === 'confirm' && <ConfirmEmail row={dialog.row} onClose={close} onSaved={proof => {
      setDialog({ type:'preview', row:{ ...dialog.row, proof } }); refresh()
    }}/>}
    {dialog?.type === 'preview' && <ProofPreview row={dialog.row} canUpload={canUpload} onClose={close} onReplace={() => openProof(dialog.row)}/>}
  </>
}
