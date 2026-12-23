<template>
  <div ref="plot" class="resource-plot">
    <svg :width="width" :height="height" :viewBox="`0 0 ${width} ${height}`" role="img"
      :aria-label="curve ? 'Cumulative planned and actual quantities' : 'Stacked remaining load'">
      <text class="plot-axis" :x="left" y="13">{{ axisLabel || (curve ? unit : `${unit} / ${grain}`) }}</text>
      <g v-for="n in ticks" :key="n">
        <line :x1="left" :x2="right" :y1="y(n)" :y2="y(n)" :class="n === 0 ? 'plot-zero' : 'plot-grid'" />
        <text class="plot-axis" :x="left - 6" :y="y(n) + 4" text-anchor="end">{{ axisNumber(n) }}</text>
      </g>
      <text v-for="i in timeTicks" :key="i" class="plot-axis" :x="curve ? dayX(periods[i].start) : bandX(i) + band / 2"
        :y="height - 7" text-anchor="middle">{{ periodTick(periods[i].start, grain) }}</text>
      <template v-if="curve">
        <line v-if="dataBoundary != null && dataBoundary >= first && dataBoundary <= last" class="plot-data-date"
          :x1="dayX(dataBoundary)" :x2="dayX(dataBoundary)" :y1="top" :y2="bottom" />
        <path v-if="curve.planned.length" class="plot-plan" :d="line(curve.planned)" />
        <path v-if="curve.actual.length" class="plot-actual" :d="line(curve.actual)" />
      </template>
      <template v-else>
        <rect v-for="b in bars" :key="b.key" class="load-bar" :x="b.x" :width="barWidth" :y="b.y" :height="b.h" :fill="b.fill" />
        <line v-for="i in warningBands" :key="i" class="load-breach" :x1="bandX(i) + band * 0.1" :x2="bandX(i) + band * 0.9"
          :y1="top - 4" :y2="top - 4" />
        <!-- The labelled select below the chart exposes the same period selection to keyboard users. -->
        <rect v-for="(period, i) in periods" :key="period.start" class="load-hit"
          :class="{ inspected: period.start === inspected }" :x="bandX(i)" :width="band" :y="top" :height="bottom - top"
          @click="$emit('inspect', period.start)">
          <title>{{ periodLabel(period, grain) }}: {{ formatQuantity(remainingTotal(period)) }} {{ unit }}{{ flagged.has(period.start) ? ' · Over capacity' : '' }}</title>
        </rect>
      </template>
    </svg>
  </div>
</template>

<script lang="ts">
import { defineComponent, type PropType } from 'vue'
import type { Grain, ResourcePeriod, ResourcePoint } from '../utils/resourceLoading'
import { periodLabel, periodTick, remainingTotal } from '../utils/resourceChart'
import { formatQuantity } from '../utils/resources'

const resize = new WeakMap<object, ResizeObserver>()
const compact = new Intl.NumberFormat('en-GB', { notation: 'compact', maximumFractionDigits: 1 })
const PLOT_TOP = 25
const PLOT_LEFT = 49

export default defineComponent({
  props: {
    periods: { type: Array as PropType<ResourcePeriod[]>, required: true },
    grain: { type: String as PropType<Grain>, required: true },
    unit: { type: String, required: true },
    axisLabel: { type: String, default: '' },
    flagged: { type: Set as PropType<Set<number>>, default: () => new Set() },
    fills: { type: Map as PropType<Map<string, string>>, default: () => new Map() },
    inspected: { type: Number as PropType<number | null>, default: null },
    curve: { type: Object as PropType<{ planned: ResourcePoint[]; actual: ResourcePoint[] } | null>, default: null },
    dataBoundary: { type: Number as PropType<number | null>, default: null },
  },
  emits: { inspect: (_start: number) => true },
  data() { return { width: 720, top: PLOT_TOP, left: PLOT_LEFT } },
  mounted() {
    const observer = new ResizeObserver(entries => {
      const w = Math.floor(entries[0].contentRect.width)
      if (w > 0) this.width = w
    })
    observer.observe(this.$refs.plot as HTMLElement)
    resize.set(this, observer)
  },
  beforeUnmount() { resize.get(this)?.disconnect() },
  computed: {
    height(): number { return this.width < 480 ? 196 : 230 },
    right(): number { return this.width - 30 },
    bottom(): number { return this.height - 26 },
    first(): number { return this.periods[0]?.start ?? 0 },
    last(): number { return this.periods.at(-1)?.end ?? 1 },
    band(): number { return (this.right - this.left) / Math.max(1, this.periods.length) },
    barWidth(): number { return Math.min(this.band * 0.83, 84) },
    ticks(): number[] {
      let low = 0, high = 0
      if (this.curve) {
        for (const p of [...this.curve.actual, ...this.curve.planned]) { low = Math.min(low, p.value); high = Math.max(high, p.value) }
      } else for (const b of this.periods) {
        let positive = 0, negative = 0
        for (const qty of b.remaining.values()) {
          if (qty > 0) positive += qty
          else negative += qty
        }
        low = Math.min(low, negative)
        high = Math.max(high, positive)
      }
      const ideal = Math.max(0.01, (high - low) / 3)
      const base = 10 ** Math.floor(Math.log10(ideal))
      const step = ([1, 2, 5, 10].find(n => n * base >= ideal) ?? 10) * base
      const bottom = Math.floor(low / step), top = Math.max(bottom + 1, Math.ceil(high / step))
      return Array.from({ length: top - bottom + 1 }, (_, i) => (bottom + i) * step)
    },
    warningBands(): number[] { return this.periods.flatMap((p, i) => this.flagged.has(p.start) ? [i] : []) },
    timeTicks(): number[] {
      const count = this.periods.length
      const desired = Math.max(1, Math.floor((this.right - this.left) / (this.grain === 'week' ? 77 : 64)))
      const stride = Math.max(1, Math.ceil(count / desired))
      return this.periods.flatMap((_, i) => i % stride === 0 ? [i] : [])
    },
    bars(): { key: string; x: number; y: number; h: number; fill: string }[] {
      if (this.curve) return []
      return this.periods.flatMap((p, i) => {
        let positive = 0, negative = 0
        return [...p.remaining].filter(([, qty]) => qty !== 0).sort(([a], [b]) => a.localeCompare(b)).map(([id, qty]) => {
          const before = qty > 0 ? positive : negative
          if (qty > 0) positive += qty
          else negative += qty
          const from = this.y(before), to = this.y(before + qty)
          return { key: `${p.start}:${id}`, x: this.bandX(i) + (this.band - this.barWidth) / 2,
            y: Math.min(from, to), h: Math.abs(from - to), fill: this.fills.get(id) ?? 'var(--ink-3)' }
        })
      })
    },
  },
  methods: {
    formatQuantity, periodLabel, periodTick, remainingTotal,
    axisNumber(v: number): string { return Math.abs(v) >= 1000 ? compact.format(v) : formatQuantity(v) },
    bandX(i: number): number { return this.left + i * this.band },
    dayX(day: number): number { return this.left + (day - this.first) / (this.last - this.first) * (this.right - this.left) },
    y(qty: number): number {
      const min = this.ticks[0], max = this.ticks.at(-1)!
      return this.bottom - (qty - min) / (max - min) * (this.bottom - this.top)
    },
    line(points: ResourcePoint[]): string {
      return points.map((p, i) => `${i ? 'L' : 'M'}${this.dayX(p.day)},${this.y(p.value)}`).join(' ')
    },
  },
})
</script>

<style scoped>
.resource-plot { min-width: 0; }
.resource-plot svg { display: block; width: 100%; }
.plot-axis { fill: var(--ink-3); font: var(--text-small); }
.plot-grid { stroke: var(--line-soft); }
.plot-zero { stroke: var(--ink-3); }
.load-hit { cursor: pointer; fill: transparent; }
.load-breach { stroke: var(--crit); stroke-width: 3px; pointer-events: none; }
.load-hit:hover, .load-hit.inspected { fill: var(--accent); fill-opacity: 0.08; }
.plot-plan, .plot-actual { fill: none; stroke-width: 2.5px; }
.plot-plan { stroke: var(--ink-3); stroke-dasharray: 6 4; }
.plot-actual { stroke: var(--mk-teal); }
.plot-data-date { stroke: var(--ink-3); stroke-dasharray: 2 4; }
</style>
