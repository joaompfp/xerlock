// Which WBS branches of the Gantt are open, and the steps that change it. Pure: every function
// takes the current state and returns what to change, so each rule is testable on its own and the
// chart only applies the result.
//
// There are two modes. Normally the reader's choice is the set of open branches. While a filter
// is on, everything matching is shown open (so a hit is never hidden under a closed branch) and
// the reader's choice is the set of branches they closed: the same gestures, on the inverse set.

import { UNASSIGNED, allWbsKeys, wbsNodesByLevel, type WbsKey } from './ganttRows'
import type { WbsNode } from '../types/schedule'

export interface ExpansionState {
  filterActive: boolean
  /** Open branches (used when no filter is on). */
  expanded: ReadonlySet<WbsKey>
  /** Branches the reader closed (used while a filter is on). */
  filterCollapsed: ReadonlySet<WbsKey>
}

/** What a step changes. Only the set in use is present; the caller assigns what it finds. A
 *  new Set each time, because Vue does not see a Set that was mutated in place. */
export type ExpansionPatch = Partial<Pick<ExpansionState, 'expanded' | 'filterCollapsed'>>

export function isExpanded(s: ExpansionState, id: WbsKey): boolean {
  return s.filterActive ? !s.filterCollapsed.has(id) : s.expanded.has(id)
}

function flip(set: ReadonlySet<WbsKey>, id: WbsKey): Set<WbsKey> {
  const next = new Set(set)
  if (!next.delete(id)) next.add(id)
  return next
}

/** Opens a closed branch, or closes an open one. */
export function toggle(s: ExpansionState, id: WbsKey): ExpansionPatch {
  return s.filterActive ? { filterCollapsed: flip(s.filterCollapsed, id) } : { expanded: flip(s.expanded, id) }
}

export function expandAll(s: ExpansionState, tree: WbsNode[]): ExpansionPatch {
  return s.filterActive ? { filterCollapsed: new Set() } : { expanded: allWbsKeys(tree) }
}

export function collapseAll(s: ExpansionState, tree: WbsNode[]): ExpansionPatch {
  return s.filterActive ? { filterCollapsed: allWbsKeys(tree) } : { expanded: new Set() }
}

function setOpen(s: ExpansionState, ids: WbsKey[], open: boolean): ExpansionPatch {
  if (s.filterActive) {
    const next = new Set(s.filterCollapsed)
    ids.forEach(id => (open ? next.delete(id) : next.add(id)))
    return { filterCollapsed: next }
  }
  const next = new Set(s.expanded)
  ids.forEach(id => (open ? next.add(id) : next.delete(id)))
  return { expanded: next }
}

// One level at a time: open the shallowest closed ring, or close the deepest open one,
// stepping through the hierarchy the way P6's outline levels do.

export function expandOneLevel(s: ExpansionState, tree: WbsNode[]): ExpansionPatch {
  const closed = wbsNodesByLevel(tree).filter(n => !isExpanded(s, n.id))
  if (!closed.length) return {}
  const level = Math.min(...closed.map(n => n.level))
  return setOpen(s, closed.filter(n => n.level === level).map(n => n.id), true)
}

export function collapseOneLevel(s: ExpansionState, tree: WbsNode[]): ExpansionPatch {
  const open = wbsNodesByLevel(tree).filter(n => isExpanded(s, n.id))
  if (!open.length) return {}
  const level = Math.max(...open.map(n => n.level))
  return setOpen(s, open.filter(n => n.level === level).map(n => n.id), false)
}

export { UNASSIGNED }
