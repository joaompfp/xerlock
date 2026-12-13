<template>
  <CollapsibleSection :open="open" @toggle="$emit('toggle')">
    <template #title>Relationship &amp; Lag Audit <em>({{ stats.leads.length + stats.bigLags.length }})</em></template>
    <template #hint>FS/SS/FF/SF mix, negative lags ("leads"), and lags{{ lagParam ? ' over ' + lagParam + ' working days' : '' }} — on links into incomplete work (DCMA 02–04)</template>
    <StackBar v-if="stats.total" class="rel-stack" :segs="mixSegs" :tick="90" tick-title="DCMA 04 target: 90% Finish-to-Start" :label="'Relationship mix: ' + stats.pctFs + '% Finish-to-Start; the DCMA 04 target is at least 90%'" />
    <div class="rel-mix">
      <div v-for="t in relTypeOrder" :key="t" class="rel-mix-item">
        <strong>{{ stats.counts[t] || 0 }}</strong>
        <span>{{ relTypeLabels[t] }} ({{ stats.total ? Math.round(100 * (stats.counts[t] || 0) / stats.total) : 0 }}%)</span>
      </div>
    </div>
    <p class="section-note" v-if="stats.total"><b>{{ stats.pctFs }}% Finish-to-Start</b> <span class="rel-target">(target &ge;90%, DCMA 04)</span></p>

    <h4 v-if="stats.leads.length">Negative lag ("leads") — {{ stats.leads.length }}</h4>
    <table v-if="stats.leads.length" class="health-table">
      <thead><tr><th>Predecessor</th><th class="num">Finish</th><th class="num">Dur</th><th>Type</th><th class="num">Lag</th><th>Successor</th><th class="num">Start</th><th class="num">Dur</th><th class="tg-th"></th></tr></thead>
      <tbody>
        <tr v-for="(r, i) in stats.leads" :key="'lead' + i" class="jump-row" title="Show details" @click="$emit('row', r.succ.task_id)">
          <td><span class="code">{{ codeOf(r.predId) }}</span><span class="tbl-name">{{ predOf(r.predId)?.task_name }}</span></td>
          <td class="num-cell">{{ predOf(r.predId) ? formatDate(displayEnd(predOf(r.predId)!)) : '—' }}</td>
          <td class="num-cell">{{ predOf(r.predId) ? formatHours(predOf(r.predId)!.duration_hrs, predOf(r.predId)!.calendar_hrs_per_day) : '—' }}</td>
          <td>{{ relTypeLabels[r.type] || r.type }}</td>
          <td class="num-cell lag-neg">{{ formatLag(r.lag, r.succ.calendar_hrs_per_day) }}</td>
          <td><span class="code">{{ r.succ.task_code }}</span><span class="tbl-name">{{ r.succ.task_name }}</span></td>
          <td class="num-cell">{{ formatDate(displayStart(r.succ)) }}</td>
          <td class="num-cell">{{ formatHours(r.succ.duration_hrs, r.succ.calendar_hrs_per_day) }}</td>
          <td class="tg-cell"><JumpButton @jump="$emit('jump', r.succ.task_id)" /></td>
        </tr>
      </tbody>
    </table>

    <h4 v-if="stats.oddLags.length">Elapsed &amp; percentage lags — {{ stats.oddLags.length }}</h4>
    <p v-if="stats.oddLags.length" class="section-note">An elapsed lag counts on the 24-hour clock, not the calendar; a percentage lag is a share of the predecessor's duration and moves when that duration changes. The lag column shows each as working hours.</p>
    <table v-if="stats.oddLags.length" class="health-table">
      <thead><tr><th>Predecessor</th><th>Type</th><th class="num">Lag</th><th>Kind</th><th>Successor</th><th class="num">Start</th><th class="tg-th"></th></tr></thead>
      <tbody>
        <tr v-for="(r, i) in stats.oddLags" :key="'odd' + i" class="jump-row" title="Show details" @click="$emit('row', r.succ.task_id)">
          <td><span class="code">{{ codeOf(r.predId) }}</span><span class="tbl-name">{{ predOf(r.predId)?.task_name }}</span></td>
          <td>{{ relTypeLabels[r.type] || r.type }}</td>
          <td class="num-cell">{{ formatLag(r.lag, r.succ.calendar_hrs_per_day) }}</td>
          <td><span class="issue-badge issue-warn">{{ r.pct != null ? r.pct + '% of predecessor' + (r.elapsed ? ', elapsed' : '') : 'Elapsed' }}</span></td>
          <td><span class="code">{{ r.succ.task_code }}</span><span class="tbl-name">{{ r.succ.task_name }}</span></td>
          <td class="num-cell">{{ formatDate(displayStart(r.succ)) }}</td>
          <td class="tg-cell"><JumpButton @jump="$emit('jump', r.succ.task_id)" /></td>
        </tr>
      </tbody>
    </table>

    <h4 v-if="stats.bigLags.length">Lags{{ lagParam ? ' over ' + lagParam + ' working days' : '' }} — {{ stats.bigLags.length }}</h4>
    <table v-if="stats.bigLags.length" class="health-table">
      <thead><tr><th>Predecessor</th><th class="num">Finish</th><th class="num">Dur</th><th>Type</th><th class="num">Lag</th><th>Successor</th><th class="num">Start</th><th class="num">Dur</th><th class="tg-th"></th></tr></thead>
      <tbody>
        <tr v-for="(r, i) in stats.bigLags" :key="'lag' + i" class="jump-row" title="Show details" @click="$emit('row', r.succ.task_id)">
          <td><span class="code">{{ codeOf(r.predId) }}</span><span class="tbl-name">{{ predOf(r.predId)?.task_name }}</span></td>
          <td class="num-cell">{{ predOf(r.predId) ? formatDate(displayEnd(predOf(r.predId)!)) : '—' }}</td>
          <td class="num-cell">{{ predOf(r.predId) ? formatHours(predOf(r.predId)!.duration_hrs, predOf(r.predId)!.calendar_hrs_per_day) : '—' }}</td>
          <td>{{ relTypeLabels[r.type] || r.type }}</td>
          <td class="num-cell ">{{ formatLag(r.lag, r.succ.calendar_hrs_per_day) }}</td>
          <td><span class="code">{{ r.succ.task_code }}</span><span class="tbl-name">{{ r.succ.task_name }}</span></td>
          <td class="num-cell">{{ formatDate(displayStart(r.succ)) }}</td>
          <td class="num-cell">{{ formatHours(r.succ.duration_hrs, r.succ.calendar_hrs_per_day) }}</td>
          <td class="tg-cell"><JumpButton @jump="$emit('jump', r.succ.task_id)" /></td>
        </tr>
      </tbody>
    </table>
  </CollapsibleSection>
</template>

<script lang="ts">
import JumpButton from './JumpButton.vue'
import { defineComponent, type PropType } from 'vue'
import type { Activity } from '../types/schedule'
import type { Checks } from '../utils/healthChecks'
import { REL_TYPE_LABELS, displayStart, displayEnd } from '../utils/p6'
import { formatDate, formatHours, formatLag } from '../utils/format'
import CollapsibleSection from './CollapsibleSection.vue'
import StackBar, { type StackSegment } from './ui/StackBar.vue'
import { segments } from '../utils/microcharts'
import { activityOf, codeOf, type ActivitiesById } from '../utils/activityLookup'

/** DCMA 02-04 on the relationships: the mix of FS, SS, FF and SF, the negative lags ("leads"), the lags
 *  over the limit, and the elapsed and percentage lags, each listed with both ends of the link. */
export default defineComponent({
  name: 'HealthRelationships',
  components: { JumpButton, CollapsibleSection, StackBar },
  props: {
    stats: { type: Object as PropType<Checks['relationshipStats']>, required: true },
    /** The "long lag" limit in working days, shown in the hint; 0 or null for none. */
    lagParam: { type: Number as PropType<number | null>, default: null },
    activitiesById: { type: Object as PropType<ActivitiesById>, required: true },
    open: { type: Boolean, default: false },
  },
  emits: {
    toggle: () => true,
    /** A row was clicked: show this activity's detail. */
    row: (_taskId: number) => true,
    jump: (_taskId: number) => true,
  },
  data() {
    return { relTypeLabels: REL_TYPE_LABELS, relTypeOrder: ['PR_FS', 'PR_SS', 'PR_FF', 'PR_SF'] }
  },
  computed: {
    /** The relationship mix as one bar: FS is what DCMA wants (fine), SS and FF are watched, SF is rare and suspect. */
    mixSegs(): StackSegment[] {
      const cls: Record<string, string> = { PR_FS: 'seg-ok', PR_SS: 'seg-near', PR_FF: 'seg-near', PR_SF: 'seg-crit' }
      return segments(this.relTypeOrder.map(t => ({ key: t, value: this.stats.counts[t] || 0 })))
        .map(s => ({ key: s.key, share: s.share, cls: cls[s.key], title: `${this.relTypeLabels[s.key]}: ${this.stats.counts[s.key]} (${Math.round(s.share)}%)` }))
    },
  },
  methods: {
    predOf(taskId: number): Activity | null { return activityOf(this.activitiesById, taskId) },
    codeOf(taskId: number): string { return codeOf(this.activitiesById, taskId) },
    formatDate, formatHours, formatLag, displayStart, displayEnd,
  },
})
</script>
