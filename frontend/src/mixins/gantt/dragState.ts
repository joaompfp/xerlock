// Bookkeeping the Gantt keeps off its reactive state: Vue does not proxy `_`-prefixed data, so a
// drag in progress or a ResizeObserver can live on the instance without every move re-rendering.

/** Drag bookkeeping kept off the reactive state (Vue does not proxy `_`-prefixed data). */
export interface DragState {
  _onDocMousedown: (e: MouseEvent) => void
  /** Ends the drag in progress, if any (see utils/drag). */
  _stopDrag: (() => void) | null
  _resizeObserver: ResizeObserver | null
  _fittedDayWidth?: number
  _fillViewport: () => void
}
export function drag(vm: object): DragState {
  return vm as DragState
}
