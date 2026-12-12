import { describe, it, expect } from 'vitest'
import { collapseAll, collapseOneLevel, expandAll, expandOneLevel, isExpanded, toggle, type ExpansionState } from './ganttExpansion'
import { UNASSIGNED, type WbsKey } from './ganttRows'
import { makeWbsNode } from '../testing/factories'

// 1 > (2 > (4), 3)        levels: 1 is 0, 2 and 3 are 1, 4 is 2
const tree = [makeWbsNode(1, [makeWbsNode(2, [makeWbsNode(4)]), makeWbsNode(3)])]

const open = (...ids: WbsKey[]): ExpansionState => ({ filterActive: false, expanded: new Set(ids), filterCollapsed: new Set() })
const filtered = (...collapsed: WbsKey[]): ExpansionState => ({ filterActive: true, expanded: new Set(), filterCollapsed: new Set(collapsed) })
const apply = (s: ExpansionState, p: Partial<Pick<ExpansionState, 'expanded' | 'filterCollapsed'>>): ExpansionState => ({ ...s, ...p })

describe('isExpanded', () => {
  it('reads the open set normally, and the inverse of the collapsed set while a filter is on', () => {
    expect(isExpanded(open(1), 1)).toBe(true)
    expect(isExpanded(open(1), 2)).toBe(false)
    expect(isExpanded(filtered(2), 1)).toBe(true)   // a filter opens everything...
    expect(isExpanded(filtered(2), 2)).toBe(false)  // ...except what the reader closed
  })
})

describe('toggle', () => {
  it('opens a closed branch and closes an open one', () => {
    expect(toggle(open(1), 2).expanded).toEqual(new Set([1, 2]))
    expect(toggle(open(1, 2), 2).expanded).toEqual(new Set([1]))
  })
  it('works on the collapsed set while a filter is on, leaving the open set alone', () => {
    const p = toggle(filtered(), 2)
    expect(p.filterCollapsed).toEqual(new Set([2]))
    expect(p.expanded).toBeUndefined()
    expect(toggle(filtered(2), 2).filterCollapsed).toEqual(new Set())
  })
  it('returns a new set, never the one it was given (Vue does not see a mutated Set)', () => {
    const s = open(1)
    expect(toggle(s, 2).expanded).not.toBe(s.expanded)
  })
})

describe('expandAll / collapseAll', () => {
  it('opens every node, and the unassigned group', () => {
    expect(expandAll(open(), tree).expanded).toEqual(new Set([1, 2, 3, 4, UNASSIGNED]))
  })
  it('closes everything', () => {
    expect(collapseAll(open(1, 2), tree).expanded).toEqual(new Set())
  })
  it('with a filter on, they clear and fill the collapsed set instead', () => {
    expect(expandAll(filtered(1, 2), tree).filterCollapsed).toEqual(new Set())
    expect(collapseAll(filtered(), tree).filterCollapsed).toEqual(new Set([1, 2, 3, 4, UNASSIGNED]))
  })
})

describe('one level at a time', () => {
  it('expands the shallowest closed ring first, like P6 outline levels', () => {
    let s = open()
    s = apply(s, expandOneLevel(s, tree)); expect(s.expanded).toEqual(new Set([1]))
    s = apply(s, expandOneLevel(s, tree)); expect(s.expanded).toEqual(new Set([1, 2, 3]))
    s = apply(s, expandOneLevel(s, tree)); expect(s.expanded).toEqual(new Set([1, 2, 3, 4]))
  })
  it('does nothing once everything is open', () => {
    expect(expandOneLevel(open(1, 2, 3, 4), tree)).toEqual({})
  })
  it('collapses the deepest open ring first', () => {
    let s = open(1, 2, 3, 4)
    s = apply(s, collapseOneLevel(s, tree)); expect(s.expanded).toEqual(new Set([1, 2, 3]))
    s = apply(s, collapseOneLevel(s, tree)); expect(s.expanded).toEqual(new Set([1]))
    s = apply(s, collapseOneLevel(s, tree)); expect(s.expanded).toEqual(new Set())
  })
  it('does nothing once everything is closed', () => {
    expect(collapseOneLevel(open(), tree)).toEqual({})
  })
  it('steps the collapsed set the other way while a filter is on', () => {
    // 2 and 3 are closed by the reader; one level of expansion opens the shallowest closed ring (2 and 3)
    expect(expandOneLevel(filtered(2, 3, 4), tree).filterCollapsed).toEqual(new Set([4]))
    // collapsing one level closes the deepest open node (4)
    expect(collapseOneLevel(filtered(), tree).filterCollapsed).toEqual(new Set([4]))
  })
})
