// Printing the Gantt: fit the timeline to the chosen paper, switch the chart to its print layout, hand
// over to the browser, and put everything back afterwards. The layout itself (pages, the title line,
// the numbered notes) is the chart's `printing` state and the print stylesheet.
// `PrintHost` is what this method needs from the chart.

import { defineComponent } from 'vue'
import { paperUsableWidthPx } from '../../utils/ganttLayout'
import { paperOrDefault } from '../../utils/paper'
import { clampDayWidth } from '../../utils/ganttGeometry'

export interface PrintHost {
  $nextTick: (fn: () => void) => Promise<void>
  dayWidthOverride: number | null
  labelColWidth: number
  printPaperSize: string
  printing: boolean
  rangeEnd: Date
  rangeStart: Date
}

export default defineComponent({
  methods: {
    printGantt(this: PrintHost) {
      // Auto-fit width: rather than visually shrinking the rendered canvas (tried and
      // reverted — CSS transform doesn't reliably interact with this app's absolutely-
      // positioned rows/links under print pagination, see the print CSS comment below),
      // temporarily set an EXACT continuous day-width (the same dayWidthOverride
      // mechanism ctrl+scroll zoom already uses) so the timeline fills the selected
      // paper's usable width precisely — no clipping, no wasted margin, no new
      // rendering path to distrust.
      const days = Math.max(1, (this.rangeEnd.getTime() - this.rangeStart.getTime()) / 86400000)
      const target = paperUsableWidthPx(this.printPaperSize) - this.labelColWidth
      const fitDayWidth = clampDayWidth(target / days)
      const prevOverride = this.dayWidthOverride
      this.dayWidthOverride = fitDayWidth
      this.printing = true
      const pageCss = paperOrDefault(this.printPaperSize).pageCss
      const styleTag = document.createElement('style')
      styleTag.textContent = `@page { size: ${pageCss} landscape; margin: 10mm; }`
      document.head.appendChild(styleTag)
      const restore = () => {
        this.printing = false
        this.dayWidthOverride = prevOverride
        styleTag.remove()
      }
      window.addEventListener('afterprint', restore, { once: true })
      // Wait for Vue to re-render at the fitted width (and the browser to lay it out)
      // before the print dialog captures the page.
      this.$nextTick(() => requestAnimationFrame(() => window.print()))
    },
  },
})
