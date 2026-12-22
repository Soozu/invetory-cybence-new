export async function createDraftAndSubmit(create, submit) {
  const { data: record } = await create()
  if (!submit) return { record, submitted: false }

  try {
    const result = await submit(record.id)
    return { record: { ...record, ...result.data }, submitted: true }
  } catch (submissionError) {
    return { record, submitted: false, submissionError }
  }
}

export async function saveThenRefresh(save, onSaved, refresh, onRefreshError) {
  const { data } = await save()
  onSaved(data)
  void refresh().catch(onRefreshError)
  return data
}
