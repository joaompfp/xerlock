<template>
  <div class="compare-wrap">
    <div class="view-bar">
      <div class="strip-title">
        <span class="strip-sub">{{ current.project.proj_short_name }} vs "{{ baselineFilename }}"</span>
      </div>
      <button class="btn-tiny-light" @click="$emit('reset')">Compare a different file</button>
    </div>

    <!-- Headline verdict: the so-what before any table -->
    <!-- Activities are matched by code: when few codes match, the two files are not two
         versions of one programme, and every figure below would mislead. -->
    <div v-if="mismatched" class="cmp-mismatch">
      Only {{ matched.length }} of {{ Math.max(current.activities.length, baseline.activities.length) }} activity codes appear in both files:
      these look like different projects, so the comparison below says little.
    </div>

    <CompareVerdict
      v-if="finishDelta !== null"
      :finish-delta="finishDelta"
      :verdict-class="verdictClass"
      :chips="replanChips"
      :base-finish="baseline.project.latest_end"
      :cur-finish="current.project.latest_end"
      :base-data-date="baseline.project.data_date"
      :cur-data-date="current.project.data_date"
      :dd-advance="ddAdvance"
      :dates-moved="dateChanges.length"
      :duration-edits="durationChanges.length"
    />

    <CompareScorecard
      :matched="matched.length"
      :added="added.length"
      :removed="removed.length"
      :stability="stability"
      :stability-class="stabilityClass"
      :exec-index="execIndex"
      :bei-class="beiClass"
      :bei-title="beiTitle"
      :duration-edits="durationChanges.length"
      :float-erosion="floatErosion.length"
      :logic-edits="logicChanges.length"
      :link-totals="linkTotals"
    />

    <!-- DCMA 14, with the earlier file as the baseline. -->
    <CollapsibleSection class="compare-section" v-if="execIndex" :open="expanded.bei" @toggle="toggle('bei')">
      <template #title>Baseline Execution Index <em>({{ execIndex.bei.toFixed(2) }})</em></template>
      <template #hint>{{ execIndex.completed }} finished against {{ execIndex.planned }} the earlier file had finishing by the data date (DCMA 14: 0.95 or more)</template>
      <p class="stability-note">
        The earlier file stands in for the baseline, so this measures delivery against what that submission
        forecast, not against a contractual baseline. Level-of-effort and WBS summary activities are left out<span v-if="execIndex.absent">;
        {{ execIndex.absent }} not in the current file {{ execIndex.absent === 1 ? 'is' : 'are' }} counted as not done</span>.
      </p>
      <div v-if="execIndex.notDone.length === 0" class="empty-state">Everything the earlier file had due by the data date is complete.</div>
      <table v-else class="compare-table">
        <thead><tr><th>Code</th><th>Activity</th><th class="num">Earlier finish</th><th class="num">Now</th></tr></thead>
        <tbody>
          <tr v-for="a in execIndex.notDone.slice(0, 200)" :key="a.task_id" class="jump-row" title="Show in Gantt" @click="curByCode.get(a.task_code) && $emit('jump', curByCode.get(a.task_code)!.task_id)">
            <td class="code">{{ a.task_code }}</td>
            <td class="name-cell">{{ a.task_name }}</td>
            <td class="num-cell">{{ formatDate(a.act_end || a.early_end) }}</td>
            <td class="num-cell">{{ curByCode.get(a.task_code) ? (curByCode.get(a.task_code)!.status === 'TK_Active' ? 'in progress' : 'not started') : 'not in file' }}</td>
          </tr>
        </tbody>
      </table>
      <p v-if="execIndex.notDone.length > 200" class="stability-note">First 200 of {{ execIndex.notDone.length }} shown.</p>
    </CollapsibleSection>

    <!-- What drives the finish now, against the earlier file: the longest path with
         what changed on each activity, and what left it. Indicative, not forensic. -->
    <CollapsibleSection class="compare-section" v-if="drivers.path.length" :open="expanded.drivers" @toggle="toggle('drivers')">
      <template #title>What drives the finish <em>({{ drivers.path.length }})</em></template>
      <template #hint>The current longest path and what changed on it since the earlier file</template>
      <WaterfallBars v-if="finishWaterfall" :steps="finishWaterfall" total-label="Finish moved" :label="waterfallText" />
      <p class="drivers-summary">
        <template v-if="!finishWaterfall">On this path, duration edits add <b>{{ signed(drivers.durationEditDays) }}d</b> and activities new to the file <b>{{ drivers.addedDays }}d</b> of work; </template>
        {{ drivers.path.filter(p => p.joined || p.added).length }} activities joined the path and {{ drivers.left.length }} left it.
        A first reading of the finish move, not a forensic analysis: float, calendars and progress move it too, and what they move is left as "other" (edits and new work are working days on the path, the finish move is calendar days).
      </p>
      <p v-if="!driverRows.length && !showUnchanged" class="drivers-summary">Nothing on the longest path changed. <button class="btn-tiny-light" @click="showUnchanged = true">Show the path</button></p>
      <table v-else class="compare-table">
        <thead><tr><th>Code</th><th>Activity</th><th>What changed</th></tr></thead>
        <tbody>
          <tr v-for="p in driverRows.slice(0, rowLimit('drivers'))" :key="p.code" class="jump-row" title="Show in Gantt" @click="jumpTo(p.code)">
            <td class="code">{{ p.code }}</td>
            <td class="name-cell">{{ p.name }}</td>
            <td><div class="drv-tags">
              <span v-if="p.added" class="drv-tag drv-bad">new activity</span>
              <span v-else-if="p.joined" class="drv-tag">joined the path</span>
              <span v-if="p.durationDays" class="drv-tag" :class="{ 'drv-bad': p.durationDays > 0 }">duration {{ signed(p.durationDays) }}d</span>
              <span v-if="p.startDays" class="drv-tag">start {{ signed(p.startDays) }}d</span>
              <span v-if="p.logicEdited" class="drv-tag">logic edited</span>
              <span v-if="p.constraintChanged" class="drv-tag">constraint changed</span>
              <span v-if="!changed(p)" class="drv-none">unchanged</span>
            </div></td>
          </tr>
          <tr v-if="driverRows.length > rowLimit('drivers')" class="more-row"><td colspan="3"><button class="btn-tiny-light" @click.stop="showAllRows('drivers')">Show all {{ driverRows.length }}</button></td></tr>
          <tr v-if="unchangedOnPath && !showUnchanged" class="more-row"><td colspan="3"><button class="btn-tiny-light" @click.stop="showUnchanged = true">Show the {{ unchangedOnPath }} unchanged {{ unchangedOnPath === 1 ? 'activity' : 'activities' }} too</button></td></tr>
        </tbody>
      </table>
      <p v-if="drivers.left.length" class="drivers-left">
        Left the longest path:
        <span v-for="l in drivers.left.slice(0, 30)" :key="l.code" class="drv-left" :title="l.name">{{ l.code }}<template v-if="l.removed"> (removed)</template></span>
        <template v-if="drivers.left.length > 30">and {{ drivers.left.length - 30 }} more</template>
      </p>
    </CollapsibleSection>

    <div class="cmp-side-by-side">
    <!-- Milestone movement (dumbbells) -->
    <CollapsibleSection class="compare-section" v-if="milestoneMoves.length" :open="expanded.milestones" @toggle="toggle('milestones')">
      <template #title>Milestone Movement <em>({{ milestoneMoves.filter(m => m.delta !== 0).length }})</em></template>
      <template #hint>Earlier &rarr; current date per milestone — the exhibit that goes in front of the client</template>
      <div class="dumbbell-chart">
        <div v-for="m in milestoneMoves" :key="m.code" class="db-row jump-row" title="Show in Gantt" @click="$emit('jump', m.cur.task_id)">
          <span class="db-label"><span class="code">{{ m.code }}</span> {{ m.cur.task_name }}</span>
          <div class="db-track">
            <div v-if="m.delta !== 0" class="db-join" :class="m.delta > 0 ? 'db-slip' : 'db-gain'" :style="{ left: Math.min(m.baseX, m.curX) + '%', width: Math.abs(m.curX - m.baseX) + '%' }"></div>
            <span class="db-dot db-base" :style="{ left: m.baseX + '%' }" :title="'Earlier file: ' + formatDate(m.baseDate)"></span>
            <span class="db-dot db-cur" :class="m.delta > 0 ? 'db-slip' : m.delta < 0 ? 'db-gain' : 'db-hold'" :style="{ left: m.curX + '%' }" :title="'Current: ' + formatDate(m.curDate)"></span>
          </div>
          <span class="db-delta" :class="m.delta > 0 ? 'lag-neg' : m.delta < 0 ? 'lag-pos' : 'db-zero'">{{ m.delta > 0 ? '+' : '' }}{{ m.delta }}d</span>
        </div>
        <div class="db-axis">
          <span>{{ formatDate(msDomain.min) }}</span>
          <span class="db-axis-legend"><span class="db-dot db-base db-inline"></span> earlier &nbsp; <span class="db-dot db-cur db-slip db-inline"></span> current</span>
          <span>{{ formatDate(msDomain.max) }}</span>
        </div>
      </div>
    </CollapsibleSection>

    <!-- Slip tornado -->
    <CompareHalfStep :current="current" :baseline="baseline" />
    <CompareHalfStepSequence :current="current" />

    <CollapsibleSection class="compare-section" v-if="tornadoRows.length" :open="expanded.tornado" @toggle="toggle('tornado')">
      <template #title>Biggest Movers <em>({{ dateChanges.length }})</em></template>
      <template #hint>Finish-date change per activity — slips grow right, gains grow left</template>
      <div class="tornado">
        <div v-for="d in tornadoRows" :key="d.code" class="tor-row jump-row" title="Show in Gantt" @click="$emit('jump', d.cur.task_id)">
          <span class="tor-label"><span class="code">{{ d.code }}</span> {{ d.cur.task_name }}</span>
          <div class="tor-track">
            <div class="tor-half tor-left">
              <div v-if="d.deltaDays < 0" class="tor-bar tor-gain" :style="{ width: (100 * -d.deltaDays / tornadoMax) + '%' }"></div>
            </div>
            <div class="tor-half tor-right">
              <div v-if="d.deltaDays > 0" class="tor-bar tor-slip" :style="{ width: (100 * d.deltaDays / tornadoMax) + '%' }"></div>
            </div>
          </div>
          <span class="tor-delta" :class="d.deltaDays > 0 ? 'lag-neg' : 'lag-pos'">{{ d.deltaDays > 0 ? '+' : '' }}{{ d.deltaDays }}d</span>
        </div>
        <p v-if="dateChanges.length > tornadoRows.length" class="tor-note">Showing the {{ tornadoRows.length }} biggest of {{ dateChanges.length }} moved activities — the full list is in Date Changes below.</p>
      </div>
    </CollapsibleSection>
    </div>

    <!-- Slipped / pulled ahead -->
    <CollapsibleSection class="compare-section" :open="expanded.dates" @toggle="toggle('dates')">
      <template #title>Date Changes <em>({{ dateChanges.length }})</em></template>
      <template #hint>Activities whose finish date moved since the earlier file</template>
      <div v-if="dateChanges.length === 0" class="empty-state">No finish-date changes.</div>
      <CompareTable v-else :rows="dateChanges" @jump="id => $emit('jump', id)">
        <template #head><th class="num">Earlier Finish</th><th class="num">Current Finish</th><th class="num">Change</th></template>
        <template #cells="{ row: d }">
            <td class="num-cell">{{ formatDate(displayEnd(d.base)) }}</td>
            <td class="num-cell">{{ formatDate(displayEnd(d.cur)) }}</td>
            <td class="num-cell" :class="d.deltaDays > 0 ? 'lag-neg' : 'lag-pos'">{{ d.deltaDays > 0 ? '+' : '' }}{{ d.deltaDays }}d</td>
        </template>
      </CompareTable>
    </CollapsibleSection>

    <!-- Duration changes -->
    <CollapsibleSection class="compare-section" :open="expanded.durations" @toggle="toggle('durations')">
      <template #title>Duration Changes <em>({{ durationChanges.length }})</em></template>
      <template #hint>Activities whose original duration was edited since the earlier file</template>
      <div v-if="durationChanges.length === 0" class="empty-state">No duration changes.</div>
      <CompareTable v-else :rows="durationChanges" @jump="id => $emit('jump', id)">
        <template #head><th class="num">Earlier Dur</th><th class="num">Current Dur</th><th class="num">Change</th></template>
        <template #cells="{ row: d }">
            <td class="num-cell">{{ formatHours(d.base.duration_hrs, d.base.calendar_hrs_per_day) }}</td>
            <td class="num-cell">{{ formatHours(d.cur.duration_hrs, d.cur.calendar_hrs_per_day) }}</td>
            <td class="num-cell" :class="d.deltaDays > 0 ? 'lag-neg' : 'lag-pos'">{{ d.deltaDays > 0 ? '+' : '' }}{{ d.deltaDays }}d</td>
        </template>
      </CompareTable>
    </CollapsibleSection>

    <!-- Actual dates rewritten -->
    <CollapsibleSection class="compare-section" :open="expanded.actuals" @toggle="toggle('actuals')">
      <template #title>Actual Dates Changed <em>({{ actualChanges.length }})</em></template>
      <template #hint>Actuals reported in the earlier file that moved or disappeared — recorded history should not change between updates</template>
      <div v-if="actualChanges.length === 0" class="empty-state">✓ Every actual date in the earlier file is unchanged.</div>
      <table v-else class="compare-table">
        <thead><tr><th>Code</th><th>Activity</th><th>Field</th><th class="num">Earlier</th><th class="num">Current</th></tr></thead>
        <tbody>
          <template v-for="d in actualChanges" :key="d.code">
            <tr v-for="c in d.changes" :key="d.code + c.label" class="jump-row" title="Show in Gantt" @click="$emit('jump', d.cur.task_id)">
              <td class="code">{{ d.code }}</td>
              <td class="name-cell">{{ d.cur.task_name }}</td>
              <td>{{ c.label }}</td>
              <td class="num-cell">{{ formatDate(c.was) }}</td>
              <td class="num-cell lag-neg">{{ c.now ? formatDate(c.now) : 'Removed' }}</td>
            </tr>
          </template>
        </tbody>
      </table>
    </CollapsibleSection>

    <!-- Constraint changes -->
    <CollapsibleSection class="compare-section" :open="expanded.constraints" @toggle="toggle('constraints')">
      <template #title>Constraint Changes <em>({{ constraintChanges.length }})</em></template>
      <template #hint>Imposed dates added, removed or moved — they change what drives the dates without touching the logic</template>
      <div v-if="constraintChanges.length === 0" class="empty-state">✓ No constraint changed.</div>
      <CompareTable v-else :rows="constraintChanges" @jump="id => $emit('jump', id)">
        <template #head><th>Earlier</th><th>Current</th></template>
        <template #cells="{ row: d }">
            <td>{{ d.base.cstr_type ? cstrLabel(d.base.cstr_type) + ' ' + formatDate(d.base.cstr_date) : '—' }}</td>
            <td>{{ d.cur.cstr_type ? cstrLabel(d.cur.cstr_type) + ' ' + formatDate(d.cur.cstr_date) : '—' }}</td>
        </template>
      </CompareTable>
    </CollapsibleSection>

    <!-- Float erosion -->
    <CollapsibleSection class="compare-section" :open="expanded.float" @toggle="toggle('float')">
      <template #title>Float Erosion <em>({{ floatErosion.length }})</em></template>
      <template #hint>Activities whose total float fell by one working day or more since the earlier file</template>
      <div v-if="floatErosion.length === 0" class="empty-state">No float erosion.</div>
      <CompareTable v-else :rows="floatErosion" @jump="id => $emit('jump', id)">
        <template #head><th class="num">Earlier Float</th><th class="num">Current Float</th><th class="num">Change</th></template>
        <template #cells="{ row: d }">
            <td class="num-cell">{{ formatFloat(d.base.total_float_hrs, d.base.calendar_hrs_per_day) }}</td>
            <td class="num-cell" :class="d.cur.is_negative_float ? 'lag-neg' : ''">{{ formatFloat(d.cur.total_float_hrs, d.cur.calendar_hrs_per_day) }}</td>
            <td class="num-cell lag-neg">{{ formatFloat(d.delta, d.cur.calendar_hrs_per_day) }}</td>
        </template>
      </CompareTable>
    </CollapsibleSection>

    <!-- Critical path changes -->
    <CollapsibleSection class="compare-section" :open="expanded.critical" @toggle="toggle('critical')">
      <template #title>Critical Path Changes <em>({{ criticalEntered.length + criticalLeft.length }})</em></template>
      <template #hint>Activities that entered or left the critical set (TF&le;0)</template>
      <div v-if="criticalEntered.length === 0 && criticalLeft.length === 0" class="empty-state">No change in the critical set.</div>
      <template v-else>
        <h4 v-if="criticalEntered.length">Newly critical ({{ criticalEntered.length }})</h4>
        <CompareTable v-if="criticalEntered.length" :rows="criticalEntered" @jump="id => $emit('jump', id)">
          <template #head><th class="num">Current Float</th></template>
          <template #cells="{ row: d }">
              <td class="num-cell lag-neg">{{ formatFloat(d.cur.total_float_hrs, d.cur.calendar_hrs_per_day) }}</td>
          </template>
        </CompareTable>
        <h4 v-if="criticalLeft.length">Dropped from critical ({{ criticalLeft.length }})</h4>
        <CompareTable v-if="criticalLeft.length" :rows="criticalLeft" @jump="id => $emit('jump', id)">
          <template #head><th class="num">Current Float</th></template>
          <template #cells="{ row: d }">
              <td class="num-cell">{{ formatFloat(d.cur.total_float_hrs, d.cur.calendar_hrs_per_day) }}</td>
          </template>
        </CompareTable>
      </template>
    </CollapsibleSection>

    <!-- Logic changes -->
    <CollapsibleSection class="compare-section" :open="expanded.logic" @toggle="toggle('logic')">
      <template #title>Logic Changes <em>({{ logicChanges.length }})</em></template>
      <template #hint>Activities with added or removed predecessor links since the earlier file</template>
      <div v-if="logicChanges.length === 0" class="empty-state">No logic changes.</div>
      <CompareTable v-else :rows="logicChanges" @jump="id => $emit('jump', id)">
        <template #head><th>Added links</th><th>Removed links</th></template>
        <template #cells="{ row: d }">
            <td class="links-cell added">{{ d.added.join(', ') || '—' }}</td>
            <td class="links-cell removed">{{ d.removed.join(', ') || '—' }}</td>
        </template>
      </CompareTable>
    </CollapsibleSection>

    <!-- Added / removed activities -->
    <CollapsibleSection class="compare-section" :open="expanded.addrem" @toggle="toggle('addrem')">
      <template #title>Added / Removed Activities <em>({{ added.length + removed.length }})</em></template>
      <template #hint>Activities present in only one of the two files</template>
      <div v-if="added.length === 0 && removed.length === 0" class="empty-state">No activities added or removed.</div>
      <template v-else>
        <h4 v-if="added.length">Added ({{ added.length }})</h4>
        <table v-if="added.length" class="compare-table">
          <thead><tr><th>Code</th><th>Activity</th><th class="num">Start</th><th class="num">Finish</th></tr></thead>
          <tbody>
            <tr v-for="a in added" :key="a.task_id" class="jump-row" title="Show in Gantt" @click="$emit('jump', a.task_id)">
              <td class="code">{{ a.task_code }}</td>
              <td class="name-cell">{{ a.task_name }}</td>
              <td class="num-cell">{{ formatDate(displayStart(a)) }}</td>
              <td class="num-cell">{{ formatDate(displayEnd(a)) }}</td>
            </tr>
          </tbody>
        </table>
        <h4 v-if="removed.length">Removed ({{ removed.length }})</h4>
        <table v-if="removed.length" class="compare-table">
          <thead><tr><th>Code</th><th>Activity</th><th class="num">Start</th><th class="num">Finish</th></tr></thead>
          <tbody>
            <tr v-for="a in removed" :key="a.task_id">
              <td class="code">{{ a.task_code }}</td>
              <td class="name-cell">{{ a.task_name }}</td>
              <td class="num-cell">{{ formatDate(displayStart(a)) }}</td>
              <td class="num-cell">{{ formatDate(displayEnd(a)) }}</td>
            </tr>
          </tbody>
        </table>
      </template>
    </CollapsibleSection>
  </div>
</template>

<script lang="ts">
import { defineComponent, type PropType } from 'vue'
import rowLimitMixin from '../mixins/rowLimit'
import CollapsibleSection from './CollapsibleSection.vue'
import CompareTable from './CompareTable.vue'
import CompareVerdict from './CompareVerdict.vue'
import CompareScorecard from './CompareScorecard.vue'
import CompareHalfStep from './CompareHalfStep.vue'
import CompareHalfStepSequence from './CompareHalfStepSequence.vue'
import { formatDate, formatFloat, formatHours } from '../utils/format'
import { cstrLabel, displayStart, displayEnd } from '../utils/p6'
import { actualDateChanges, baselineExecutionIndex, constraintChanges, finishVerdict, finishDrivers, longestPathStability, type ActualChange, type ExecutionIndex, type FinishDrivers, type PathChange, type FinishVerdict, type MatchedPair, type Stability } from '../utils/compareChecks'
import {
  biggestMovers, criticalEntered, criticalLeft, dateChanges, durationChanges, floatErosion, linkTotals, logicChanges,
  matchByCode, milestoneDomain, milestoneMoves, msBetween,
  type Delta, type LogicChange, type Matching, type MilestoneMove,
} from '../utils/compareChanges'
import type { Activity, Schedule } from '../types/schedule'
import WaterfallBars from './ui/WaterfallBars.vue'

type SectionKey = 'drivers' | 'milestones' | 'tornado' | 'dates' | 'durations' | 'actuals' | 'constraints' | 'float' | 'critical' | 'logic' | 'addrem' | 'bei'
export default defineComponent({
  name: 'CompareView',
  components: { CollapsibleSection, CompareTable, CompareVerdict, CompareScorecard, CompareHalfStep, CompareHalfStepSequence, WaterfallBars },
  mixins: [rowLimitMixin],
  props: {
    // Either side may be a snapshot saved by an older version; see types/schedule.ts.
    current: { type: Object as PropType<Schedule>, required: true },
    baseline: { type: Object as PropType<Schedule>, required: true },
    baselineFilename: { type: String, default: '' },
  },
  emits: ['jump', 'reset'],
  data() {
    return {
      showUnchanged: false,
      expanded: { drivers: true, milestones: true, tornado: true, dates: false, durations: true, actuals: true, constraints: true, float: true, critical: true, logic: false, addrem: false, bei: true } as Record<SectionKey, boolean>,
    }
  },
  computed: {
    curByCode(): Map<string, Activity> {
      const m = new Map<string, Activity>()
      for (const a of this.current.activities) m.set(a.task_code, a)
      return m
    },
    // The lists below are utils/compareChanges (pure, tested); the view draws them.
    matching(): Matching {
      return matchByCode(this.current.activities, this.baseline.activities)
    },
    matched(): MatchedPair[] { return this.matching.matched },
    added(): Activity[] { return this.matching.added },
    removed(): Activity[] { return this.matching.removed },
    dateChanges(): Delta[] { return dateChanges(this.matched) },
    /** The finish move split into what the longest path's own edits explain and what they do not: duration edits and new
     *  work on the path (working days), and the rest, which is float, calendars, progress and the difference of units. */
    finishWaterfall(): { key: string; label: string; value: number }[] | null {
      if (this.finishDelta === null) return null
      const edits = this.drivers.durationEditDays, added = this.drivers.addedDays
      return [
        { key: 'edits', label: 'Duration edits', value: edits },
        { key: 'added', label: 'New activities', value: added },
        { key: 'other', label: 'Other', value: Math.round((this.finishDelta - edits - added) * 10) / 10 },
      ]
    },
    waterfallText(): string {
      const w = this.finishWaterfall
      return w ? `The finish moved ${this.finishDelta} days: ` + w.map(s => `${s.label} ${s.value}`).join(', ') : ''
    },
    finishDelta(): number | null {
      const c = this.current.project.latest_end
      const b = this.baseline.project.latest_end
      if (!c || !b) return null
      return Math.round(msBetween(c, b) / 86400000)
    },
    ddAdvance(): number | null {
      const c = this.current.project.data_date
      const b = this.baseline.project.data_date
      if (!c || !b) return null
      return Math.round(msBetween(c, b) / 86400000)
    },
    milestoneMoves(): MilestoneMove[] { return milestoneMoves(this.matched) },
    msDomain(): { min: string | null; max: string | null } { return milestoneDomain(this.matched) },
    movers(): { rows: Delta[]; max: number } { return biggestMovers(this.dateChanges) },
    tornadoRows(): Delta[] { return this.movers.rows },
    tornadoMax(): number { return this.movers.max },
    durationChanges(): Delta[] { return durationChanges(this.matched) },
    actualChanges(): (MatchedPair & { changes: ActualChange[] })[] {
      return actualDateChanges(this.matched)
    },
    constraintChanges(): MatchedPair[] {
      return constraintChanges(this.matched)
    },
    floatErosion(): (MatchedPair & { delta: number })[] { return floatErosion(this.matched) },
    criticalEntered(): MatchedPair[] { return criticalEntered(this.matched) },
    criticalLeft(): MatchedPair[] { return criticalLeft(this.matched) },
    logicChanges(): LogicChange[] { return logicChanges(this.matched, this.current.activities, this.baseline.activities) },
    linkTotals(): { added: number; removed: number } { return linkTotals(this.logicChanges) },
    // Under a fifth of the larger file's codes in common.
    mismatched(): boolean {
      const n = Math.max(this.current.activities.length, this.baseline.activities.length)
      return n > 0 && this.matched.length < 0.2 * n
    },
    verdict(): FinishVerdict {
      return finishVerdict(this.finishDelta ?? 0, this.stability, this.ddAdvance)
    },
    replanChips(): string[] {
      return this.verdict.chips
    },
    verdictClass(): string {
      return this.verdict.cls
    },
    stabilityClass(): string {
      if (!this.stability.baseCount) return ''
      return this.stability.pct < 50 ? 'fail' : this.stability.pct < 90 ? 'warn' : 'pass'
    },
    drivers(): FinishDrivers {
      return finishDrivers(this.baseline, this.current)
    },
    // The changed activities on the path first-class; the unchanged ones on request.
    driverRows(): PathChange[] {
      return this.showUnchanged ? this.drivers.path : this.drivers.path.filter(this.changed)
    },
    unchangedOnPath(): number {
      return this.drivers.path.filter(p => !this.changed(p)).length
    },
    stability(): Stability {
      return longestPathStability(this.baseline, this.current)
    },
    execIndex(): ExecutionIndex | null {
      return baselineExecutionIndex(this.baseline, this.current)
    },
    beiClass(): string {
      const e = this.execIndex
      return !e ? '' : e.bei >= 0.95 ? 'pass' : e.bei >= 0.8 ? 'warn' : 'fail'
    },
    beiTitle(): string {
      const e = this.execIndex
      return e ? `Baseline Execution Index (DCMA 14): ${e.completed} activities finished (early finishes included) against ${e.planned} the earlier file had finishing by the current data date. The earlier file stands in for the baseline.` : ''
    },
  },
  methods: {
    changed(p: PathChange): boolean {
      return p.added || p.joined || !!p.durationDays || !!p.startDays || p.logicEdited || p.constraintChanged
    },
    signed(n: number): string {
      return (n > 0 ? '+' : '') + n
    },
    jumpTo(code: string) {
      const a = this.current.activities.find(x => x.task_code === code)
      if (a) this.$emit('jump', a.task_id)
    },
    formatDate,
    formatFloat,
    formatHours,
    cstrLabel,
    displayStart,
    displayEnd,
    toggle(key: SectionKey) {
      this.expanded[key] = !this.expanded[key]
    },
  },
})
</script>

<style scoped>
.compare-wrap { display: flex; flex-direction: column; background: var(--white); border: 1px solid var(--gray-300); border-radius: var(--radius-md); overflow: hidden; }


.compare-section { border-bottom: 1px solid var(--gray-300); }
.compare-section:last-child { border-bottom: none; }
.empty-state { font: var(--text-small); color: var(--ok); }

.num-cell { font-family: var(--font-mono); text-align: right; white-space: nowrap; }
/* Verdict banner */
.drivers-summary { margin: 0 0 var(--space-3); font: var(--text-small); color: var(--ink-2); }
.drv-tags { display: flex; flex-wrap: wrap; gap: 4px; }
.drv-tag { font: var(--text-micro); font-weight: 600; border: 1px solid var(--gray-300); border-radius: 10px; padding: 0 7px; color: var(--ink-2); white-space: nowrap; }
.drv-tag.drv-bad { color: var(--crit); border-color: var(--crit); }
.drv-none { font: var(--text-micro); color: var(--ink-3); }
.drivers-left { margin: var(--space-3) 0 0; font: var(--text-small); color: var(--ink-2); display: flex; flex-wrap: wrap; gap: 4px 8px; align-items: baseline; }
.drv-left { font-family: var(--font-mono); font-size: 12px; color: var(--ink-3); }
.cmp-mismatch { padding: var(--space-3) var(--space-4); background: var(--near-tint); color: var(--ink); border-bottom: 1px solid var(--near); font: var(--text-small); font-weight: 600; }

/* Milestone dumbbells */
.dumbbell-chart { display: flex; flex-direction: column; gap: 2px; }
.db-row { display: grid; grid-template-columns: minmax(180px, 320px) 1fr 52px; align-items: center; gap: var(--space-3); padding: 3px var(--space-2); border-radius: var(--radius-sm); cursor: pointer; }
.db-row:hover { background: var(--accent-soft); }
.db-label { font: var(--text-small); color: var(--ink-soft); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.db-track { position: relative; height: 18px; background: linear-gradient(to bottom, transparent 8px, var(--gray-150) 8px, var(--gray-150) 10px, transparent 10px); }
.db-join { position: absolute; top: 7px; height: 4px; border-radius: 2px; }
.db-join.db-slip { background: var(--crit); opacity: 0.45; }
.db-join.db-gain { background: var(--ok); opacity: 0.45; }
.db-dot { position: absolute; top: 4px; width: 10px; height: 10px; border-radius: 50%; transform: translateX(-5px); box-sizing: border-box; }
.db-base { background: var(--white); border: 2px solid var(--gray-500); }
.db-cur { border: 2px solid transparent; }
.db-cur.db-slip { background: var(--crit); }
.db-cur.db-gain { background: var(--ok); }
.db-cur.db-hold { background: var(--gray-500); }
.db-delta { font-family: var(--font-mono); font-size: 13px; text-align: right; white-space: nowrap; }
.db-zero { color: var(--gray-500); }
.db-axis { display: flex; justify-content: space-between; font: var(--text-micro); color: var(--gray-700); font-family: var(--font-mono); margin-top: var(--space-2); padding: 0 var(--space-2); }
.db-axis-legend { font-family: var(--font-ui); }
.db-inline { position: static; display: inline-block; transform: none; vertical-align: -1px; }

/* Slip tornado */
.tornado { display: flex; flex-direction: column; gap: 1px; }
.tor-row { display: grid; grid-template-columns: minmax(180px, 320px) 1fr 52px; align-items: center; gap: var(--space-3); padding: 2px var(--space-2); border-radius: var(--radius-sm); cursor: pointer; }
.tor-row:hover { background: var(--accent-soft); }
.tor-label { font: var(--text-small); color: var(--ink-soft); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.tor-track { display: flex; height: 14px; }
.tor-half { flex: 1; position: relative; }
.tor-left { border-right: 2px solid var(--gray-500); }
.tor-left .tor-bar { position: absolute; right: 0; top: 2px; bottom: 2px; border-radius: 3px 0 0 3px; }
.tor-right .tor-bar { position: absolute; left: 0; top: 2px; bottom: 2px; border-radius: 0 3px 3px 0; }
.tor-bar.tor-slip { background: var(--crit); }
.tor-bar.tor-gain { background: var(--ok); }
.tor-delta { font-family: var(--font-mono); font-size: 13px; text-align: right; white-space: nowrap; }
.tor-note { font: var(--text-micro); color: var(--gray-700); margin-top: var(--space-2); }

/* Milestone movement and the biggest movers answer the same question at two
   scales; side by side they are read together instead of scrolled between. */
.cmp-side-by-side { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 1px; background: var(--line); }
.cmp-side-by-side > .compare-section { background: var(--panel); border-bottom: none; }
.cmp-side-by-side > .compare-section:only-child { grid-column: 1 / -1; }
@media (max-width: 1200px) { .cmp-side-by-side { grid-template-columns: 1fr; } }

.lag-neg { color: var(--crit); font-weight: 700; }
.lag-pos { color: var(--ok); font-weight: 700; }
.links-cell { font: var(--text-micro); font-family: var(--font-mono); }
.links-cell.added { color: var(--ok); }
.links-cell.removed { color: var(--crit); }
</style>
