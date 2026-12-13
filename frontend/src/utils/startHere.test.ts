import { describe, expect, it } from 'vitest'
import { START_HERE_KEY, gestureHintVisits, markStartHereDone, shouldShowStartHere } from './startHere'

const store = (init: Record<string, string> = {}) => {
  const m = { ...init }
  return { getItem: (k: string) => (k in m ? m[k] : null), setItem: (k: string, v: string) => { m[k] = v } }
}

describe('the Start here row', () => {
  it('is shown to a browser that has not been through it', () => expect(shouldShowStartHere(store())).toBe(true))
  it('is not shown again once done', () => {
    const s = store()
    markStartHereDone(s)
    expect(shouldShowStartHere(s)).toBe(false)
    expect(shouldShowStartHere(store({ [START_HERE_KEY]: 'done' }))).toBe(false)
  })
  it('is not shown when storage is unavailable, so it cannot nag', () => expect(shouldShowStartHere(null)).toBe(false))
})

describe('the gesture hint', () => {
  it('counts visits, this one included', () => {
    const s = store()
    expect([gestureHintVisits(s), gestureHintVisits(s), gestureHintVisits(s), gestureHintVisits(s)]).toEqual([1, 2, 3, 4])
  })
  it('is always the first visit without storage', () => expect(gestureHintVisits(null)).toBe(1))
})
