import { describe, it, expect } from 'vitest'
import { keyAction, nextActivityId, type KeyContext } from './ganttKeys'
import { makeActivity } from '../testing/factories'
import type { ActivityRow, Row } from './ganttRows'

const key = (k: string, mods: Partial<{ ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean }> = {}) =>
  ({ key: k, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...mods })
const ctx = (over: Partial<KeyContext> = {}): KeyContext => ({ typing: false, hasSelection: false, isolating: false, ...over })

describe('keyAction', () => {
  it('Escape clears the selection first, then leaves a chain trace', () => {
    expect(keyAction(key('Escape'), ctx({ hasSelection: true, isolating: true }))).toEqual({ type: 'deselect' })
    expect(keyAction(key('Escape'), ctx({ isolating: true }))).toEqual({ type: 'exit-isolation' })
    expect(keyAction(key('Escape'), ctx())).toBeNull()
  })
  it('/ focuses the filter, unless the reader is typing', () => {
    expect(keyAction(key('/'), ctx())).toEqual({ type: 'focus-filter' })
    expect(keyAction(key('/'), ctx({ typing: true }))).toBeNull()
  })
  it('the arrows walk the rows up and down, unless typing', () => {
    expect(keyAction(key('ArrowDown'), ctx())).toEqual({ type: 'move', dir: 1 })
    expect(keyAction(key('ArrowUp'), ctx())).toEqual({ type: 'move', dir: -1 })
    expect(keyAction(key('ArrowDown'), ctx({ typing: true }))).toBeNull()
  })
  it('left and right pan a fifth of the view, the whole view with Shift', () => {
    expect(keyAction(key('ArrowRight'), ctx())).toEqual({ type: 'pan', fraction: 0.2 })
    expect(keyAction(key('ArrowLeft'), ctx())).toEqual({ type: 'pan', fraction: -0.2 })
    expect(keyAction(key('ArrowRight', { shiftKey: true }), ctx())).toEqual({ type: 'pan', fraction: 0.9 })
  })
  it('+ and - zoom, with the unshifted forms as well', () => {
    for (const k of ['+', '=']) expect(keyAction(key(k), ctx())).toEqual({ type: 'zoom', dir: 1 })
    for (const k of ['-', '_']) expect(keyAction(key(k), ctx())).toEqual({ type: 'zoom', dir: -1 })
  })
  it('leaves browser shortcuts and typing alone', () => {
    expect(keyAction(key('+', { ctrlKey: true }), ctx())).toBeNull()
    expect(keyAction(key('-', { metaKey: true }), ctx())).toBeNull()
    expect(keyAction(key('ArrowRight', { altKey: true }), ctx())).toBeNull()
    expect(keyAction(key('+'), ctx({ typing: true }))).toBeNull()
  })
  it('ignores any other key', () => {
    expect(keyAction(key('q'), ctx())).toBeNull()
  })
})

describe('nextActivityId', () => {
  const act = (id: number): ActivityRow => ({ type: 'activity', activity: makeActivity({ task_id: id }) } as unknown as ActivityRow)
  const wbs = { type: 'wbs' } as unknown as Row
  const rows: Row[] = [wbs, act(10), act(20), wbs, act(30)]

  it('steps over WBS headers to the neighbouring activity', () => {
    expect(nextActivityId(rows, 20, 1)).toBe(30)
    expect(nextActivityId(rows, 30, -1)).toBe(20)
  })
  it('starts at the first row going down and the last going up when nothing is selected', () => {
    expect(nextActivityId(rows, null, 1)).toBe(10)
    expect(nextActivityId(rows, null, -1)).toBe(30)
  })
  it('stops at either end rather than wrapping', () => {
    expect(nextActivityId(rows, 30, 1)).toBeNull()
    expect(nextActivityId(rows, 10, -1)).toBeNull()
  })
  it('starts over when the selection is not among the visible rows', () => {
    expect(nextActivityId(rows, 999, 1)).toBe(10)
  })
  it('has nowhere to go with no activity rows', () => {
    expect(nextActivityId([wbs], null, 1)).toBeNull()
  })
})
