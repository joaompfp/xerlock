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
                <option v-if="people || hasHours" :value="null">{{ people ? 'All labour resources' : 'All hourly resources' }}</option>
                <option v-for="{ resource: r } in selectable" :key="r.id" :value="r.id">{{ r.code }}: {{ r.name }}</option>
              </select>
            </label>
            <div class="period-toggle" role="group" aria-label="Chart units">
              <button type="button" class="btn-outline" :aria-pressed="!people" @click="people = false">Hours</button>
              <button type="button" class="btn-outline" :aria-pressed="people" :disabled="!hasLabour" @click="people = true">People</button>
            </div>
            <label v-if="people" class="resource-select resource-shift">Hours per person per day
              <input v-model="shiftInput" type="number" min="0.5" max="24" step="any" :aria-invalid="!shiftIsValid">
            </label>
            <div class="period-toggle" role="group" aria-label="Time buckets">
              <button type="button" class="btn-outline" :aria-pressed="grain === 'month'" @click="grain = 'month'">Monthly</button>
              <button type="button" class="btn-outline" :aria-pressed="grain === 'week'" @click="grain = 'week'">Weekly</button>
            </div>
          </div>
        </div>
        <div v-if="peak" class="resource-peak">
          <span>Peak {{ grain }} · {{ periodLabel(peak, grain) }}</span>
          <strong>{{ amount(remainingTotal(peak), histogramUnit) }}</strong>
          <span v-if="!people && sourceRemaining != null && sourceRemaining >= remainingTotal(peak)">of {{ amount(sourceRemaining, unit) }} remaining</span>
        </div>
        <p v-if="sourceRemaining != null && (people || !peak || sourceRemaining < remainingTotal(peak))" class="resource-caption">Remaining in the file for this selection: {{ amount(sourceRemaining, unit) }}</p>
        <p v-if="people && !shiftIsValid" class="resource-warning">Enter 0.5 to 24 hours per person per day. Showing 8 until the input is valid.</p>
        <p v-if="people && crew?.omitted" class="resource-warning">Some periods have load and no reporting workdays. Switch to Hours to see those quantities.</p>
        <p v-if="model.partial" class="resource-warning">The export exceeds the table limit. These totals use the rows XERlock could read.</p>
        <p v-if="model.unmatched" class="resource-warning">{{ model.unmatched }} assignment rows do not match an activity in this project and are excluded.</p>
        <p v-if="model.invalidQuantities" class="resource-warning">{{ model.invalidQuantities }} quantity cells could not be read and are omitted from totals.</p>
        <p v-if="unphased.length" class="resource-warning">Without a usable working window: {{ unphased.join('; ') }}. These quantities stay in the catalogue totals.</p>
        <p v-if="loading.completedRemaining.count" class="resource-warning">{{ amount(loading.completedRemaining.quantity, unit) }} remaining on completed activities. Kept in the catalogue totals and excluded from the histogram.</p>
        <p v-if="loading.rangeTooWide" class="resource-warning">The date range is too wide to plot. Choose a single resource or use monthly buckets.</p>
        <p v-else-if="!histogram.length && !crew?.omitted">No remaining load in this selection.</p>
        <div v-else-if="histogram.length" class="resource-histogram">
          <div class="resource-chart-column">
            <ResourceTimeChart :periods="histogram" :grain="grain" :unit="histogramUnit" :fills="fills"
              :axis-label="people ? 'Average people per workday' : undefined" :flagged="flagged"
              :inspected="inspected?.start ?? null" @inspect="inspectStart = $event" />
            <ul v-if="legend.length > 1" class="resource-key" aria-label="Resources plotted">
              <li v-for="r in legend" :key="r.id" :title="r.name"><i aria-hidden="true" :style="{ backgroundColor: fills.get(r.id) }"></i>{{ r.code }}</li>
            </ul>
          </div>
          <ResourcePeriodInspector v-if="inspected" :period="inspected" :periods="histogram" :grain="grain"
            :unit="histogramUnit" :composition="composition" :fills="fills" :flagged="flagged"
            :workdays="crew?.workdays.get(inspected.start) ?? null" :peak-day="peakDays.get(inspected.start) ?? null"
            :hours-per-person="hoursPerPerson" :capacity="capacity.get(inspected.start)" @inspect="inspectStart = $event" />
        </div>
        <p v-if="flagged.size" class="resource-caption resource-chart-key"><span aria-hidden="true"></span> Marked periods include a day over capacity.</p>
        <p v-if="catalogueDaily == null && !loading.rangeTooWide" class="resource-warning">This file is too large for daily peaks and capacity checks.</p>
        <p v-if="model.capacityPartial" class="resource-warning">The rate table is incomplete. Only manual limits are used for capacity.</p>
        <p v-if="people && reportingCalendar" class="resource-caption">Average crew uses {{ reportingCalendar.name }} as the reporting calendar. Peak day shows the largest estimated daily crew in the period.</p>
        <p class="resource-caption">Uses dates stored in the XER. Demand is spread over activity workdays. Capacity is checked per day on the resource calendar and does not change with display units.</p>
        <ResourceCapacityEditor :targets="capacityTargets" :definitions="model.capacity" :overrides="overrides"
          :calendar-names="capacityCalendars" :selected-resource="selection" @limit="setLimit" />
      </section>

      <section class="resource-panel" aria-labelledby="curve-heading">
        <h2 id="curve-heading">Resource S-curve</h2>
        <div v-if="curve.planned.length || curve.actual.length" class="resource-curve-values">
          <span><i class="series-plan" aria-hidden="true"></i>Planned <strong>{{ amount(curve.planned.at(-1)?.value, curveUnit) }}</strong></span>
          <span><i class="series-actual" aria-hidden="true"></i>Actual <strong>{{ amount(curve.actual.at(-1)?.value, curveUnit) }}</strong></span>
          <span v-if="loading.dataDay != null">Data date {{ formatDate(workDayLabel(loading.dataDay)) }}</span>
        </div>
        <ResourceTimeChart v-if="curve.planned.length || curve.actual.length" :periods="loading.periods" :grain="grain" :unit="curveUnit"
          :curve="curve" :data-boundary="loading.dataDay == null ? null : loading.dataDay + 1" />
        <p v-else>No dated planned or actual quantities to plot.</p>
        <p class="resource-caption">Planned uses the dates in this file. Actual uses recorded regular and overtime quantities.
          <template v-if="people">A person-day is {{ hoursPerPerson }} hours of labour.</template></p>
      </section>

      <ResourceCatalogue :resources="model.resources" :selection="selection" @select="selectResource" />
    </template>
  </div>
</template>

<script lang="ts">
import { defineComponent, type PropType } from 'vue'
import type { Schedule } from '../types/schedule'
import { formatDate } from '../utils/format'
import { formatQuantity, isLabour, MEASURES, type ResourceData, type ResourceSummary } from '../utils/resources'
import { phaseResourceLoading, bucketResourceLoading, dailyRemainingDemand, cumulativeResourcePoints, type Grain, type ResourceLoading, type ResourcePeriod } from '../utils/resourceLoading'
import { workDayLabel, workingCalendar, type WorkingCalendar } from '../utils/resourceCalendar'
import { evaluateCapacity } from '../utils/resourceCapacity'
import { crewHistogram, personDayCurve, peakDemandByPeriod, shiftHours, validShiftHours, DEFAULT_SHIFT_HOURS } from '../utils/resourcePeople'
import { periodLabel, remainingTotal, resourceColor } from '../utils/resourceChart'
import ResourceTimeChart from './ResourceTimeChart.vue'
import ResourceCatalogue from './ResourceCatalogue.vue'
import ResourcePeriodInspector from './ResourcePeriodInspector.vue'
import ResourceCapacityEditor from './ResourceCapacityEditor.vue'

export default defineComponent({
  components: { ResourceTimeChart, ResourceCatalogue, ResourcePeriodInspector, ResourceCapacityEditor },
  props: { data: { type: Object as PropType<Schedule>, required: true }, model: { type: Object as PropType<ResourceData>, required: true }, busy: Boolean },
  emits: ['sample'],
  data() {
    const rows = this.model.resources
    const selection = rows.some(r => r.resource.hourly && r.assignments.length) ? null
      : rows.find(r => r.assignments.length)?.resource.id ?? (rows.some(r => r.resource.hourly) ? null : rows[0]?.resource.id ?? null)
    return { grain: 'month' as Grain, selection, inspectStart: null as number | null,
      people: false, shiftInput: DEFAULT_SHIFT_HOURS as number | string, overrides: new Map<string, number>() }
  },
  computed: {
    hasHours(): boolean { return this.model.resources.some(r => r.resource.hourly) },
    hasLabour(): boolean { return this.model.resources.some(r => isLabour(r.resource)) },
    selectable(): ResourceSummary[] { return this.people ? this.model.resources.filter(r => isLabour(r.resource)) : this.model.resources },
    selected(): ResourceSummary[] {
      return this.selectable.filter(r => this.selection === null ? r.resource.hourly : r.resource.id === this.selection)
    },
    unit(): string { return this.selection === null ? 'h' : this.selected[0]?.resource.unit ?? 'units' },
    histogramUnit(): string { return this.people ? 'people' : this.unit },
    curveUnit(): string { return this.people ? 'person-days' : this.unit },
    hoursPerPerson(): number { return shiftHours(this.shiftInput) },
    shiftIsValid(): boolean { return validShiftHours(Number(this.shiftInput)) },
    workCalendars() { return new Map(this.data.calendars.map(c => [c.clndr_id, workingCalendar(c)])) },
    reportingCalendar(): WorkingCalendar | null {
      const fallback = this.data.calendars.find(c => c.default_flag)?.clndr_id
      const candidates = [this.model.projectCalendarId, fallback,
        ...new Set(this.model.resources.filter(r => isLabour(r.resource)).flatMap(r => r.assignments.map(a => a.calendarId)))]
      for (const id of candidates) {
        const calendar = this.workCalendars.get(id ?? '')
        if (calendar?.hasWorkingTime) return calendar
      }
      return null
    },
    capacityTargets() {
      return this.selectable.filter(r => r.resource.hourly && r.assignments.some(a => (a.quantities.remaining ?? 0) > 0)).map(r => r.resource)
    },
    capacityCalendars() { return new Map([...this.workCalendars].filter(([, c]) => c.hasWorkingTime).map(([id, c]) => [id, c.name])) },
    fills(): Map<string, string> { return new Map(this.model.resources.map(({ resource: r }, i) => [r.id, resourceColor(i)])) },
    sourceRemaining(): number | null {
      let total: number | null = null
      for (const r of this.selected) if (r.total.remaining != null) total = (total ?? 0) + r.total.remaining
      return total
    },
    phased() { return phaseResourceLoading(this.selected.flatMap(r => r.assignments), this.data.calendars, this.data.project.data_date) },
    loading(): ResourceLoading { return bucketResourceLoading(this.phased, this.grain) },
    cataloguePhased() { return phaseResourceLoading(this.model.resources.flatMap(r => r.assignments), this.data.calendars, this.data.project.data_date) },
    catalogueDaily() { return dailyRemainingDemand(this.cataloguePhased) },
    capacity() {
      return this.catalogueDaily ? evaluateCapacity(this.catalogueDaily, this.model.resources.map(r => r.resource), this.model.capacity,
        this.data.calendars, this.overrides, this.grain, this.data.project.data_date) : new Map<number, never>()
    },
    flagged(): Set<number> { return new Set([...this.capacity].filter(([, p]) => p.daysOver).map(([start]) => start)) },
    peakDays() {
      if (!this.people || !this.catalogueDaily) return new Map<number, never>()
      const pools = new Set(this.selected.map(r => r.resource.id))
      return peakDemandByPeriod(this.catalogueDaily, this.grain, pools)
    },
    crew() { return this.people ? crewHistogram(this.rawHistogram, this.reportingCalendar, this.hoursPerPerson) : null },
    histogram(): ResourcePeriod[] { return this.crew?.periods ?? this.rawHistogram },
    unphased(): string[] {
      return MEASURES.filter(k => this.loading.unphased[k].count).map(k => {
        const { count, quantity } = this.loading.unphased[k]
        return `${this.amount(quantity, this.unit)} ${k} (${count} ${count === 1 ? 'assignment' : 'assignments'})`
      })
    },
    rawHistogram(): ResourcePeriod[] {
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
    curve() {
      const curve = cumulativeResourcePoints(this.loading)
      return this.people ? personDayCurve(curve, this.hoursPerPerson) : curve
    },
  },
  watch: {
    grain() { this.inspectStart = null },
    selection() { this.inspectStart = null },
    people(value: boolean) {
      this.inspectStart = null
      if (value && this.selection != null && !this.selectable.some(r => r.resource.id === this.selection)) this.selection = null
    },
  },
  methods: {
    formatDate, workDayLabel, periodLabel, remainingTotal,
    amount(n: number | null | undefined, unit: string): string { return n == null ? 'Unavailable' : `${formatQuantity(n)} ${unit}` },
    setLimit(id: string, value: number | null) {
      if (value == null) this.overrides.delete(id)
      else this.overrides.set(id, value)
    },
    selectResource(id: string) {
      if (this.people && !this.selectable.some(r => r.resource.id === id)) this.people = false
      this.selection = id
      const filter = this.$refs.resourceFilter as HTMLSelectElement | undefined
      filter?.focus()
    },
  },
})
</script>

<style src="../styles/resources.css"></style>