import { describe, expect, it } from 'vitest'
import { EXPLAIN_KEY, foldAfterFirstFile, readExplain, writeExplain } from './explain'

const store = (init: Record<string, string> = {}) => {
  const m = { ...init }
  return { getItem: (k: string) => (k in m ? m[k] : null), setItem: (k: string, v: string) => { m[k] = v }, m }
}

describe('the Explain layer', () => {
  it('is on for a browser that never chose', () => expect(readExplain(store())).toBe(true))
  it('remembers a choice either way', () => {
    const s = store()
    writeExplain(s, false)
    expect(readExplain(s)).toBe(false)
    writeExplain(s, true)
    expect(readExplain(s)).toBe(true)
  })
  it('folds once, when a first file is closed, and never overrides a choice', () => {
    const s = store()
    expect(foldAfterFirstFile(s)).toBe(false)
    expect(s.m[EXPLAIN_KEY]).toBe('off')
    const chosen = store({ [EXPLAIN_KEY]: 'on' })
    expect(foldAfterFirstFile(chosen)).toBe(true)
  })
  it('works without storage', () => {
    expect(readExplain(null)).toBe(true)
    expect(foldAfterFirstFile(null)).toBe(true)
  })
})
