import { useEffect, useRef, useState } from 'react'
import { readFields } from '../lib/scanFields.js'
import { recognizePages } from '../lib/scanRecognition.js'
import { clientFolders, groupStack, regroup, scanStatus, suggestClient } from '../lib/scanBatch.js'
import { fileAttachment, findScanClients, prepareUpload } from '../lib/scanFiling.js'

export default function useScanBatch(pages, setSaving, onFiled) {
  const [progress, setProgress] = useState(1)
  const [groups, setGroups] = useState([])
  const [page, setPage] = useState(0)
  const [confirmed, setConfirmed] = useState(false)
  const [saving, setCount] = useState(0)
  const readings = useRef([])
  const reader = useRef(null)
  const uploading = useRef(false)

  function start(results) {
    readings.current = results
    setGroups(groupStack(results))
    setProgress(0)
  }

  function manual() {
    reader.current.abort()
    start(pages.map(() => ({ fields:readFields('') })))
  }

  useEffect(() => {
    const controller = new AbortController()
    reader.current = controller
    recognizePages(pages, controller.signal, setProgress).then(results => {
      if (!controller.signal.aborted) start(results)
    }).catch(() => {
      if (!controller.signal.aborted) start(pages.map(() => ({ fields:readFields(''), failed:true })))
    })
    return () => controller.abort()
  }, [pages])

  // Ask the existing review endpoint for one document at a time. An edit
  // replaces the object and cancels its outstanding lookup.
  const pending = groups.find(g => !g.filed && !g.matches && !g.lookupError && g.fields.type && g.fields.reference.trim())
  useEffect(() => {
    if (!pending) return
    const controller = new AbortController()
    const finish = changes => {
      if (!controller.signal.aborted) setGroups(current => current.map(g => g === pending ? { ...g, ...changes } : g))
    }
    const timer = setTimeout(async () => {
      try {
        const matches = await findScanClients(pending.fields, undefined, controller.signal)
        finish({ matches, client:suggestClient(pending, matches.clients) })
      } catch (error) { finish({ lookupError:error.message }) }
    }, pending.edited ? 450 : 0)
    return () => { clearTimeout(timer); controller.abort() }
  }, [pending])

  const index = groups.findIndex(g => g.start <= page && g.end > page)
  const group = groups[index]
  const statuses = scanStatus(groups)
  const ready = groups.filter((_, i) => statuses[i] === 'Ready')
  const filed = groups.filter(g => g.filed).length

  function update(changes) {
    setConfirmed(false)
    setGroups(current => current.map(g => g.start === group.start ? {
      ...g, upload:null, fileError:'', lookupError:'', ...changes,
    } : g))
  }

  function input(field) {
    return { className:'field mt-1', value:group.fields[field], onChange:event => {
      const fields = { ...group.fields, [field]:event.target.value }
      update(field === 'date' ? { fields, edited:true } : { fields, matches:null, client:null, edited:true })
    } }
  }

  function arrange(join) {
    setConfirmed(false)
    setGroups(regroup(groups, readings.current, group.start, join))
  }

  async function save() {
    if (!confirmed || uploading.current || pending || !ready.length) return
    uploading.current = true
    setSaving(true)
    const completed = []
    const result = [...groups]
    try {
      for (const [i, item] of ready.entries()) {
        setCount(i + 1)
        const parts = pages.slice(item.start, item.end)
        let upload = item.upload
        try {
          upload ||= await prepareUpload(parts, item.fields, item.client, item.matches.limit)
          await fileAttachment(upload, item.fields, item.client, Boolean(item.confidential))
          completed.push(...parts)
          result[groups.indexOf(item)] = { ...item, filed:true, upload:null, fileError:'' }
        } catch (error) {
          // Reuse the same file and request key on retry after an interrupted response.
          result[groups.indexOf(item)] = { ...item, upload, fileError:error.message || 'Could not save this PDF.' }
        }
      }
      setGroups(result)
      const next = result.find(g => g.fileError) || result.find(g => !g.filed)
      if (next) setPage(next.start)
      if (completed.length) onFiled(completed, result.filter(g => g.filed).length - filed)
    } finally {
      setConfirmed(false)
      setSaving(false)
      uploading.current = false
      setCount(0)
    }
  }

  return {
    progress, manual, group, previous:groups[index - 1], page, setPage, update, input, arrange,
    folders:clientFolders(groups, statuses), status:statuses[index], pending, ready:ready.length,
    total:groups.length, filed, confirmed, setConfirmed, saving, save,
  }
}
