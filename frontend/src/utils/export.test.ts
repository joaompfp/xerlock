import { describe, it, expect } from 'vitest'
import { reportRowOrder } from './export'
import type { Annotation } from './annotations'

const base = { note: 'n', updatedAt: 0, raisedIn: { file: 'a.xer', dataDate: null } }
const row = (severity: Annotation['severity'], status: Annotation['status'], code: string) =>
  ({ ann: { ...base, severity, status } as Annotation, code })

describe('Review Report row order', () => {
  it('lists open notes first (worst severity first), closed notes last', () => {
    const rows = [row('logic', 'closed', 'C'), row('query', 'open', 'B'), row('logic', 'open', 'A'), row(null, 'open', 'D')]
    expect([...rows].sort(reportRowOrder).map(r => r.code)).toEqual(['A', 'B', 'D', 'C'])
  })
})
