// What the Gantt's keys mean, as decisions: which action a key press asks for, and which activity
// the arrows move to. The chart carries the actions out; nothing here touches the page.

import type { ActivityRow, Row } from './ganttRows'

export type KeyAction =
  | { type: 'deselect' }
  | { type: 'exit-isolation' }
  | { type: 'focus-filter' }
  | { type: 'move'; dir: 1 | -1 }
  /** Pan sideways by this fraction of the visible width (negative: left). */
  | { type: 'pan'; fraction: number }
  | { type: 'zoom'; dir: 1 | -1 }

export interface KeyContext {
  /** Focus is in a field, so letters and arrows are the field's. */
  typing: boolean
  hasSelection: boolean
  /** A chain trace is on. */
  isolating: boolean
}

export interface KeyPress {
  key: string
  ctrlKey: boolean
  metaKey: boolean
  altKey: boolean
  shiftKey: boolean
}

/** The action a key press asks for, or null when it is not the chart's. */
export function keyAction(e: KeyPress, c: KeyContext): KeyAction | null {
  if (e.key === 'Escape') {
    if (c.hasSelection) return { type: 'deselect' }
    return c.isolating ? { type: 'exit-isolation' } : null
  }
  if (e.key === '/' && !c.typing) return { type: 'focus-filter' }
  if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !c.typing) return { type: 'move', dir: e.key === 'ArrowDown' ? 1 : -1 }
  // Typing, or a browser shortcut: not the chart's.
  if (c.typing || e.ctrlKey || e.metaKey || e.altKey) return null
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    // A fifth of the view, the whole view (nearly) with Shift.
    return { type: 'pan', fraction: (e.key === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? 0.9 : 0.2) }
  }
  if (e.key === '+' || e.key === '=') return { type: 'zoom', dir: 1 }
  if (e.key === '-' || e.key === '_') return { type: 'zoom', dir: -1 }
  return null
}

/** The activity ↑/↓ moves to from `selectedId` among the visible rows (WBS headers are stepped
 *  over): the first going down, the last going up, when nothing visible is selected; null at either
 *  end or with no activity rows. */
export function nextActivityId(rows: Row[], selectedId: number | null, dir: number): number | null {
  const acts = rows.filter((r): r is ActivityRow => r.type === 'activity')
  if (!acts.length) return null
  const at = acts.findIndex(r => r.activity.task_id === selectedId)
  const idx = at === -1 ? (dir > 0 ? 0 : acts.length - 1) : Math.min(acts.length - 1, Math.max(0, at + dir))
  const next = acts[idx].activity.task_id
  return next === selectedId ? null : next
}
