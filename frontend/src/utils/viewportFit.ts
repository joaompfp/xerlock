// How tall a chart's scroll viewport may be: the rest of the window below its top edge, less the activity panel docked under
// the chart when one is open (the panel has a fixed height, so the chart gives that much up instead of being pushed off screen).

export function fitHeight(scrollEl: HTMLElement, root: HTMLElement, min = 320, margin = 18): number {
  const top = scrollEl.getBoundingClientRect().top + window.scrollY
  const dock = root.querySelector('.detail-dock:not(.dock-slide-leave-active)')
  const dockH = dock ? dock.getBoundingClientRect().height : 0
  return Math.max(min, Math.round(window.innerHeight - top - margin - dockH))
}
