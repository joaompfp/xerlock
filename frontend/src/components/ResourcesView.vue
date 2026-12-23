<template>
  <div class="resource-view" role="region" aria-label="Resource loading">
    <div v-if="model.unavailable === 'format'" class="resource-panel">
      <h2>Resources</h2><p>Resource loading is available for Primavera P6 XER exports.</p>
      <button type="button" class="btn-outline" :disabled="busy" @click="$emit('sample')">{{ busy ? 'Opening example…' : 'Open the resource example' }}</button>
    </div>
    <div v-else-if="model.unavailable === 'omitted'" class="resource-panel">
      <h2>Resources</h2><p>Resource tables were not kept in this browser. Load the original XER again.</p>
    </div>
    <div v-else-if="!model.resources.length" class="resource-panel">
      <h2>Resources</h2>
      <p v-if="model.unmatched">No assignments match an activity in this project ({{ model.unmatched }} unmatched rows).</p>
      <p v-else>No resource assignments were exported for this project.</p>
      <p v-if="model.partial" class="resource-warning">The export exceeds the table limit. These totals use the rows XERlock could read.</p>
      <button type="button" class="btn-outline" :disabled="busy" @click="$emit('sample')">{{ busy ? 'Opening example…' : 'Open the resource example' }}</button>
    </div>
    <template v-else>
      <section class="resource-panel" aria-labelledby="load-heading">
        <div class="resource-head">
          <h2 id="load-heading">Remaining load</h2>
          <div class="resource-controls">
            <label class="resource-select">Resource
              <select ref="resourceFilter" v-model="selection">
                <option v-if="hasHours" :value="null">All hourly resources</option>
                <option v-for="{ resource: r } in model.resources" :key="r.id" :value="r.id">{{ r.code }}: {{ r.name }}</option>
              </select>
            </label>
            <div class="period-toggle" role="group" aria-label="Time buckets">
              <button type="button" class="btn-outline" :aria-pressed="grain === 'month'" @click="grain = 'month'">Monthly</button>
              <button type="button" class="btn-outline" :aria-pressed="grain === 'week'" @click="grain = 'week'">Weekly</button>
            </div>
          </div>
        </div>
        <div v-if="peak" class="resource-peak">
          <span>Peak {{ grain }} · {{ periodLabel(peak, grain) }}</span>
          <strong>{{ amount(remainingTotal(peak)) }}</strong>
        </div>
        <p v-if="sourceRemaining != null" class="resource-caption">Remaining in the file for this selection: {{ amount(sourceRemaining) }}</p>
        <p v-if="model.partial" class="resource-warning">The export exceeds the table limit. These totals use the rows XERlock could read.</p>
        <p v-if="model.unmatched" class="resource-warning">{{ model.unmatched }} assignment rows do not match an activity in this project and are excluded.</p>
        <p v-if="model.invalidQuantities" class="resource-warning">{{ model.invalidQuantities }} quantity cells could not be read and are omitted from totals.</p>
        <p v-if="unphased.length" class="resource-warning">Without a usable working window: {{ unphased.join('; ') }}. These quantities stay in the catalogue totals.</p>
        <p v-if="loading.completedRemaining.count" class="resource-warning">{{ amount(loading.completedRemaining.quantity) }} remaining on completed activities. Kept in the catalogue totals and excluded from the histogram.</p>
        <p v-if="loading.rangeTooWide" class="resource-warning">The date range is too wide to plot. Choose a single resource or use monthly buckets.</p>
        <p v-else-if="!histogram.length">No remaining load in this selection.</p>
        <div v-else class="resource-histogram">
          <div class="resource-chart-column">
            <ResourceTimeChart :periods="histogram" :grain="grain" :unit="unit" :fills="fills"
              :inspected="inspected?.start ?? null" @inspect="inspectStart = $event" />
            <ul v-if="legend.length > 1" class="resource-key" aria-label="Resources plotted">
              <li v-for="r in legend" :key="r.id" :title="r.name"><i aria-hidden="true" :style="{ backgroundColor: fills.get(r.id) }"></i>{{ r.code }}</li>
            </ul>
          </div>
          <div v-if="inspected" class="resource-inspect">
            <label class="resource-select">Inspect period
              <select :value="inspected.start" @change="inspectPeriod">
                <option v-for="p in histogram" :key="p.start" :value="p.start">{{ periodLabel(p, grain) }}</option>
              </select>
            </label>
            <table class="resource-table resource-breakdown"  :aria-label="`Remaining load by resource for ${periodLabel(inspected, grain)}`">
              <thead><tr><th scope="col">Resource</th><th scope="col" class="qty">Remaining</th></tr></thead>
              <tbody>
                <tr v-for="entry in composition" :key="entry.resource.id">
                  <th scope="row" :title="entry.resource.name"><i aria-hidden="true" :style="{ backgroundColor: fills.get(entry.resource.id) }"></i>{{ entry.resource.code }}</th>
                  <td class="qty">{{ amount(entry.qty) }}</td>
                </tr>
                <tr v-if="!composition.length"><td colspan="2">No load this period.</td></tr>
              </tbody>
              <tfoot v-if="composition.length"><tr><th scope="row">Total</th><td class="qty">{{ amount(remainingTotal(inspected)) }}</td></tr></tfoot>
            </table>
          </div>
        </div>
        <p class="resource-caption">Uses dates stored in the XER. Quantities are spread evenly over working days on each activity calendar. The chart estimates demand; it does not show crew capacity.</p>
      </section>

      <section class="resource-panel" aria-labelledby="curve-heading">
        <h2 id="curve-heading">Resource S-curve</h2>
        <div v-if="curve.planned.length || curve.actual.length" class="resource-curve-values">
          <span><i class="series-plan" aria-hidden="true"></i>Planned <strong>{{ amount(curve.planned.at(-1)?.value) }}</strong></span>
          <span><i class="series-actual" aria-hidden="true"></i>Actual <strong>{{ amount(curve.actual.at(-1)?.value) }}</strong></span>
          <span v-if="loading.dataDay != null">Data date {{ formatDate(workDayLabel(loading.dataDay)) }}</span>
        </div>
        <ResourceTimeChart v-if="curve.planned.length || curve.actual.length" :periods="loading.periods" :grain="grain" :unit="unit"
          :curve="curve" :data-boundary="loading.dataDay == null ? null : loading.dataDay + 1" />
        <p v-else>No dated planned or actual quantities to plot.</p>
        <p class="resource-caption">Planned uses the dates in this file. Actual uses recorded regular and overtime quantities, spread over the actual work window.</p>
      </section>

      <ResourceCatalogue :resources="model.resources" :selection="selection" @select="selection = $event; focusFilter()" />
    </template>
  </div>
</template>

<script lang="ts">
import { defineComponent, type PropType } from 'vue'
import type { Schedule } from '../types/schedule'
import { formatDate } from '../utils/format'
import { formatQuantity, MEASURES, type ResourceData, type ResourceSummary } from '../utils/resources'
import { resourceLoading, cumulativeResourcePoints, workDayLabel, type Grain, type ResourceLoading, type ResourcePeriod } from '../utils/resourceLoading'
import { periodLabel, remainingTotal, resourceColor } from '../utils/resourceChart'
import ResourceTimeChart from './ResourceTimeChart.vue'
import ResourceCatalogue from './ResourceCatalogue.vue'

export default defineComponent({
  components: { ResourceTimeChart, ResourceCatalogue },
  props: { data: { type: Object as PropType<Schedule>, required: true }, model: { type: Object as PropType<ResourceData>, required: true }, busy: Boolean },
  emits: ['sample'],
  data() {
    const rows = this.model.resources
    const selection = rows.some(r => r.resource.hourly && r.assignments.length) ? null
      : rows.find(r => r.assignments.length)?.resource.id ?? (rows.some(r => r.resource.hourly) ? null : rows[0]?.resource.id ?? null)
    return { grain: 'month' as Grain, selection, inspectStart: null as number | null }
  },
  computed: {
    hasHours(): boolean { return this.model.resources.some(r => r.resource.hourly) },
    selected(): ResourceSummary[] {
      return this.model.resources.filter(r => this.selection === null ? r.resource.hourly : r.resource.id === this.selection)
    },
    unit(): string { return this.selection === null ? 'h' : this.selected[0]?.resource.unit ?? 'units' },
    fills(): Map<string, string> { return new Map(this.model.resources.map(({ resource: r }, i) => [r.id, resourceColor(i)])) },
    sourceRemaining(): number | null {
      let total: number | null = null
      for (const r of this.selected) if (r.total.remaining != null) total = (total ?? 0) + r.total.remaining
      return total
    },
    loading(): ResourceLoading {
      return resourceLoading(this.selected.flatMap(r => r.assignments), this.data.calendars, this.data.project.data_date, this.grain)
    },
    unphased(): string[] {
      return MEASURES.filter(k => this.loading.unphased[k].count).map(k => {
        const { count, quantity } = this.loading.unphased[k]
        return `${this.amount(quantity)} ${k} (${count} ${count === 1 ? 'assignment' : 'assignments'})`
      })
    },
    histogram(): ResourcePeriod[] {
      const periods = this.loading.periods
      let first = -1, last = -1
      periods.forEach((p, i) => {
        if ([...p.remaining.values()].some(n => n !== 0)) { if (first < 0) first = i; last = i }
      })
      return first < 0 ? [] : periods.slice(first, last + 1)
    },
    legend() {
      const plotted = new Set<string>()
      for (const p of this.histogram) for (const [id, qty] of p.remaining) if (qty !== 0) plotted.add(id)
      return this.selected.map(r => r.resource).filter(r => plotted.has(r.id))
    },
    peak(): ResourcePeriod | null {
      let max = 0, peak = null
      for (const p of this.histogram) {
        const total = remainingTotal(p)
        if (total > max) { peak = p; max = total }
      }
      return peak
    },
    inspected(): ResourcePeriod | null {
      return this.histogram.find(p => p.start === this.inspectStart) ?? this.peak ?? this.histogram[0] ?? null
    },
    composition() {
      const p = this.inspected
      return this.selected.map(({ resource }) => ({ resource, qty: p?.remaining.get(resource.id) ?? 0 }))
        .filter(row => row.qty !== 0).sort((a, b) => b.qty - a.qty)
    },
    curve() { return cumulativeResourcePoints(this.loading) },
  },
  watch: {
    grain() { this.inspectStart = null },
    selection() { this.inspectStart = null },
  },
  methods: {
    formatDate, workDayLabel, periodLabel, remainingTotal,
    amount(n: number | null | undefined): string { return n == null ? 'Unavailable' : `${formatQuantity(n)} ${this.unit}` },
    inspectPeriod(event: Event) { this.inspectStart = Number((event.target as HTMLSelectElement).value) },
    focusFilter() {
      const filter = this.$refs.resourceFilter as HTMLSelectElement | undefined
      filter?.focus()
    },
  },
})
</script>

<style src="../styles/resources.css"></style>
