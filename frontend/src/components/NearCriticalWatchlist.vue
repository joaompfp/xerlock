<template>
  <div v-if="activities.length > 0" class="insight-card">
    <h3>Near-critical watchlist</h3>
    <p class="subtitle">Activities with low float that could become critical.</p>
    <InfoTip v-if="recalculated"><p class="recalc-note">Float and end marked <span class="recalc-val">like this</span> are XERlock's recalculation, not the file's; hover for what the file stored.</p></InfoTip>
    <div class="table-scroll" tabindex="0" aria-label="Near-critical activities">
      <table class="data-table">
        <thead>
          <tr>
            <th>Code</th>
            <th>Activity</th>
            <th class="num">Float</th>
            <th class="num">Duration</th>
            <th class="num">End</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="act in activities" :key="act.task_id">
            <td class="code">{{ act.task_code }}</td>
            <td class="name-cell">{{ act.task_name }}</td>
            <td class="float-cell num-cell"><span :class="markClass(act, 'tf')" :title="markTitle(act, 'tf')">{{ formatFloat(act.total_float_hrs, act.calendar_hrs_per_day) }}</span></td>
            <td class="num-cell">{{ formatHours(act.duration_hrs, act.calendar_hrs_per_day) }}</td>
            <td class="num-cell"><span :class="markClass(act, 'ef')" :title="markTitle(act, 'ef')">{{ formatDate(displayEnd(act)) }}</span></td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>

<script lang="ts">
import { defineComponent, type PropType } from 'vue'
import type { Activity } from '../types/schedule'
import { formatDate, formatHours, formatFloat } from '../utils/format'
import { displayEnd } from '../utils/p6'
import { markClass, markTitle } from '../utils/recalcMode'
import InfoTip from './ui/InfoTip.vue'

/** The activities with little float that could become critical. In Recalculate mode its float and end
 *  are XERlock's, so each carries the mark and what the file stored, like the Activity table's. */
export default defineComponent({
  name: 'NearCriticalWatchlist',
  components: { InfoTip },
  props: { activities: { type: Array as PropType<Activity[]>, required: true } },
  computed: { recalculated(): boolean { return this.activities.some(a => !!a.recalc) } },
  methods: { markClass, markTitle, formatDate, formatHours, formatFloat, displayEnd },
})
</script>
