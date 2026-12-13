// The "Explain" layer: the one-line definitions under each section title. A newcomer sees them all; once
// someone has closed a first file they are folded behind a "?" until they ask for them (a toggle on the
// top bar, remembered per browser). Nothing is removed: the text is the same, one tap away.

export const EXPLAIN_KEY = 'schedule-app:explain'

type Store = Pick<Storage, 'getItem' | 'setItem'>

/** Whether the definitions are shown: on for a browser that has never chosen. */
export function readExplain(store: Store | null): boolean {
  try { return store?.getItem(EXPLAIN_KEY) !== 'off' } catch { return true }
}

export function writeExplain(store: Store | null, on: boolean): void {
  try { store?.setItem(EXPLAIN_KEY, on ? 'on' : 'off') } catch { /* not remembered */ }
}

/** A first file has been closed: a browser that never chose now folds the definitions. Returns the new state. */
export function foldAfterFirstFile(store: Store | null): boolean {
  try {
    if (store && store.getItem(EXPLAIN_KEY) === null) { store.setItem(EXPLAIN_KEY, 'off'); return false }
  } catch { /* not remembered */ }
  return readExplain(store)
}
