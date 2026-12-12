// The reviewer's markup on the Gantt: highlight groups (named sets of activities; while one is on,
// everything else is dimmed), the chain trace saved as a group, and the free text boxes' store. The
// layer's drawing is GanttTextBoxes and the overlays; this is what changes the markup.
// `MarkupHost` is what these methods need from the chart.

import { defineComponent } from 'vue'
import type { Activity, Schedule } from '../../types/schedule'
import { MARK_COLORS, type MarkColor, type Markup, type TextBox, newMarkId, saveMarkup, toggleMember } from '../../utils/markup'
import { ROW_HEIGHT } from '../../utils/ganttLayout'
import { type Row } from '../../utils/ganttRows'

export interface MarkupHost {
  $refs: Record<string, unknown>
  actLookup: Map<number, Activity>
  data: Schedule
  dayWidth: number
  editingTextId: string | null
  hlColors: Map<string, MarkColor>
  isolatedIds: Set<number> | null
  labelColWidth: number
  markup: Markup
  newGroup: (label: string, codes: string[]) => void
  rangeStart: Date
  selectedActivity: Activity | null | undefined
  setMarkup: (m: Markup) => void
  showMarkup: boolean
  xToIso: (x: number) => string
}

export default defineComponent({
  methods: {
    hlClass(this: MarkupHost, row: Row): string | string[] {
      if (!this.hlColors.size) return ''
      if (row.type === 'wbs') return 'hl-dim'
      const c = this.hlColors.get(row.activity.task_code)
      return c ? ['hl', 'mk-' + c] : 'hl-dim'
    },
    newGroup(this: MarkupHost, label: string, codes: string[]) {
      // Teal first: rose sits too close to the critical red to lead.
      const color = MARK_COLORS[(this.markup.groups.length + 1) % MARK_COLORS.length]
      this.showMarkup = true
      this.setMarkup({ ...this.markup, groups: [...this.markup.groups, { id: newMarkId(), label, color, on: true, codes }] })
    },
    onHighlightPick(this: MarkupHost, e: Event) {
      const sel = e.target as HTMLSelectElement
      const a = this.selectedActivity
      if (a && sel.value === '__new') this.newGroup(`Highlight ${this.markup.groups.length + 1}`, [a.task_code])
      else if (a && sel.value) {
        this.setMarkup({ ...this.markup, groups: this.markup.groups.map(g => (g.id === sel.value ? toggleMember(g, a.task_code) : g)) })
      }
      sel.value = ''
    },
    saveTraceAsGroup(this: MarkupHost) {
      if (!this.isolatedIds) return
      const codes = [...this.isolatedIds].map(id => this.actLookup.get(id)?.task_code).filter((c): c is string => !!c)
      this.newGroup(`Chain ${this.markup.groups.length + 1}`, codes)
    },
    // ── Saved views ──────────────────────────────────────────────────────
    // ── Free text boxes ──────────────────────────────────────────────────
    addTextBox(this: MarkupHost) {
      const el = this.$refs.scrollEl as HTMLElement | undefined
      const x = (el ? el.scrollLeft + (el.clientWidth - this.labelColWidth) / 3 : 0)
      const y = (el ? el.scrollTop : 0) + 2 * ROW_HEIGHT
      const t: TextBox = { id: newMarkId(), at: this.xToIso(x), y, text: '', color: 'slate' }
      this.showMarkup = true
      this.setMarkup({ ...this.markup, texts: [...this.markup.texts, t] })
      this.editingTextId = t.id
    },
    xToIso(this: MarkupHost, x: number): string {
      return new Date(this.rangeStart.getTime() + (x / this.dayWidth) * 86400000).toISOString()
    },
    patchText(this: MarkupHost, id: string, patch: Partial<TextBox>) {
      this.setMarkup({ ...this.markup, texts: this.markup.texts.map(t => (t.id === id ? { ...t, ...patch } : t)) })
    },
    removeText(this: MarkupHost, id: string) {
      this.setMarkup({ ...this.markup, texts: this.markup.texts.filter(t => t.id !== id) })
    },
    setMarkup(this: MarkupHost, m: Markup) {
      // Adding a key date or period while the layer is hidden would look like nothing happened.
      const count = (x: Markup) => x.keyDates.length + x.periods.length
      if (count(m) > count(this.markup)) this.showMarkup = true
      this.markup = m
      saveMarkup(this.data.project.proj_short_name, m)
    },
  },
})
