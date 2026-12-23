<template>
  <div class="resource-inspect">
    <label class="resource-select">Inspect period
      <select :value="period.start" @change="choosePeriod">
        <option v-for="p in periods" :key="p.start" :value="p.start">{{ periodLabel(p, grain) }}{{ flagged.has(p.start) ? ' · Over capacity' : '' }}</option>
      </select>
    </label>
    <p v-if="workdays != null" class="resource-caption">{{ workdays }} reporting {{ workdays === 1 ? 'workday' : 'workdays' }}</p>
    <p v-if="peakDay" class="resource-caption">Peak day {{ date(peakDay.day) }}: <strong>{{ amount(peakDay.hours / hoursPerPerson) }}</strong></p>
    <table class="resource-table resource-breakdown" :aria-label="`Remaining load by resource for ${periodLabel(period, grain)}`">
      <thead><tr><th scope="col">Resource</th><th scope="col" class="qty">{{ workdays == null ? 'Remaining' : 'Average crew' }}</th></tr></thead>
      <tbody>
        <tr v-for="entry in composition" :key="entry.resource.id">
          <th scope="row" :title="entry.resource.name"><i aria-hidden="true" :style="{ backgroundColor: fills.get(entry.resource.id) }"></i>{{ entry.resource.code }}</th>
          <td class="qty">{{ amount(entry.qty) }}</td>
        </tr>
        <tr v-if="!composition.length"><td colspan="2">{{ workdays === 0 ? 'No reporting workdays. View Hours.' : 'No load this period.' }}</td></tr>
      </tbody>
      <tfoot v-if="composition.length"><tr><th scope="row">Total</th><td class="qty">{{ amount(remainingTotal(period)) }}</td></tr></tfoot>
    </table>
    <div v-if="capacity" class="resource-capacity-readout" role="region" aria-label="Daily capacity for inspected period">
      <p class="resource-caption">Each day, remaining demand is compared with the working hours on the resource's own calendar and the Max Units/Time rate in force. A period counts the days when any resource is over; the largest excess comes first. Units and the hours-per-person setting do not change this check.</p>
      <template v-if="capacity.worst">
        <p class="resource-breach"><strong>{{ capacity.daysOver }} {{ capacity.daysOver === 1 ? 'day' : 'days' }} over capacity</strong><br>
          {{ capacity.worst.resource.code }} · {{ date(capacity.worst.day) }}: {{ fmt(capacity.worst.excess) }} h above capacity<br>
          {{ fmt(capacity.worst.demand) }} h demand / {{ fmt(capacity.worst.capacity) }} h capacity ({{ capacity.worst.source }})</p>
        <p v-if="capacity.worst.zeroCause === 'calendar'" class="resource-warning">{{ capacity.worst.resource.code }} is scheduled on {{ date(capacity.worst.day) }}, a day its resource calendar has no working hours. Reschedule the work to a working day, or adjust that calendar.</p>
        <p v-else-if="capacity.worst.zeroCause === 'limit'" class="resource-warning">{{ capacity.worst.resource.code }} has a Max Units/Time limit of 0 on {{ date(capacity.worst.day) }}. Raise the limit or move the work.</p>
        <details v-if="capacity.breaches.length > 1" class="resource-breach-list">
          <summary>Overloads by day and resource</summary>
          <ul>
            <li v-for="b in capacity.breaches.slice(0, 30)" :key="`${b.day}:${b.resource.id}`">{{ date(b.day) }} · {{ b.resource.code }}: +{{ fmt(b.excess) }} h ({{ fmt(b.capacity) }} h capacity{{ zeroLabel(b) }})</li>
          </ul>
          <p v-if="capacity.breaches.length > 30" class="resource-caption">Largest 30 shown. Inspect a week or resource to narrow the results.</p>
        </details>
      </template>
      <p v-else-if="capacity.assessedDays" class="resource-caption">{{ capacity.unknown.length ? 'No daily overload found in assessed resources.' : 'No daily overload found.' }}</p>
      <p v-if="capacity.unknown.length" class="resource-caption">Capacity unknown on one or more days: {{ capacity.unknown.slice(0, 8).map(r => r.code).join(', ') }}<template v-if="capacity.unknown.length > 8"> and {{ capacity.unknown.length - 8 }} more</template>.</p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { formatDate } from '../utils/format'
import { workDayLabel } from '../utils/resourceCalendar'
import type { CapacityBreach, PeriodCapacity } from '../utils/resourceCapacity'
import { periodLabel, remainingTotal } from '../utils/resourceChart'
import type { Grain, ResourcePeriod } from '../utils/resourceLoading'
import { formatQuantity as fmt, type Resource } from '../utils/resources'

const props = defineProps<{
  period: ResourcePeriod
  periods: ResourcePeriod[]
  grain: Grain
  unit: string
  composition: { resource: Resource; qty: number }[]
  fills: Map<string, string>
  flagged: Set<number>
  workdays: number | null
  peakDay: { day: number; hours: number } | null
  hoursPerPerson: number
  capacity: PeriodCapacity | undefined
}>()
const emit = defineEmits<{ inspect: [day: number] }>()
const date = (day: number) => formatDate(workDayLabel(day))
const amount = (quantity: number) => `${fmt(quantity)} ${props.unit}`
const zeroLabel = (b: CapacityBreach) => b.zeroCause === 'calendar' ? ', no working time' : b.zeroCause === 'limit' ? ', zero limit' : ''
function choosePeriod(event: Event) { emit('inspect', Number((event.target as HTMLSelectElement).value)) }
</script>
