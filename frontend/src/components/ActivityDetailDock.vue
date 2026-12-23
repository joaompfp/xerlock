<template>
  <!-- The one activity panel, shared by Gantt, Critical Path, Health check and the Activity table: P6's layout, the
       activity's figures on one line and its Predecessors (left) and Successors (right) as two tables underneath.
       A row is a link in the network: click it to move to that activity and keep walking the programme.
       Per-host behaviour is props (visibleIds, showJump, withNotes) and the #actions slot. -->
  <Transition name="dock-slide">
    <section class="detail-dock" v-if="activity" aria-label="Activity details">
      <div class="dock-head">
        <span class="dock-code">{{ activity.task_code }}</span>
        <h3 class="dock-name">{{ activity.task_name }}</h3>
        <span v-if="activity.wbs_path" class="dock-wbs" :title="activity.wbs_path">{{ activity.wbs_path }}</span>
        <slot name="actions"></slot>
        <button v-if="showJump" class="btn-tiny-light" @click="$emit('jump', activity.task_id)">Show in Gantt <Icon name="external" :size="13" /></button>
        <button class="dock-close" @click="$emit('close')" title="Close" aria-label="Close">&times;</button>
      </div>

      <div class="dock-figures">
        <span class="dock-fig"><em>Duration</em>{{ formatHours(activity.duration_hrs, activity.calendar_hrs_per_day) }}</span>
        <span class="dock-fig" :class="floatTileClass(activity)"><em>Float</em><span :class="markClass(activity, 'tf')" :title="markTitle(activity, 'tf')">{{ formatFloat(activity.total_float_hrs, activity.calendar_hrs_per_day) }}</span></span>
        <span class="dock-fig"><em>Start</em><span :class="markClass(activity, 'es')" :title="markTitle(activity, 'es')">{{ formatDate(displayStart(activity)) }}</span></span>
        <span class="dock-fig"><em>Finish</em><span :class="markClass(activity, 'ef')" :title="markTitle(activity, 'ef')">{{ formatDate(displayEnd(activity)) }}</span></span>
        <span class="dock-fig"><em>Status</em><span class="stat-status" :class="'status-' + activity.status">{{ statusLabel(activity.status) }}</span></span>
        <span class="dock-fig"><em>{{ pctBasis }}</em>{{ activity.pct_complete }}%</span>
        <!-- An imposed date is often the single fact explaining an activity's float, so it is on the line, not in a tab. -->
        <span v-if="activity.cstr_type" class="dock-fig dock-flag"><em>Constraint</em>{{ cstrLabel(activity.cstr_type) }}<template v-if="activity.cstr_date"> · {{ formatDate(activity.cstr_date) }}</template><template v-if="activity.cstr_type2"> + {{ cstrLabel(activity.cstr_type2) }}<template v-if="activity.cstr_date2"> {{ formatDate(activity.cstr_date2) }}</template></template></span>
        <!-- Microsoft Project only: a deadline bounds the late finish without being a constraint; a manual task owes its dates to nobody. -->
        <span v-if="activity.deadline" class="dock-fig dock-flag" title="A deadline bounds the late finish; it is not a constraint"><em>Deadline</em>{{ formatDate(activity.deadline) }}</span>
        <span v-if="activity.manual" class="dock-fig dock-flag" title="Dates typed in, not placed by logic"><em>Task mode</em>Manually scheduled</span>
      </div>

      <p v-if="activity.recalc" class="recalc-note dock-recalc">
        <strong>Recalculated by XERlock, not P6</strong> — the dates and float here, this activity's and its neighbours' (marked <span class="recalc-val">like this</span>), and which links drive, are the recalculation's; actual dates are the file's; a link's own free float is not recalculated, so it is not shown.
        The file stored {{ formatDate(activity.recalc.stored.early_start) }} → {{ formatDate(activity.recalc.stored.early_end) }},
        float {{ formatFloat(activity.recalc.stored.total_float_hrs, activity.calendar_hrs_per_day) }}{{ activity.recalc.differs.length ? ' (differs)' : activity.recalc.differs_known ? ' (the same)' : ' (whether it differs is not known)' }}.
      </p>

      <div v-if="withNotes || assignments.length" class="dock-tabs" role="tablist" aria-label="Activity detail views">
        <button role="tab" :aria-selected="tab === 'logic' ? 'true' : 'false'" :class="{ on: tab === 'logic' }" @click="tab = 'logic'">Relationships</button>
        <button v-if="withNotes" role="tab" :aria-selected="tab === 'notes' ? 'true' : 'false'" :class="{ on: tab === 'notes' }" @click="tab = 'notes'">Notes<em v-if="annotations[activity.task_id]"> ●</em></button>
        <button v-if="assignments.length" type="button" role="tab" :aria-selected="tab === 'resources'"
          :class="{ on: tab === 'resources' }" @click="tab = 'resources'">Resources</button>
      </div>

      <div v-show="tab === 'logic'" class="dock-logic">
        <div v-for="side in sides" :key="side.key" class="dock-side">
          <h4 class="dock-side-title">{{ side.title }} <em>{{ side.items.length }}</em></h4>
          <div class="dock-scroll">
            <table class="dock-rel" :aria-label="side.title">
              <thead>
                <tr>
                  <th title="Driving relationship: the link that sets this activity's dates">Drv</th><th>Activity ID</th><th>Activity name</th><th>Type</th><th class="num">Lag</th>
                  <th class="num">Start</th><th class="num">Finish</th><th class="num">Float</th><th v-if="hasLinkFloat(side.items)" class="num" title="Relationship free float: working time between where this link puts the successor and where it is">Link FF</th>
                </tr>
              </thead>
              <tbody>
                <tr v-if="!side.items.length"><td :colspan="hasLinkFloat(side.items) ? 9 : 8" class="dock-none">None</td></tr>
                <tr v-for="p in side.items" :key="side.key + p.task_id" class="dock-row" tabindex="0" :title="'Go to ' + (p.activity ? p.activity.task_code : p.task_id)"
                    @click="$emit('select', p.task_id)" @keydown.enter.prevent="$emit('select', p.task_id)">
                  <td class="dock-drv" :title="p.driving ? 'Driving' : ''">{{ p.driving ? '●' : '' }}</td>
                  <td class="dock-id">{{ p.activity ? p.activity.task_code : '?' + p.task_id }}</td>
                  <td class="dock-nm">{{ p.activity ? p.activity.task_name : '' }}<span v-if="visibleIds && !visibleIds.has(p.task_id)" class="rel-hidden"> not shown</span></td>
                  <td class="dock-type">{{ relTypeLabel(p.type) }}</td>
                  <td class="num">{{ p.lag_hrs ? formatLag(p.lag_hrs, activity.calendar_hrs_per_day) : '' }}</td>
                  <template v-if="p.activity">
                    <td class="num"><span :class="markClass(p.activity, 'es')" :title="markTitle(p.activity, 'es')">{{ formatDate(displayStart(p.activity)) }}</span></td>
                    <td class="num"><span :class="markClass(p.activity, 'ef')" :title="markTitle(p.activity, 'ef')">{{ formatDate(displayEnd(p.activity)) }}</span></td>
                    <td class="num" :class="floatCellClass(p.activity)"><span :class="markClass(p.activity, 'tf')" :title="markTitle(p.activity, 'tf')">{{ formatFloat(p.activity.total_float_hrs, p.activity.calendar_hrs_per_day) }}</span></td>
                  </template>
                  <template v-else><td></td><td></td><td></td></template>
                  <td v-if="hasLinkFloat(side.items)" class="num">{{ p.free_float_hrs != null ? formatFloat(p.free_float_hrs, activity.calendar_hrs_per_day) : '' }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <ActivityResourceAssignments v-if="assignments.length && tab === 'resources'" :assignments="assignments" />

      <!-- Kept mounted (hidden, not removed) while the tables are shown, so a draft survives a look at the logic; it scrolls
           inside the fixed-height panel so its Save and Remove controls are always reachable. -->
      <div v-if="withNotes" v-show="tab === 'notes'" class="dock-notes">
        <AnnotationEditor
          :key="activity.task_id"
          :annotation="annotations[activity.task_id] || null"
          :activity="activity"
          :project-name="projectName"
          @save="patch => $emit('annotate', activity!.task_id, patch)"
          @remove="$emit('unannotate', activity.task_id)"
        />
      </div>
    </section>
  </Transition>
</template>

<script lang="ts">
import { defineComponent, inject, type PropType } from 'vue'
import { formatDate, formatHours, formatFloat, formatLag, statusLabel } from '../utils/format'
import { relTypeLabel, cstrLabel, displayStart, displayEnd } from '../utils/p6'
import { markClass, markTitle } from '../utils/recalcMode'
import AnnotationEditor from './AnnotationEditor.vue'
import ActivityResourceAssignments from './ActivityResourceAssignments.vue'
import { resourceAssignmentsKey, type ResourceAssignment } from '../utils/resources'
import Icon from './Icon.vue'
import type { Activity, Relationship } from '../types/schedule'
import type { Annotations } from '../utils/annotations'

/** A relationship with the activity at its other end, when that activity is known. */
type EnrichedRel = Relationship & { activity: Activity | undefined }

export default defineComponent({
  name: 'ActivityDetailDock',
  components: { AnnotationEditor, ActivityResourceAssignments, Icon },
  setup() { return { resourceAssignmentsFor: inject(resourceAssignmentsKey, () => []) } },
  props: {
    activity: { type: Object as PropType<Activity | null>, default: null },
    // task_id → activity, for enriching predecessor/successor entries
    lookup: { type: Map as PropType<Map<number, Activity>>, required: true },
    annotations: { type: Object as PropType<Annotations>, default: () => ({}) },
    // When set (Critical Path), rel entries absent from this set get a "not shown" badge
    visibleIds: { type: Set as PropType<Set<number> | null>, default: null },
    showJump: { type: Boolean, default: false },
    // A host that does not keep annotations has no Notes tab, so nothing typed there can be lost.
    withNotes: { type: Boolean, default: true },
    projectName: { type: String, default: '' },
  },
  emits: ['close', 'select', 'jump', 'annotate', 'unannotate'],
  data() {
    return { tab: 'logic' as 'logic' | 'notes' | 'resources' }
  },
  computed: {
    assignments(): ResourceAssignment[] {
      if (!this.activity) return []
      return this.resourceAssignmentsFor(this.activity.task_id)
    },
    // P6's percent-complete type: which progress measure the figure is.
    pctBasis(): string {
      const labels: Record<string, string> = { CP_Drtn: 'Duration % complete', CP_Units: 'Units % complete', CP_Phys: 'Physical % complete' }
      // pct_complete_type is absent from schedules cached by older versions.
      return labels[this.activity?.pct_complete_type ?? ''] || 'Complete'
    },
    enrich(): (rels: Relationship[] | undefined) => EnrichedRel[] {
      return rels => (rels || []).map(p => ({ ...p, activity: this.lookup.get(p.task_id) }))
    },
    sides(): { key: string; title: string; items: EnrichedRel[] }[] {
      const a = this.activity
      return [
        { key: 'preds', title: 'Predecessors', items: this.enrich(a?.predecessors) },
        { key: 'succs', title: 'Successors', items: this.enrich(a?.successors) },
      ]
    },
  },
  watch: {
    // Walking the network stays on the tables; a different activity does not open on someone else's notes tab.
    activity(next: Activity | null, prev: Activity | null) { if (!next || next.task_id !== prev?.task_id) this.tab = 'logic' },
  },
  methods: {
    formatDate, markClass, markTitle, formatHours, formatFloat, formatLag, statusLabel, relTypeLabel, cstrLabel, displayStart, displayEnd,
    /** The link-float column appears only when some link on that side has one (a recalculation does not carry it). */
    hasLinkFloat(items: EnrichedRel[]): boolean { return items.some(p => p.free_float_hrs != null) },
    // Same severity bands used everywhere else in the app.
    floatCellClass(a: Activity): string {
      if (a.total_float_hrs == null) return ''
      if (a.total_float_hrs <= 0) return 'fl-crit'
      if (a.total_float_hrs <= 80) return 'fl-near'
      return ''
    },
    floatTileClass(a: Activity): string {
      if (a.is_negative_float) return 'dock-neg'
      if (a.total_float_hrs === 0) return 'dock-crit'
      if (a.total_float_hrs != null && a.total_float_hrs <= 80) return 'dock-near'
      return ''
    },
  },
})
</script>

<style scoped>
.rel-hidden { color: var(--ink-3); font: var(--text-micro); font-style: italic; }
</style>
