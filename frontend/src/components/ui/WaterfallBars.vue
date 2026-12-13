<template>
  <div class="wf" role="img" :aria-label="label">
    <div v-for="r in rows" :key="r.key" class="wf-row" :class="{ 'wf-total': r.total }">
      <span class="wf-label">{{ r.label }}</span>
      <span class="wf-track">
        <i class="wf-zero" :style="{ left: pos(0) + '%' }"></i>
        <i class="wf-bar" :class="r.value > 0 ? 'wf-up' : r.value < 0 ? 'wf-down' : 'wf-none'" :style="{ left: pos(Math.min(r.from, r.to)) + '%', width: Math.max(0.6, Math.abs(r.value) / span * 100) + '%' }"></i>
      </span>
      <span class="wf-val" :class="r.value > 0 ? 'wf-up-text' : ''">{{ r.value > 0 ? '+' : '' }}{{ round(r.value) }}{{ unit }}</span>
    </div>
  </div>
</template>

<script lang="ts">
import { defineComponent, type PropType } from 'vue'
import { waterfall } from '../../utils/microcharts'

/** Steps that add up to a total, as floating bars on one axis, each starting where the last ended. The bar widths
 *  are the numbers; the numbers are written beside them. Later is the failing colour, earlier the good one. */
export default defineComponent({
  name: 'WaterfallBars',
  props: {
    steps: { type: Array as PropType<{ key: string; label: string; value: number }[]>, required: true },
    totalLabel: { type: String, required: true },
    unit: { type: String, default: 'd' },
    /** The words for assistive technology: what the chart says. */
    label: { type: String, required: true },
  },
  computed: {
    w() { return waterfall(this.steps, this.totalLabel) },
    rows() { return this.w.rows },
    span(): number { return Math.max(1e-9, this.w.max - this.w.min) },
  },
  methods: {
    pos(x: number): number { return ((x - this.w.min) / this.span) * 100 },
    round(v: number): number { return Math.round(v * 10) / 10 },
  },
})
</script>

<style scoped>
/* The bars are colour: a printed or saved page must keep it. */
* { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.wf { display: grid; gap: 3px; margin: var(--space-2) 0 var(--space-3); max-width: 640px; }
.wf-row { display: grid; grid-template-columns: 150px 1fr 56px; align-items: center; gap: var(--space-3); font: var(--text-small); }
.wf-label { color: var(--ink-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.wf-total .wf-label { color: var(--ink); font-weight: 700; }
.wf-track { position: relative; height: 14px; background: var(--panel-2); border-radius: 2px; }
.wf-zero { position: absolute; top: -2px; bottom: -2px; width: 1px; background: var(--ink-3); }
.wf-bar { position: absolute; top: 2px; height: 10px; border-radius: 2px; }
.wf-up { background: var(--crit); }
.wf-down { background: var(--ok); }
.wf-none { background: var(--ink-3); }
.wf-total .wf-bar { top: 0; height: 14px; }
.wf-val { font-family: var(--font-mono); font-weight: 700; text-align: right; color: var(--ink-2); }
.wf-up-text { color: var(--crit); }
@media (max-width: 640px) { .wf-row { grid-template-columns: 100px 1fr 52px; } }
</style>
