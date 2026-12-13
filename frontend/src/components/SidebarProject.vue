<template>
  <div class="sb-project">
    <div class="sb-proj-name" :title="project.proj_short_name">{{ project.proj_short_name }}</div>
    <div class="sb-proj-meta">{{ project.total_activities }} activities &middot; {{ project.total_wbs }} WBS</div>
    <div v-if="project.data_date" class="sb-datadate">
      <i></i><span>DATA DATE</span><b>{{ formatDate(project.data_date) }}</b>
    </div>
    <!-- The headline figures, read once per file: they sit with the project, not
         in a strip above every view. -->
    <div class="sb-metrics">
      <!-- The longest path leads: it is what drives the finish. TF ≤ 0 is the
           health signal, with what inflates it in its tooltip. -->
      <div class="sb-metric sb-metric-wide" title="Activities on the longest path: the chain that drives the project finish"><b :class="project.total_longest_path > 0 ? 'is-crit' : ''">{{ project.total_longest_path }}</b><span>Longest path</span></div>
      <div class="sb-metric" :title="criticalTip"><b>{{ project.total_critical }}</b><span>TF ≤ 0</span></div>
      <div class="sb-metric"><b>{{ project.total_milestones }}</b><span>Milestones</span></div>
      <div class="sb-metric sb-metric-wide" v-if="project.total_negative_float > 0"><b class="is-crit">{{ project.total_negative_float }}</b><span>Neg. float</span></div>
      <div class="sb-metric sb-metric-pct" :title="`${completeCount} of ${activityCount} activities have status Complete. A count of activities, not weighted by duration; the Progress view's earned figure is weighted by duration.`">
        <b>{{ completeCount }}/{{ activityCount }}</b><span>Complete</span>
        <i class="tb-bar"><u :style="{ width: project.pct_complete + '%' }"></u></i>
      </div>
    </div>
    <div v-if="recalculated" class="sb-file-figures">These figures are the file's own, not the recalculation's.</div>
  </div>
</template>

<script lang="ts">
import { defineComponent, type PropType } from 'vue'
import { formatDate } from '../utils/format'
import type { ProjectSummary } from '../types/schedule'

/** The project card at the top of the sidebar: its name, data date and the headline figures,
 *  read once per file rather than in a strip above every view. */
export default defineComponent({
  name: 'SidebarProject',
  props: {
    project: { type: Object as PropType<ProjectSummary>, required: true },
    activityCount: { type: Number, required: true },
    /** Activities with status Complete (a count, not weighted by duration). */
    completeCount: { type: Number, required: true },
    /** The tooltip on the TF ≤ 0 figure: what inflates it. */
    criticalTip: { type: String, required: true },
    /** Recalculate mode is on: these headline figures are still the file's, and say so. */
    recalculated: { type: Boolean, default: false },
  },
  methods: { formatDate },
})
</script>

<style scoped>
.sb-file-figures { margin-top: 6px; font: var(--text-micro); color: var(--ink-soft); }
</style>
