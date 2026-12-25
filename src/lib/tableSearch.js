export function filterTableRows(records, columns, search) {
  const terms = search.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (!terms.length) return records

  return records.filter(row => {
    const text = columns.map(column => column.sortValue ? column.sortValue(row) : row[column.key])
      .filter(value => typeof value === 'string' || typeof value === 'number')
      .join(' ').toLowerCase()
    return terms.every(term => text.includes(term))
  })
}
