import { describe, expect, it } from 'vitest'
import type { Schedule } from '../types/schedule'
import { emptyFragnet, fragnetOperation, fragnetProblem, isEmptyFragnet, type FragnetDraft } from './fragnetDraft'

const data = { activities: [{ task_id: 18, task_code: 'FIT-030' }, { task_id: 19, task_code: 'CX-010' }] } as unknown as Schedule

const draft = (over: Partial<FragnetDraft> = {}): FragnetDraft => ({
  activities: [{ code: 'VO-1', name: 'Variation', days: 10 }],
  links: [
    { pred: 'fit-030', succ: 'vo-1', type: 'PR_FS', lag: 0 },
    { pred: 'VO-1', succ: 'CX-010', type: 'PR_SS', lag: 2 },
  ],
  ...over,
})

describe('the fragnet draft', () => {
  it('starts empty and an empty draft is not a change', () => {
    expect(isEmptyFragnet(emptyFragnet())).toBe(true)
    expect(fragnetProblem(emptyFragnet(), data)).toBeNull()
  })

  it('builds the operation the backend validates: its own IDs as typed, the file by number', () => {
    expect(fragnetProblem(draft(), data)).toBeNull()
    const op = fragnetOperation(draft(), data)
    expect(op.activities).toEqual([{ ref: 'VO-1', name: 'Variation', days: 10 }])
    expect(op.links).toEqual([
      { pred: 18, succ: 'VO-1', type: 'PR_FS', lag_days: 0 },
      { pred: 'VO-1', succ: 19, type: 'PR_SS', lag_days: 2 },
    ])
  })

  it.each([
    ['an ID that is an activity of the file', draft({ activities: [{ code: 'cx-010', name: '', days: 1 }] }), 'already an activity'],
    ['digits only', draft({ activities: [{ code: '77', name: '', days: 1 }] }), 'digits only'],
    ['a missing duration', draft({ activities: [{ code: 'VO-1', name: '', days: null }] }), 'duration'],
    ['a cleared duration (an empty input holds "", not null)', draft({ activities: [{ code: 'VO-1', name: '', days: '' as unknown as number }] }), 'duration'],
    ['a negative duration', draft({ activities: [{ code: 'VO-1', name: '', days: -2 }] }), 'negative'],
    ['the same ID twice', draft({ activities: [{ code: 'A-1', name: '', days: 1 }, { code: 'a-1', name: '', days: 1 }] }), 'twice'],
    ['a relationship between two file activities', draft({ links: [{ pred: 'FIT-030', succ: 'CX-010', type: 'PR_FS', lag: 0 }] }), 'both ends are in the file'],
    ['an end that exists nowhere', draft({ links: [{ pred: 'NOPE', succ: 'VO-1', type: 'PR_FS', lag: 0 }] }), 'predecessor'],
    ['a link to itself', draft({ links: [{ pred: 'VO-1', succ: 'vo-1', type: 'PR_FS', lag: 0 }] }), 'itself'],
  ])('refuses %s', (_name, d, message) => {
    expect(fragnetProblem(d, data)).toContain(message)
  })

  it('needs at least one relationship', () => {
    expect(fragnetProblem(draft({ links: [] }), data)).toContain('ties the fragnet')
  })
})
