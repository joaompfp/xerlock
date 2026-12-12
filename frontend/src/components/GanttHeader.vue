<template>
  <!-- Header + label column are positioned manually (top/left tracked from the @scroll
       handler) instead of using position:sticky — Chromium mis-renders sticky grid items
       whose own box exactly fills a narrow track once you scroll near the content's end. -->
  <div class="g-cell g-corner" :style="{ height: headerHeight + 'px', top: pg.top + 'px', left: pg.left + 'px', width: labelColWidth + 'px' }">
    <span class="g-corner-name">Activity</span>
    <span class="g-col-dur g-corner-col">Dur</span>
    <span class="g-col-date g-corner-col">Start</span>
    <span class="g-col-date g-corner-col">Finish</span>
    <span class="g-col-float g-corner-col">Float</span>
    <span v-if="showSlip" class="g-col-slip g-corner-col" title="Finish slippage against the compared schedule, in calendar days: + later, &minus; earlier">Slip</span>
  </div>
  <div class="g-cell g-timeline-header" :style="{ height: (headerHeight - 4) + 'px', top: pg.top + 'px', left: labelColWidth + 'px', width: totalWidth + 'px' }">
    <div class="g-header-band-row" :style="{ height: (headerHeight - 30) + 'px' }">
      <div
        v-for="t in bandTicks"
        :key="'b' + t.x"
        class="g-band-tick"
        :style="{ left: t.x + 'px', paddingLeft: t.pad + 'px', visibility: t.pad < 0 ? 'hidden' : undefined }"
      >{{ t.label }}</div>
      <!-- The data date labelled where the eye starts reading the timeline -->
      <span
        v-if="ddX !== null"
        class="g-dd-chip"
        :style="{ left: ddX + 'px' }"
        :title="'Data date: ' + formatDate(dataDate)"
      >{{ formatDateShort(dataDate) }} &middot; data date</span>
      <template v-if="markupShown">
        <div
          v-for="p in markupPeriods"
          :key="'mph' + p.id"
          class="g-mk-span"
          :class="'mk-' + p.color"
          :style="{ left: p.x + 'px', width: p.w + 'px' }"
          :title="p.title"
        ><span
          v-if="p.label && placed.get('p' + p.id)"
          :style="{ top: laneTop(placed.get('p' + p.id)!.lane) + 'px', left: (placed.get('p' + p.id)!.left - p.x) + 'px', maxWidth: placed.get('p' + p.id)!.maxWidth + 'px' }"
        >{{ p.label }}</span></div>
        <template v-for="k in markupKeyDates" :key="'mkh' + k.id">
          <span
            v-if="k.label && placed.get('k' + k.id)"
            class="g-mk-chip"
            :class="'mk-' + k.color"
            :style="{ top: laneTop(placed.get('k' + k.id)!.lane) + 'px', left: placed.get('k' + k.id)!.left + 'px', maxWidth: placed.get('k' + k.id)!.maxWidth + 'px' }"
            :title="k.title"
          >{{ k.label }}</span>
        </template>
      </template>
    </div>
    <div class="g-header-detail-row">
      <div
        v-for="t in detailTicks"
        :key="'d' + t.x"
        class="g-detail-tick"
        :class="{ weekend: t.weekend }"
        :style="{ left: t.x + 'px' }"
      >{{ t.label }}</div>
    </div>
  </div>
</template>

<script lang="ts">
import { defineComponent, type PropType } from 'vue'
import { formatDate, formatDateShort } from '../utils/format'

/** One tick of the header's band row or detail row, positioned in timeline pixels. */
interface Tick { x: number; label: string; weekend?: boolean }
/** A markup period or key date as the header draws it. */
interface MarkupSpan { id: string; x: number; w: number; color: string; label: string; title: string }
interface MarkupDate { id: string; x: number; color: string; label: string; title: string }
/** Where the lane layout put a label: its left edge, widest extent and lane. */
interface Placed { left: number; maxWidth: number; lane: number }

/** The Gantt's frozen header: the Activity corner with its column captions, and the timeline
 *  band, data-date chip, markup labels and day or week ticks. Both are positioned absolutely
 *  from the scroll offsets in `pg` (see GanttChart), and are two direct children of the grid,
 *  hence a component with two roots. */
export default defineComponent({
  name: 'GanttHeader',
  props: {
    pg: { type: Object as PropType<{ top: number; left: number }>, required: true },
    labelColWidth: { type: Number, required: true },
    totalWidth: { type: Number, required: true },
    headerHeight: { type: Number, required: true },
    showSlip: { type: Boolean, default: false },
    bandTicks: { type: Array as PropType<(Tick & { pad: number })[]>, required: true },
    detailTicks: { type: Array as PropType<Tick[]>, required: true },
    ddX: { type: Number as PropType<number | null>, default: null },
    dataDate: { type: String as PropType<string | null>, default: null },
    markupShown: { type: Boolean, default: false },
    markupPeriods: { type: Array as PropType<MarkupSpan[]>, default: () => [] },
    markupKeyDates: { type: Array as PropType<MarkupDate[]>, default: () => [] },
    placed: { type: Object as PropType<Map<string, Placed>>, required: true },
    laneTop: { type: Function as PropType<(lane: number) => number>, required: true },
  },
  methods: { formatDate, formatDateShort },
})
</script>

<style scoped>
.g-corner { position: absolute; z-index: 7; background: var(--panel-2); border-bottom: 1px solid var(--line); border-right: 2px solid var(--line); height: 56px; display: flex; align-items: flex-end; gap: 6px; padding: 0 8px 8px 8px; box-sizing: border-box; overflow: hidden; box-shadow: 2px 0 5px -3px rgba(28,25,23,0.18); }
.g-corner-name { flex: 1; min-width: 0; font: var(--text-micro); font-weight: 700; color: var(--gray-700); text-transform: uppercase; letter-spacing: 0.03em; }
.g-corner-col { font-weight: 700; text-transform: uppercase; letter-spacing: 0.03em; color: var(--gray-700) !important; }
.g-timeline-header { position: absolute; z-index: 6; background: var(--gray-100); border-bottom: 1px solid var(--gray-300); height: 52px; }
.g-header-band-row { position: relative; height: 26px; border-bottom: 1px solid var(--line-soft); }
.g-header-detail-row { position: relative; height: 30px; }
.g-band-tick { position: absolute; top: 0; height: 100%; padding-left: 6px; padding-top: 6px; font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.06em; color: var(--ink-2); border-left: 1px solid var(--line); white-space: nowrap; }
.g-dd-chip { position: absolute; top: 4px; transform: translateX(1px); background: var(--ms); color: var(--on-solid); font-family: var(--font-mono); font-size: 10px; font-weight: 600; padding: 1px 6px; border-radius: 3px; white-space: nowrap; z-index: 2; }
.g-detail-tick { position: absolute; top: 0; padding-top: 8px; padding-left: 4px; font: var(--text-micro); color: var(--gray-700); white-space: nowrap; border-left: 1px solid var(--gray-150); height: 100%; box-sizing: border-box; }
.g-detail-tick.weekend { color: var(--crit); font-weight: 700; }
.g-mk-chip { position: absolute; max-width: 160px; overflow: hidden; text-overflow: ellipsis; background: var(--panel); color: var(--mk); border: 1px solid var(--mk); font-size: 10px; font-weight: 600; padding: 0 5px; border-radius: 3px; white-space: nowrap; z-index: 3; }
.g-mk-span { position: absolute; bottom: 0; height: 100%; border-bottom: 3px solid var(--mk); box-sizing: border-box; overflow: hidden; z-index: 1; pointer-events: auto; }
.g-mk-span span { position: absolute; max-width: calc(100% - 6px); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 10px; font-weight: 600; color: var(--mk); }
</style>
