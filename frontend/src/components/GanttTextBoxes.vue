<template>
  <div
    v-for="t in placed"
    :key="'tx' + t.id"
    class="g-callout g-textbox"
    :class="'mk-' + t.color"
    :style="{ left: (labelColWidth + t.x) + 'px', top: (headerHeight + t.y) + 'px' }"
    title="Drag to move; double-click to edit"
    @mousedown.stop="onDragStart($event, t)"
    @dblclick.stop="$emit('update:editingId', t.id)"
  >
    <div class="g-callout-head">
      <button aria-label="Change colour" class="mk-swatch-sm" title="Change colour" @mousedown.stop @click.stop="$emit('patch', t.id, { color: nextColor(t.color) })"></button>
      <button aria-label="Remove" class="g-callout-x" title="Remove" @mousedown.stop @click.stop="$emit('remove', t.id)">&times;</button>
    </div>
    <textarea
      v-if="editingId === t.id"
      class="g-textbox-edit"
      :value="t.text"
      rows="3"
      maxlength="400"
      placeholder="Type a remark…"
      v-focus
      @mousedown.stop
      @blur="finish(t.id, ($event.target as HTMLTextAreaElement).value)"
      @keydown.ctrl.enter.prevent="($event.target as HTMLTextAreaElement).blur()"
    ></textarea>
    <div v-else class="g-callout-text">{{ t.text }}</div>
  </div>
</template>

<script lang="ts">
import { defineComponent, type PropType } from 'vue'
import { placedTextBoxes, type TextDrag } from '../utils/ganttOverlays'
import { nextColor, type TextBox } from '../utils/markup'
import type { ToX } from '../utils/ganttRows'
import { trackDrag } from '../utils/drag'
import { vFocus } from '../utils/directives'

/** The free remarks a reviewer pins on the chart: each sits at a moment on the timeline and a
 *  height. It owns what is local to them (the live position while one is dragged, ending the drag
 *  if the chart goes away mid-drag) and says what the reader did; the chart stores the result. */
export default defineComponent({
  name: 'GanttTextBoxes',
  directives: { focus: vFocus },
  props: {
    texts: { type: Array as PropType<TextBox[]>, required: true },
    /** Timeline pixels for an ISO date, or null when it is off the chart. */
    toX: { type: Function as PropType<ToX>, required: true },
    /** The ISO date a timeline pixel stands for: where a dropped box now belongs. */
    toIso: { type: Function as PropType<(x: number) => string>, required: true },
    labelColWidth: { type: Number, required: true },
    headerHeight: { type: Number, required: true },
    /** The box being typed in, if any. */
    editingId: { type: String as PropType<string | null>, default: null },
  },
  emits: {
    patch: (_id: string, _patch: Partial<TextBox>) => true,
    remove: (_id: string) => true,
    'update:editingId': (_id: string | null) => true,
  },
  data() {
    return { drag: null as TextDrag | null, stopDrag: null as (() => void) | null }
  },
  computed: {
    placed(): (TextBox & { x: number })[] {
      return placedTextBoxes(this.texts, this.toX, this.drag)
    },
  },
  beforeUnmount() {
    this.stopDrag?.()
  },
  methods: {
    nextColor,
    onDragStart(e: MouseEvent, t: TextBox & { x: number }) {
      if (e.button !== 0 || this.editingId === t.id) return
      e.preventDefault()
      this.drag = { id: t.id, x0: t.x, y0: t.y, x: t.x, y: t.y }
      const d = this.drag as TextDrag // read back through `this`: the reactive proxy, so each move redraws
      this.stopDrag?.()
      this.stopDrag = trackDrag(e, (dx, dy) => {
        d.x = d.x0 + dx
        d.y = Math.max(0, d.y0 + dy)
      }, () => {
        this.stopDrag = null
        if (d.x !== d.x0 || d.y !== d.y0) this.$emit('patch', d.id, { at: this.toIso(d.x), y: Math.round(d.y) })
        this.drag = null
      })
    },
    // Leaving a box empty removes it: an empty remark is a mis-click, not content.
    finish(id: string, text: string) {
      this.$emit('update:editingId', null)
      if (text.trim()) this.$emit('patch', id, { text: text.trim() })
      else this.$emit('remove', id)
    },
  },
})
</script>

<style scoped>
.g-textbox { border-left-color: var(--mk); min-width: 150px; }
.g-textbox .g-callout-head { justify-content: space-between; }
.mk-swatch-sm { width: 9px; height: 9px; border-radius: 50%; border: none; padding: 0; cursor: pointer; background: var(--mk); }
.g-textbox-edit { display: block; width: 200px; margin-top: 2px; resize: vertical; border: 1px solid var(--gray-300); border-radius: var(--radius-sm); font: var(--text-small); padding: 3px 5px; background: var(--white); color: var(--ink); cursor: text; user-select: text; }
</style>
