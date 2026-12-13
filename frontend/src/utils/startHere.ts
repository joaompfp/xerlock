// The "Start here" row: after someone loads the sample for the first time it points at three places worth
// looking at, once. A browser that has dismissed it, or used one of its links, is not shown it again.

export const START_HERE_KEY = 'schedule-app:start-here'

type Store = Pick<Storage, 'getItem' | 'setItem'>

/** Whether to show the row: only for a browser that has not been through it. */
export function shouldShowStartHere(store: Store | null): boolean {
  if (!store) return false
  try { return store.getItem(START_HERE_KEY) !== 'done' } catch { return false }
}

export function markStartHereDone(store: Store | null): void {
  try { store?.setItem(START_HERE_KEY, 'done') } catch { /* shown again next time, which is harmless */ }
}
