import { describe, expect, it } from 'vitest'
import { ACKNOWLEDGEMENT, BILLING, DELIVERY, QUOTE } from '../src/pages/documents/documentTracking.js'
import { documentsByDate, libraryView, selectedType, updateFilters, viewFilters } from '../src/pages/documents/documentLibrary.js'

describe('Document library navigation', () => {
  it('starts with all clients and still opens existing directory and record links', () => {
    for (const [search, expected] of [
      ['', 'list'], ['layout=clients', 'clients'], ['folder=one&type=' + DELIVERY, 'clients'],
      ['clientQ=green', 'clients'], ['clientPage=2', 'clients'], ['type=' + QUOTE, 'list'],
      ['layout=scans&clientId=two', 'scans'], ['layout=list&clientQ=green', 'list'],
    ]) expect(libraryView(new URLSearchParams(search))).toBe(expected)
  })

  it('preserves the client and search on type changes, and resets just the page', () => {
    const query = new URLSearchParams({ folder: 'west', q: 'terminal', page: '3', view: 'archived' })
    updateFilters(query, { type: BILLING }, 'all')
    expect(Object.fromEntries(query)).toEqual({ folder: 'west', q: 'terminal', type: BILLING, view: 'archived' })
    updateFilters(query, { page: 2 }, 'all')
    expect(query.get('page')).toBe('2')
    updateFilters(query, { type: '', q: '', view: 'all' }, 'all')
    expect(query.toString()).toBe('folder=west')
  })

  it('carries shared searches between records and scans without sending unsupported types', () => {
    const query = new URLSearchParams({ layout: 'list', type: DELIVERY, view: 'all', q: 'West', page: '4' })
    expect(viewFilters(query, 'scans')).toEqual({ q: 'West', type: DELIVERY, view: 'all' })
    expect(viewFilters(query, 'clients')).toEqual({})
    query.set('type', ACKNOWLEDGEMENT)
    expect(selectedType(query)).toBe(ACKNOWLEDGEMENT)
    expect(viewFilters(query, 'scans').type).toBe('')
    query.set('layout', 'scans')
    expect(selectedType(query)).toBe('')
    query.set('type', 'unknown')
    expect(selectedType(query)).toBe('')
  })

  it('keeps API order within each date and retains undated workbook references', () => {
    const rows = [{ date: '2026-02-28' }, { date: '2026-02-28' }, { date: '2025-02-28' }, { dateLabel: 'June' }, {}]
    const groups = documentsByDate(rows)
    expect(groups.map(group => group.rows.length)).toEqual([2, 1, 2])
    expect(groups.flatMap(group => group.rows)).toEqual(rows)
    expect(groups[2].label).toBe('Undated')
  })
})
