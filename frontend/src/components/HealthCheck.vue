<template>
  <div class="health-wrap">
    <RecalcNote :project="data.project" health />
    <div class="view-bar">
      <div class="strip-title">
        <span class="strip-sub">{{ data.activities.length }} activities &middot; 13 of the 14 DCMA points (the Baseline Execution Index needs a baseline and is in Compare), plus XERlock's own &middot; see the methodology for every definition</span>
      </div>
      <div class="strip-score">
        <span class="score-num" :class="scoreClass">{{ weightedScore }}%</span>
        <span class="score-detail" title="100 points shared among the included checks by weight; a failing check loses its share. This roll-up is XERlock's; DCMA defines pass/fail per metric, not a composite score.">{{ passCount }}/{{ includedCount }} checks pass &middot; 100 − {{ pointsLostText }} points lost</span>
        <button class="cfg-btn" :class="{ active: showConfig }" @click="showConfig = !showConfig">⚙ Configure</button>
      </div>
    </div>

    <!-- Check configuration — below the results, not above them -->
    <HealthConfigPanel
      v-if="showConfig"
      :cfg="cfg"
      :criteria="criteria"
      :profile="profile"
      :check-defs="checkDefs"
      :availability="availability"
      :na-reasons="naReasons"
      :project-name="data.project.proj_short_name"
      @reset="resetConfig"
      @replace="replaceState"
    />

    <!-- Unequal weight for unequal news: the failures are cards in the state colour,
         the passes collapse to a quiet strip, and what can't be checked is a footnote.
         Colour covers a small fraction of the view, so failures are pre-attentive. -->
    <!-- The settings every computed date depends on. Read before trusting any of them. -->
    <div v-if="isProjectFile" class="hc-options">
      <span class="hc-group-label">Microsoft Project scheduling settings</span>
      <span v-for="o in mspOptionRows" :key="o.label" class="hc-opt" :class="{ warn: o.warn }" :title="o.warn || ''">
        {{ o.label }} <b>{{ o.value }}</b>
      </span>
    </div>
    <div v-else-if="schedOpts.present" class="hc-options">
      <span class="hc-group-label">P6 scheduling options</span>
      <span v-for="o in schedOptionRows" :key="o.label" class="hc-opt" :class="{ warn: o.warn }" :title="o.warn || ''">
        {{ o.label }} <b>{{ o.value }}</b>
      </span>
    </div>
    <div v-else class="hc-options">
      <span class="hc-group-label">P6 scheduling options</span>
      <span class="hc-opt">Not in this export (no SCHEDOPTIONS table) — P6 defaults assumed: lag on the predecessor's calendar, critical at TF ≤ {{ formatFloat(schedOpts.critical_float_hrs || 0, 8) }}</span>
    </div>

    <HealthScorecard
      :failing="failingChecks"
      :passing="passingChecks"
      :excluded="excludedChecks"
      :lost-summary="lostSummary"
      :na-reasons="naReasons"
      @open-section="openSection"
    />

    <!-- Open Ends -->
    <CollapsibleSection class="health-section" ref="sec-openEnds" :open="expanded.openEnds" @toggle="toggle('openEnds')">
      <template #title>Open Ends <em :class="{ pass: openEnds.length === 0 }">({{ openEnds.length }})</em></template>
      <template #hint>Incomplete activities whose start or finish is not tied into the logic — they can move without moving anything (DCMA 01; dangling ends per GAO). The project start and finish milestones are exempt</template>
      <div v-if="openEnds.length === 0" class="empty-state">✓ Every activity is tied into the network at both ends.</div>
      <ActivityListTable v-else
        :rows="openEnds.slice(0, rowLimit('openEnds'))"
        :total="openEnds.length"
        :colspan="5"
        @row="openDetail"
        @jump="id => $emit('jump', id)"
        @show-all="showAllRows('openEnds')"
      >
        <template #head><th>Issue</th><th>WBS</th></template>
        <template #cells="{ row: a }">
              <td><span class="issue-badge" :class="a.bothOpen ? 'issue-severe' : 'issue-warn'">{{ a.bothOpen ? 'Both ends open' : (a.openStart ? (a.dangling ? 'Dangling start (FF/SF only)' : 'No predecessor') : (a.dangling ? 'Dangling finish (SS/SF only)' : 'No successor')) }}</span></td>
              <td class="wbs-cell">{{ a.wbs_path }}</td>
        </template>
      </ActivityListTable>
    </CollapsibleSection>

    <!-- Relationship type mix & lag/lead audit -->
    <CollapsibleSection class="health-section" ref="sec-rel" :open="expanded.rel" @toggle="toggle('rel')">
      <template #title>Relationship &amp; Lag Audit <em>({{ relationshipStats.leads.length + relationshipStats.bigLags.length }})</em></template>
      <template #hint>FS/SS/FF/SF mix, negative lags ("leads"), and lags{{ cfg.lags.param ? ' over ' + cfg.lags.param + ' working days' : '' }} — on links into incomplete work (DCMA 02–04)</template>
      <div class="rel-mix">
        <div v-for="t in relTypeOrder" :key="t" class="rel-mix-item">
          <strong>{{ relationshipStats.counts[t] || 0 }}</strong>
          <span>{{ relTypeLabels[t] }} ({{ relationshipStats.total ? Math.round(100 * (relationshipStats.counts[t] || 0) / relationshipStats.total) : 0 }}%)</span>
        </div>
      </div>
      <p class="section-note" v-if="relationshipStats.total">DCMA 04: &ge;90% of relationships should be Finish-to-Start. This schedule is {{ relationshipStats.pctFs }}% FS.</p>

      <h4 v-if="relationshipStats.leads.length">Negative lag ("leads") — {{ relationshipStats.leads.length }}</h4>
      <table v-if="relationshipStats.leads.length" class="health-table">
        <thead><tr><th>Predecessor</th><th class="num">Finish</th><th class="num">Dur</th><th>Type</th><th class="num">Lag</th><th>Successor</th><th class="num">Start</th><th class="num">Dur</th><th class="tg-th"></th></tr></thead>
        <tbody>
          <tr v-for="(r, i) in relationshipStats.leads" :key="'lead' + i" class="jump-row" title="Show details" @click="openDetail(r.succ.task_id)">
            <td><span class="code">{{ codeOf(r.predId) }}</span><span class="tbl-name">{{ predOf(r.predId)?.task_name }}</span></td>
            <td class="num-cell">{{ predOf(r.predId) ? formatDate(displayEnd(predOf(r.predId)!)) : '—' }}</td>
            <td class="num-cell">{{ predOf(r.predId) ? formatHours(predOf(r.predId)!.duration_hrs, predOf(r.predId)!.calendar_hrs_per_day) : '—' }}</td>
            <td>{{ relTypeLabels[r.type] || r.type }}</td>
            <td class="num-cell lag-neg">{{ formatLag(r.lag, r.succ.calendar_hrs_per_day) }}</td>
            <td><span class="code">{{ r.succ.task_code }}</span><span class="tbl-name">{{ r.succ.task_name }}</span></td>
            <td class="num-cell">{{ formatDate(displayStart(r.succ)) }}</td>
            <td class="num-cell">{{ formatHours(r.succ.duration_hrs, r.succ.calendar_hrs_per_day) }}</td>
            <td class="tg-cell"><button class="to-gantt" title="Show in Gantt" @click.stop="$emit('jump', r.succ.task_id)">↗</button></td>
          </tr>
        </tbody>
      </table>

      <h4 v-if="relationshipStats.oddLags.length">Elapsed &amp; percentage lags — {{ relationshipStats.oddLags.length }}</h4>
      <p v-if="relationshipStats.oddLags.length" class="section-note">An elapsed lag counts on the 24-hour clock, not the calendar; a percentage lag is a share of the predecessor's duration and moves when that duration changes. The lag column shows each as working hours.</p>
      <table v-if="relationshipStats.oddLags.length" class="health-table">
        <thead><tr><th>Predecessor</th><th>Type</th><th class="num">Lag</th><th>Kind</th><th>Successor</th><th class="num">Start</th><th class="tg-th"></th></tr></thead>
        <tbody>
          <tr v-for="(r, i) in relationshipStats.oddLags" :key="'odd' + i" class="jump-row" title="Show details" @click="openDetail(r.succ.task_id)">
            <td><span class="code">{{ codeOf(r.predId) }}</span><span class="tbl-name">{{ predOf(r.predId)?.task_name }}</span></td>
            <td>{{ relTypeLabels[r.type] || r.type }}</td>
            <td class="num-cell">{{ formatLag(r.lag, r.succ.calendar_hrs_per_day) }}</td>
            <td><span class="issue-badge issue-warn">{{ r.pct != null ? r.pct + '% of predecessor' + (r.elapsed ? ', elapsed' : '') : 'Elapsed' }}</span></td>
            <td><span class="code">{{ r.succ.task_code }}</span><span class="tbl-name">{{ r.succ.task_name }}</span></td>
            <td class="num-cell">{{ formatDate(displayStart(r.succ)) }}</td>
            <td class="tg-cell"><button class="to-gantt" title="Show in Gantt" @click.stop="$emit('jump', r.succ.task_id)">↗</button></td>
          </tr>
        </tbody>
      </table>

      <h4 v-if="relationshipStats.bigLags.length">Lags{{ cfg.lags.param ? ' over ' + cfg.lags.param + ' working days' : '' }} — {{ relationshipStats.bigLags.length }}</h4>
      <table v-if="relationshipStats.bigLags.length" class="health-table">
        <thead><tr><th>Predecessor</th><th class="num">Finish</th><th class="num">Dur</th><th>Type</th><th class="num">Lag</th><th>Successor</th><th class="num">Start</th><th class="num">Dur</th><th class="tg-th"></th></tr></thead>
        <tbody>
          <tr v-for="(r, i) in relationshipStats.bigLags" :key="'lag' + i" class="jump-row" title="Show details" @click="openDetail(r.succ.task_id)">
            <td><span class="code">{{ codeOf(r.predId) }}</span><span class="tbl-name">{{ predOf(r.predId)?.task_name }}</span></td>
            <td class="num-cell">{{ predOf(r.predId) ? formatDate(displayEnd(predOf(r.predId)!)) : '—' }}</td>
            <td class="num-cell">{{ predOf(r.predId) ? formatHours(predOf(r.predId)!.duration_hrs, predOf(r.predId)!.calendar_hrs_per_day) : '—' }}</td>
            <td>{{ relTypeLabels[r.type] || r.type }}</td>
            <td class="num-cell ">{{ formatLag(r.lag, r.succ.calendar_hrs_per_day) }}</td>
            <td><span class="code">{{ r.succ.task_code }}</span><span class="tbl-name">{{ r.succ.task_name }}</span></td>
            <td class="num-cell">{{ formatDate(displayStart(r.succ)) }}</td>
            <td class="num-cell">{{ formatHours(r.succ.duration_hrs, r.succ.calendar_hrs_per_day) }}</td>
            <td class="tg-cell"><button class="to-gantt" title="Show in Gantt" @click.stop="$emit('jump', r.succ.task_id)">↗</button></td>
          </tr>
        </tbody>
      </table>
    </CollapsibleSection>

    <!-- Constraint register -->
    <CollapsibleSection class="health-section" ref="sec-constraints" :open="expanded.constraints" @toggle="toggle('constraints')">
      <template #title>Constraint Register <em>({{ constraintList.length }})</em></template>
      <template #hint>Imposed dates that can override network logic — hard constraints can produce negative float</template>
      <div v-if="constraintList.length === 0" class="empty-state">✓ No imposed dates — the network logic alone drives every date.</div>
      <ActivityListTable v-else
        :rows="constraintList.slice(0, rowLimit('constraintList'))"
        :total="constraintList.length"
        :colspan="7"
        @row="openDetail"
        @jump="id => $emit('jump', id)"
        @show-all="showAllRows('constraintList')"
      >
        <template #head><th>Constraint</th><th class="num">Date</th><th>Severity</th><th>Note</th></template>
        <template #cells="{ row: a }">
              <td>{{ cstrLabels[a.cstr_type ?? ''] || a.cstr_type }}</td>
              <td class="num-cell">{{ formatDate(a.cstr_date) }}</td>
              <td><span class="issue-badge" :class="a.hard ? 'issue-severe' : 'issue-warn'">{{ a.hard ? 'Hard' : 'Soft' }}</span></td>
              <td class="section-note-cell">{{ a.criticalOnlyByConstraint ? 'Critical only due to this constraint, not network logic' : '' }}</td>
        </template>
      </ActivityListTable>
    </CollapsibleSection>

    <!-- ALAP constraints -->
    <CollapsibleSection class="health-section" ref="sec-alap" :open="expanded.alap" @toggle="toggle('alap')">
      <template #title>ALAP Constraints <em :class="{ pass: alapList.length === 0 }">({{ alapList.length }})</em></template>
      <template #hint>Scheduled As Late As Possible, against late dates — it consumes the activity's float, and on the critical path it may be the constraint driving criticality rather than the logic</template>
      <div v-if="alapList.length === 0" class="empty-state">✓ No activity is scheduled As Late As Possible.</div>
      <template v-else>
        <p class="section-note">
          {{ alapOnCriticalPath.length }} of {{ alapList.length }} sit on the critical path.
        </p>
        <table class="health-table">
          <thead><tr><th>Code</th><th>Activity</th><th>On critical path</th><th class="num">Float</th><th class="num">Finish</th><th>WBS</th></tr></thead>
          <tbody>
            <tr v-for="a in alapList.slice(0, rowLimit('alapList'))" :key="a.task_id" class="jump-row" title="Show in Gantt" @click="$emit('jump', a.task_id)">
              <td class="code">{{ a.task_code }}</td>
              <td class="name-cell">{{ a.task_name }}</td>
              <td>
                <span v-if="a.onCriticalPath" class="issue-badge issue-severe">On critical path</span>
                <span v-else class="alap-off">—</span>
              </td>
              <td class="num-cell">{{ formatFloat(a.total_float_hrs, a.calendar_hrs_per_day) }}</td>
              <td class="num-cell">{{ formatDate(displayEnd(a)) }}</td>
              <td class="wbs-cell">{{ a.wbs_path }}</td>
            </tr>
          <tr v-if="alapList.length > rowLimit('alapList')" class="more-row"><td colspan="6"><button class="btn-tiny-light" @click.stop="showAllRows('alapList')">Show all {{ alapList.length }}</button></td></tr>
          </tbody>
        </table>
      </template>
    </CollapsibleSection>

    <!-- Negative float -->
    <CollapsibleSection class="health-section" ref="sec-negfloat" :open="expanded.negfloat" @toggle="toggle('negfloat')">
      <template #title>Negative Float <em :class="{ pass: negativeFloatList.length === 0 }">({{ negativeFloatList.length }})</em></template>
      <template #hint>Activities already behind an imposed date — the schedule is telling you it can't hit its own constraints</template>
      <div v-if="negativeFloatList.length === 0" class="empty-state">✓ No activity is behind its constraints.</div>
      <ActivityListTable v-else
        :rows="negativeFloatList.slice(0, rowLimit('negativeFloatList'))"
        :total="negativeFloatList.length"
        :colspan="5"
        @row="openDetail"
        @jump="id => $emit('jump', id)"
        @show-all="showAllRows('negativeFloatList')"
      >
        <template #head><th class="num">Float</th><th class="num">Finish</th></template>
        <template #cells="{ row: a }">
              <td class="num-cell lag-neg">{{ formatFloat(a.total_float_hrs, a.calendar_hrs_per_day) }}</td>
              <td class="num-cell">{{ formatDate(a.early_end) }}</td>
        </template>
      </ActivityListTable>
    </CollapsibleSection>

    <!-- High float -->
    <CollapsibleSection class="health-section" ref="sec-highfloat" :open="expanded.highfloat" @toggle="toggle('highfloat')">
      <template #title>High Float <em>({{ highFloatList.length }})</em></template>
      <template #hint>Incomplete activities with more than {{ cfg.highfloat.param }} working days of float — usually missing logic, not genuine slack</template>
      <div v-if="highFloatList.length === 0" class="empty-state">✓ No suspiciously slack activities.</div>
      <ActivityListTable v-else
        :rows="highFloatList.slice(0, rowLimit('highFloatList'))"
        :total="highFloatList.length"
        :colspan="5"
        @row="openDetail"
        @jump="id => $emit('jump', id)"
        @show-all="showAllRows('highFloatList')"
      >
        <template #head><th class="num">Float</th><th>WBS</th></template>
        <template #cells="{ row: a }">
              <td class="num-cell">{{ formatFloat(a.total_float_hrs, a.calendar_hrs_per_day) }}</td>
              <td class="wbs-cell">{{ a.wbs_path }}</td>
        </template>
      </ActivityListTable>
    </CollapsibleSection>

    <!-- Invalid dates -->
    <CollapsibleSection class="health-section" v-if="availability.invdates" ref="sec-invdates" :open="expanded.invdates" @toggle="toggle('invdates')">
      <template #title>Invalid Dates <em :class="{ pass: invalidDatesList.length === 0 }">({{ invalidDatesList.length }})</em></template>
      <template #hint>Actual dates after the data date, or forecast dates before it — signs the schedule wasn't properly progressed</template>
      <div v-if="invalidDatesList.length === 0" class="empty-state">✓ All actuals sit before the data date, all forecasts after it.</div>
      <ActivityListTable v-else
        :rows="invalidDatesList.slice(0, rowLimit('invalidDatesList'))"
        :total="invalidDatesList.length"
        :colspan="4"
        @row="openDetail"
        @jump="id => $emit('jump', id)"
        @show-all="showAllRows('invalidDatesList')"
      >
        <template #head><th>Issue</th></template>
        <template #cells="{ row: a }">
              <td><span class="issue-badge issue-warn">{{ a.issues.join(' · ') }}</span></td>
        </template>
      </ActivityListTable>
    </CollapsibleSection>

    <!-- Missed tasks -->
    <CollapsibleSection class="health-section" v-if="availability.missed" ref="sec-missed" :open="expanded.missed" @toggle="toggle('missed')">
      <template #title>Missed Tasks <em>({{ missedTasksList.length }})</em></template>
      <template #hint>Planned to finish by the data date but still open, or finished late (DCMA 11). {{ isProjectFile ? "Measured against the file's Baseline 0 finish" : "Measured against P6's Planned Finish, not a baseline — a single .xer carries none" }}</template>
      <div v-if="missedTasksList.length === 0" class="empty-state">✓ Everything planned to be finished by the data date is finished.</div>
      <ActivityListTable v-else
        :rows="missedTasksList.slice(0, rowLimit('missedTasksList'))"
        :total="missedTasksList.length"
        :colspan="6"
        @row="openDetail"
        @jump="id => $emit('jump', id)"
        @show-all="showAllRows('missedTasksList')"
      >
        <template #head><th class="num">Planned finish</th><th class="num">Forecast finish</th><th>Status</th></template>
        <template #cells="{ row: a }">
              <td class="num-cell">{{ formatDate(a.target_end) }}</td>
              <td class="num-cell">{{ formatDate(a.act_end || a.early_end) }}</td>
              <td>{{ a.status === 'TK_Complete' ? 'Finished late' : a.status === 'TK_Active' ? 'In progress' : 'Not started' }}</td>
        </template>
      </ActivityListTable>
    </CollapsibleSection>

    <!-- High duration -->
    <CollapsibleSection class="health-section" ref="sec-highdur" :open="expanded.highdur" @toggle="toggle('highdur')">
      <template #title>High Duration <em>({{ highDurationList.length }})</em></template>
      <template #hint>Task activities over {{ cfg.highdur.param }} working days — usually should be broken into smaller steps for meaningful progress tracking</template>
      <div v-if="highDurationList.length === 0" class="empty-state">✓ No task runs long enough to need breaking down.</div>
      <table v-else class="health-table">
        <thead><tr><th>Code</th><th>Activity</th><th class="num">Duration</th><th class="num">Start</th><th class="num">Finish</th><th class="tg-th"></th></tr></thead>
        <tbody>
          <tr v-for="a in highDurationList.slice(0, rowLimit('highDurationList'))" :key="a.task_id" class="jump-row" title="Show details" @click="openDetail(a.task_id)">
            <td class="code">{{ a.task_code }}</td>
            <td class="name-cell">{{ a.task_name }}</td>
            <td class="num-cell">{{ formatHours(a.duration_hrs, a.calendar_hrs_per_day) }}</td>
            <td class="num-cell">{{ formatDate(displayStart(a)) }}</td>
            <td class="num-cell">{{ formatDate(displayEnd(a)) }}</td>
            <td class="tg-cell"><button class="to-gantt" title="Show in Gantt" @click.stop="$emit('jump', a.task_id)">↗</button></td>
          </tr>
          <tr v-if="highDurationList.length > rowLimit('highDurationList')" class="more-row"><td colspan="6"><button class="btn-tiny-light" @click.stop="showAllRows('highDurationList')">Show all {{ highDurationList.length }}</button></td></tr>
        </tbody>
      </table>
    </CollapsibleSection>

    <!-- LOE on critical path -->
    <CollapsibleSection class="health-section" ref="sec-loe" :open="expanded.loe" @toggle="toggle('loe')">
      <template #title>LOE on Critical Path <em>({{ loeOnCriticalList.length }})</em></template>
      <template #hint>Level-of-Effort/hammock activities shouldn't normally drive the critical path — usually a sign of inverted logic</template>
      <div v-if="loeOnCriticalList.length === 0" class="empty-state">✓ No level-of-effort activity drives the critical path.</div>
      <table v-else class="health-table">
        <thead><tr><th>Code</th><th>Activity</th><th class="num">Start</th><th class="num">Finish</th><th class="num">Dur</th><th class="tg-th"></th></tr></thead>
        <tbody>
          <tr v-for="a in loeOnCriticalList.slice(0, rowLimit('loeOnCriticalList'))" :key="a.task_id" class="jump-row" title="Show details" @click="openDetail(a.task_id)">
            <td class="code">{{ a.task_code }}</td>
            <td class="name-cell">{{ a.task_name }}</td>
            <td class="num-cell">{{ formatDate(displayStart(a)) }}</td>
            <td class="num-cell">{{ formatDate(displayEnd(a)) }}</td>
            <td class="num-cell">{{ formatHours(a.duration_hrs, a.calendar_hrs_per_day) }}</td>
            <td class="tg-cell"><button class="to-gantt" title="Show in Gantt" @click.stop="$emit('jump', a.task_id)">↗</button></td>
          </tr>
          <tr v-if="loeOnCriticalList.length > rowLimit('loeOnCriticalList')" class="more-row"><td colspan="6"><button class="btn-tiny-light" @click.stop="showAllRows('loeOnCriticalList')">Show all {{ loeOnCriticalList.length }}</button></td></tr>
        </tbody>
      </table>
    </CollapsibleSection>

    <!-- Microsoft Project: manually scheduled tasks -->
    <CollapsibleSection class="health-section" v-if="availability.manual" ref="sec-manual" :open="expanded.manual" @toggle="toggle('manual')">
      <template #title>Manually Scheduled Tasks <em :class="{ pass: manualList.length === 0 }">({{ manualList.length }})</em></template>
      <template #hint>Incomplete tasks in Manual task mode: Project keeps their typed dates and does not move them for their predecessors, so logic through them is not a calculation and their float is not a measure</template>
      <div v-if="manualList.length === 0" class="empty-state">✓ Every incomplete task is auto-scheduled.</div>
      <ActivityListTable v-else
        :rows="manualList.slice(0, rowLimit('manualList'))"
        :total="manualList.length"
        :colspan="7"
        @row="openDetail"
        @jump="id => $emit('jump', id)"
        @show-all="showAllRows('manualList')"
      >
        <template #head><th class="num">Start</th><th class="num">Finish</th><th class="num">Float</th><th>WBS</th></template>
        <template #cells="{ row: a }">
              <td class="num-cell">{{ formatDate(displayStart(a)) }}</td>
              <td class="num-cell">{{ formatDate(displayEnd(a)) }}</td>
              <td class="num-cell">{{ formatFloat(a.total_float_hrs, a.calendar_hrs_per_day) }}</td>
              <td class="wbs-cell">{{ a.wbs_path }}</td>
        </template>
      </ActivityListTable>
    </CollapsibleSection>

    <!-- Microsoft Project: relationships on summary tasks -->
    <CollapsibleSection class="health-section" v-if="availability.summarylogic" ref="sec-summarylogic" :open="expanded.summarylogic" @toggle="toggle('summarylogic')">
      <template #title>Logic on Summary Tasks <em :class="{ pass: summaryLinkList.length === 0 }">({{ summaryLinkList.length }})</em></template>
      <template #hint>Relationships with a summary task at either end. Project allows them; they move every task under the summary at once, unseen in the task logic, and are left out of the network shown here</template>
      <div v-if="summaryLinkList.length === 0" class="empty-state">✓ Every relationship joins two tasks.</div>
      <table v-else class="health-table">
        <thead><tr><th>Predecessor</th><th>Type</th><th class="num">Lag</th><th>Successor</th></tr></thead>
        <tbody>
          <tr v-for="(l, i) in summaryLinkList" :key="'sl' + i">
            <td><span class="issue-badge" :class="l.pred_is_summary ? 'issue-severe' : 'issue-warn'">{{ l.pred_is_summary ? 'Summary' : 'Task' }}</span> <span class="tbl-name">{{ l.pred_name }}</span></td>
            <td>{{ relTypeLabels[l.type] || l.type }}</td>
            <td class="num-cell">{{ formatLag(l.lag_hrs, data.activities[0]?.calendar_hrs_per_day || 8) }}</td>
            <td><span class="issue-badge" :class="l.succ_is_summary ? 'issue-severe' : 'issue-warn'">{{ l.succ_is_summary ? 'Summary' : 'Task' }}</span> <span class="tbl-name">{{ l.succ_name }}</span></td>
          </tr>
        </tbody>
      </table>
    </CollapsibleSection>

    <!-- Driving path cross-check -->
    <CollapsibleSection class="health-section" v-if="drivingPathAvailable" ref="sec-driving" :open="expanded.driving" @toggle="toggle('driving')">
      <template #title>Driving Path Cross-Check <em>({{ drivingMismatchList.length }})</em></template>
      <template #hint>Where P6's stored Longest Path flag disagrees with the path recomputed from the file's own dates — a sign the schedule was not recalculated after its last edit</template>
      <div v-if="drivingMismatchList.length === 0" class="empty-state">✓ The recomputed Longest Path matches P6's own flag on every activity.</div>
      <ActivityListTable v-else
        :rows="drivingMismatchList.slice(0, rowLimit('drivingMismatchList'))"
        :total="drivingMismatchList.length"
        :colspan="5"
        @row="openDetail"
        @jump="id => $emit('jump', id)"
        @show-all="showAllRows('drivingMismatchList')"
      >
        <template #head><th>P6 driving?</th><th>App longest path?</th></template>
        <template #cells="{ row: a }">
              <td>{{ a.driving_path_flag ? 'Yes' : 'No' }}</td>
              <td>{{ a.is_longest_path ? 'Yes' : 'No' }}</td>
        </template>
      </ActivityListTable>
    </CollapsibleSection>

    <!-- Recalculation: the CPM engine's reproduction of the file's dates and float -->
    <HealthRecalculation
      class="health-section"
      v-if="recalculation"
      ref="sec-recalc"
      :recalculation="recalculation"
      :differences="recalcDifferences"
      :tool-name="toolName"
      :is-project-file="isProjectFile"
      :progress-mode="progressModeLabel"
      :float-type="floatTypeLabel"
      :lag-calendar="lagCalendarLabel"
      :open="expanded.recalc"
      @toggle="toggle('recalc')"
      @row="openDetail"
      @jump="id => $emit('jump', id)"
    />

    <!-- DCMA 12: Critical Path Test, only on a file the recalculation reproduces -->
    <HealthCriticalPathTest
      class="health-section"
      v-if="criticalPathTest"
      ref="sec-cpt"
      :test="criticalPathTest"
      :activities-by-id="activitiesById"
      :open="expanded.cpt"
      @toggle="toggle('cpt')"
      @row="openDetail"
    />

    <!-- Out-of-sequence progress -->
    <CollapsibleSection class="health-section" ref="sec-oos" :open="expanded.oos" @toggle="toggle('oos')">
      <template #title>Out-of-Sequence Progress <em>({{ outOfSequenceList.length }})</em></template>
      <template #hint>Progress the logic says could not have happened yet: started before an FS predecessor finished or an SS predecessor started, or finished before an FF predecessor finished</template>
      <div v-if="outOfSequenceList.length === 0" class="empty-state">✓ All recorded progress respects the network logic.</div>
      <table v-else class="health-table">
        <thead><tr><th>Activity</th><th>Link</th><th>What happened</th><th>Predecessor</th><th class="num">Predecessor date</th><th class="tg-th"></th></tr></thead>
        <tbody>
          <tr v-for="(r, i) in outOfSequenceList" :key="i" class="jump-row" title="Show details" @click="openDetail(r.activity.task_id)">
            <td><span class="code">{{ r.activity.task_code }}</span><span class="tbl-name">{{ r.activity.task_name }}</span></td>
            <td>{{ relTypeLabels[r.type] }}</td>
            <td>{{ r.what }}</td>
            <td><span class="code">{{ r.predecessor.task_code }}</span><span class="tbl-name">{{ r.predecessor.task_name }}</span></td>
            <td class="num-cell">{{ r.predDate ? formatDate(r.predDate) : 'Not yet' }}</td>
            <td class="tg-cell"><button class="to-gantt" title="Show in Gantt" @click.stop="$emit('jump', r.activity.task_id)">↗</button></td>
          </tr>
        </tbody>
      </table>
    </CollapsibleSection>

    <!-- Resource coverage -->
    <CollapsibleSection class="health-section" v-if="data.project.has_resources" ref="sec-resources" :open="expanded.resources" @toggle="toggle('resources')">
      <template #title>Missing Resources <em>({{ noResourceList.length }})</em></template>
      <template #hint>Incomplete task activities with no resource assigned</template>
      <div v-if="noResourceList.length === 0" class="empty-state">Every incomplete activity has a resource assigned.</div>
      <table v-else class="health-table">
        <thead><tr><th>Code</th><th>Activity</th><th class="tg-th"></th></tr></thead>
        <tbody>
          <tr v-for="a in noResourceList.slice(0, rowLimit('noResourceList'))" :key="a.task_id" class="jump-row" title="Show details" @click="openDetail(a.task_id)">
            <td class="code">{{ a.task_code }}</td>
            <td class="name-cell">{{ a.task_name }}</td>
          <td class="tg-cell"><button class="to-gantt" title="Show in Gantt" @click.stop="$emit('jump', a.task_id)">↗</button></td></tr>
          <tr v-if="noResourceList.length > rowLimit('noResourceList')" class="more-row"><td colspan="3"><button class="btn-tiny-light" @click.stop="showAllRows('noResourceList')">Show all {{ noResourceList.length }}</button></td></tr>
        </tbody>
      </table>
    </CollapsibleSection>

    <!-- Shared drawer: audit an activity without leaving this tab; the ↗ controls
         (row icon or drawer button) are the intentional jump to the Gantt. -->
    <ActivityDetailDrawer
      :activity="selectedActivity"
      :lookup="activitiesById"
      :annotations="annotations"
      :project-name="data.project.proj_short_name"
      show-jump
      @close="selectedTaskId = null"
      @select="openDetail"
      @jump="id => $emit('jump', id)"
      @annotate="(id, patch) => $emit('annotate', id, patch)"
      @unannotate="id => $emit('unannotate', id)"
    />
  </div>
</template>

<script lang="ts">
import { defineComponent, type PropType } from 'vue'
import { formatDate, formatHours, formatFloat, formatLag } from '../utils/format'
import { REL_TYPE_LABELS, CSTR_LABELS, displayStart, displayEnd } from '../utils/p6'
import { CHECK_DEFS, defaultConfig, fmtPoints, runChecks, weightedScore, loadHealthState, saveHealthState, scoreBreakdown, type ScoreShare, type HealthState } from '../utils/healthChecks'
import type { CheckDef, CheckKey, CheckResult, Checks, ScorecardItem, SectionKey } from '../utils/healthChecks'
import { normaliseCriteria, type CriteriaProfileMeta, type CriterionEntry, } from '../utils/criteria'
import { } from '../utils/export'
import ActivityDetailDrawer from './ActivityDetailDrawer.vue'
import RecalcNote from './RecalcNote.vue'
import CollapsibleSection from './CollapsibleSection.vue'
import HealthConfigPanel from './HealthConfigPanel.vue'
import HealthRelationships from './HealthRelationships.vue'
import HealthRecalculation from './HealthRecalculation.vue'
import { activityOf, codeOf } from '../utils/activityLookup'
import HealthCriticalPathTest from './HealthCriticalPathTest.vue'
import ActivityListTable from './ActivityListTable.vue'
import HealthScorecard from './HealthScorecard.vue'
import rowLimitMixin from '../mixins/rowLimit'
import type { Activity, MspOptions, Schedule, ScheduleOptions } from '../types/schedule'
import type { Annotations } from '../utils/annotations'



export default defineComponent({
  name: 'HealthCheck',
  mixins: [rowLimitMixin],
  components: { RecalcNote, ActivityDetailDrawer, CollapsibleSection, HealthScorecard, ActivityListTable, HealthConfigPanel, HealthRelationships, HealthRecalculation, HealthCriticalPathTest },
  props: {
    data: { type: Object as PropType<Schedule>, required: true },
    annotations: { type: Object as PropType<Annotations>, default: () => ({}) },
  },
  emits: ['jump', 'annotate', 'unannotate', 'score'],
  data() {
    const state = loadHealthState()
    return {
      expanded: {
        openEnds: true,
        rel: true,
        constraints: false,
        alap: true,
        negfloat: true,
        highfloat: false,
        invdates: true,
        missed: true,
        highdur: false,
        loe: false,
        driving: false,
        recalc: false,
        cpt: true,
        oos: false,
        resources: false,
        manual: true,
        summarylogic: true,
      } as Record<SectionKey, boolean>,
      showConfig: false,
      selectedTaskId: null as number | null,
      cfg: state.cfg,
      profile: state.profile as CriteriaProfileMeta,
      criteria: normaliseCriteria(state.criteria) as Record<CheckKey, CriterionEntry>,
      checkDefs: CHECK_DEFS,
      cstrLabels: CSTR_LABELS,
      relTypeLabels: REL_TYPE_LABELS,
      relTypeOrder: ['PR_FS', 'PR_SS', 'PR_FF', 'PR_SF'],
    }
  },
  watch: {
    // The sidebar shows the score on the Health check nav item, so the state is
    // visible from any view without opening this one.
    weightedScore: { immediate: true, handler(v: number) { this.$emit('score', v) } },
    // Targets, weights, the profile and its clauses are one saved state: a review set up
    // for one contract is the same object, so they are stored (and exported) together.
    state: {
      deep: true,
      handler(v: HealthState) { saveHealthState(v) },
    },
  },
  computed: {
    state(): HealthState {
      return { cfg: this.cfg, profile: this.profile, criteria: this.criteria }
    },
    selectedActivity(): Activity | null {
      return this.selectedTaskId != null ? this.activitiesById.get(this.selectedTaskId) || null : null
    },
    activitiesById(): Map<number, Activity> {
      const m = new Map<number, Activity>()
      for (const a of this.data.activities) m.set(a.task_id, a)
      return m
    },
    // Absent from schedules cached by older versions, and {} when the XER has no options.
    schedOpts(): Partial<ScheduleOptions> {
      return this.data.project.schedule_options || {}
    },
    // Each option with the reason it deserves a second look, where it does.
    schedOptionRows(): { label: string; value: string | undefined; warn?: string }[] {
      const o = this.schedOpts
      const floatTypes: Record<string, string> = { FT_FF: 'Finish float', FT_SF: 'Start float', FT_SmallestFloat: 'Smallest' }
      const lagCalendars: Record<string, string> = { rcal_Predecessor: 'Predecessor', rcal_Successor: 'Successor', rcal_24Hour: '24-hour', rcal_ProjDefault: 'Project default' }
      const yn = (v: boolean | null | undefined) => (v == null ? '—' : v ? 'Yes' : 'No')
      const critical = o.critical_type === 'CT_DrivPath'
        ? 'Longest Path'
        : `TF ≤ ${formatFloat(o.critical_float_hrs, 8)}`
      return [
        { label: 'Out-of-sequence progress', value: o.progress_override ? 'Progress Override' : o.retained_logic ? 'Retained Logic' : 'Actual Dates',
          warn: o.progress_override ? 'Progress Override lets out-of-sequence work ignore its predecessors; Retained Logic is the conservative setting' : '' },
        { label: 'Critical', value: critical },
        { label: 'Total float as', value: floatTypes[o.float_type ?? ''] || o.float_type || '—' },
        { label: 'Lag calendar', value: lagCalendars[o.lag_calendar ?? ''] || o.lag_calendar },
        { label: 'Open ends critical', value: yn(o.open_ends_critical) },
        { label: 'Expected finish dates', value: yn(o.use_expected_finish),
          warn: o.use_expected_finish ? 'Expected Finish lets an entered date set remaining duration instead of the estimate' : '' },
      ]
    },
    // Microsoft Project's own settings, as the file stores them (backend/mspdi.py).
    mspOptionRows(): { label: string; value: string; warn?: string }[] {
      const o: Partial<MspOptions> = this.data.project.msp_options || {}
      const yn = (v: boolean | null | undefined) => (v == null ? '—' : v ? 'Yes' : 'No')
      return [
        { label: 'Status date', value: o.status_date ? formatDate(o.status_date) : 'none',
          warn: o.status_date ? '' : 'Without a status date the data date is unknown, so the date-based checks cannot run' },
        { label: 'Schedule from', value: o.schedule_from_start == null ? '—' : o.schedule_from_start ? 'Project start' : 'Project finish',
          warn: o.schedule_from_start === false ? 'Scheduled from the finish: every task is As Late As Possible by default' : '' },
        { label: 'Critical', value: `TS ≤ ${o.critical_slack_limit_days ?? 0} d` },
        { label: 'Multiple critical paths', value: yn(o.multiple_critical_paths),
          warn: o.multiple_critical_paths ? 'Every open-ended chain is marked critical, not only the longest' : '' },
        { label: 'Honour constraint dates', value: yn(o.honor_constraints) },
        { label: 'New tasks manual', value: yn(o.new_tasks_manual),
          warn: o.new_tasks_manual ? 'New tasks are created manually scheduled: check the Manually Scheduled Tasks list' : '' },
        { label: 'Hours per day', value: `${(o.minutes_per_day ?? 480) / 60}` },
      ]
    },
    // All check logic lives in utils/healthChecks.js; these are views onto one run.
    checks(): Checks {
      return runChecks(this.data, this.cfg)
    },
    openEnds(): Checks['openEnds'] { return this.checks.openEnds },
    relationshipStats(): Checks['relationshipStats'] { return this.checks.relationshipStats },
    constraintList(): Checks['constraintList'] { return this.checks.constraintList },
    alapList(): Checks['alapList'] { return this.checks.alapList },
    alapOnCriticalPath(): Checks['alapOnCriticalPath'] { return this.checks.alapOnCriticalPath },
    negativeFloatList(): Checks['negativeFloatList'] { return this.checks.negativeFloatList },
    highFloatList(): Checks['highFloatList'] { return this.checks.highFloatList },
    invalidDatesList(): Checks['invalidDatesList'] { return this.checks.invalidDatesList },
    plannedDoneCount(): Checks['plannedDoneCount'] { return this.checks.plannedDoneCount },
    missedTasksList(): Checks['missedTasksList'] { return this.checks.missedTasksList },
    highDurationList(): Checks['highDurationList'] { return this.checks.highDurationList },
    loeOnCriticalList(): Checks['loeOnCriticalList'] { return this.checks.loeOnCriticalList },
    drivingPathAvailable(): Checks['drivingPathAvailable'] { return this.checks.drivingPathAvailable },
    drivingMismatchList(): Checks['drivingMismatchList'] { return this.checks.drivingMismatchList },
    outOfSequenceList(): Checks['outOfSequenceList'] { return this.checks.outOfSequenceList },
    noResourceList(): Checks['noResourceList'] { return this.checks.noResourceList },
    recalculation(): Checks['recalculation'] { return this.checks.recalculation },
    recalcDifferences(): Checks['recalcDifferences'] { return this.checks.recalcDifferences },
    criticalPathTest(): Checks['criticalPathTest'] { return this.checks.criticalPathTest },
    naReasons(): Checks['naReasons'] { return this.checks.naReasons },
    manualList(): Checks['manualList'] { return this.checks.manualList },
    summaryLinkList(): Checks['summaryLinkList'] { return this.checks.summaryLinkList },
    isProjectFile(): boolean { return this.checks.isProjectFile },
    toolName(): string { return this.checks.toolName },
    availability(): Checks['availability'] { return this.checks.availability },
    // The engine's reading of the file's options, in the words the options strip uses.
    progressModeLabel(): string {
      const m = this.recalculation?.options.progress_mode
      return m === 'override' ? 'Progress Override' : m === 'actual' ? 'Actual Dates' : 'Retained Logic'
    },
    floatTypeLabel(): string {
      const t = this.recalculation?.options.float_type
      return t === 'FT_SF' ? 'start float' : t === 'FT_FF' ? 'finish float' : 'smallest float'
    },
    lagCalendarLabel(): string {
      const c = this.recalculation?.options.lag_calendar
      return c === 'rcal_Successor' ? 'successor' : c === 'rcal_24Hour' ? '24-hour' : c === 'rcal_ProjDefault' ? 'project default' : 'predecessor'
    },
    checkResults(): Record<CheckKey, CheckResult> { return this.checks.results },
    includedDefs(): CheckDef[] {
      return CHECK_DEFS.filter(d => this.checkResults[d.key].included)
    },
    includedCount(): number {
      return this.includedDefs.length
    },
    passCount(): number {
      return this.includedDefs.filter(d => this.checkResults[d.key].pass).length
    },
    weightedScore(): number {
      return weightedScore(this.checkResults, this.cfg)
    },
    scoreClass(): string {
      return this.weightedScore >= 80 ? 'score-good' : this.weightedScore >= 60 ? 'score-mid' : 'score-bad'
    },
    // Ordered by what they cost, so the first card is the first thing to fix.
    failingChecks(): ScorecardItem[] {
      return this.scorecard.filter(c => c.state === 'fail').sort((a, b) => b.lost - a.lost)
    },
    scoreShares(): Map<CheckKey, ScoreShare> {
      return new Map(scoreBreakdown(this.checkResults, this.cfg).map(sh => [sh.key, sh]))
    },
    pointsLost(): number {
      let t = 0
      for (const sh of this.scoreShares.values()) t += sh.lost
      return t
    },
    pointsLostText(): string {
      return this.fmtPoints(this.pointsLost)
    },
    lostSummary(): string {
      const f = this.failingChecks
      if (!f.length) return ''
      const top = f.slice(0, Math.min(2, f.length))
      const names = top.map(c => c.label).join(' and ')
      const lost = top.reduce((t, c) => t + c.lost, 0)
      return f.length === 1
        ? `${names} costs all ${this.fmtPoints(lost)} points lost.`
        : `${names} cost ${this.fmtPoints(lost)} of the ${this.pointsLostText} points lost.`
    },
    // CPLI is (critical path length + the finish's total float) / length: its inputs,
    // so a 1.00 beside negative float elsewhere is explained rather than doubted.
    cpliDetail(): string | null {
      const c = this.data.project.cpli
      if (!c) return null
      const fin = this.data.activities.find(a => a.task_id === c.finish_task_id)
      const hpd = fin?.calendar_hrs_per_day || 8
      const neg = this.data.activities.filter(a => a.is_negative_float).length
      return `path ${Math.round(c.cpl_hrs / hpd)}d, finish float ${Math.round(c.tf_hrs / hpd)}d` +
        (neg && c.tf_hrs >= 0 ? `; ${neg} other ${neg === 1 ? 'activity has' : 'activities have'} negative float` : '')
    },
    passingChecks(): ScorecardItem[] {
      return this.scorecard.filter(c => c.state === 'pass')
    },
    excludedChecks(): CheckDef[] {
      return CHECK_DEFS.filter(d => !this.availability[d.key])
    },
    scorecard(): ScorecardItem[] {
      return CHECK_DEFS.filter(d => this.availability[d.key]).map(d => {
        const r = this.checkResults[d.key]
        const c = this.cfg[d.key]
        const targetText = `${d.cmp === 'gte' ? '≥' : '≤'} ${c.target}${d.unit === 'pct' ? '%' : ''}`
        const share = this.scoreShares.get(d.key)
        return {
          key: d.key,
          label: d.label,
          display: r.display,
          rateText: d.unit === 'pct' ? `${(Math.round(r.value * 10) / 10).toFixed(1)}% of ${r.denom}` : d.unit === 'ratio' ? String(r.display) : `${r.count}`,
          detail: d.key === 'cpli' ? this.cpliDetail : null,
          weight: share?.weight ?? c.weight,
          lost: share?.lost ?? 0,
          // CHECK_DEFS sections name this component's detail sections.
          section: d.section as SectionKey | null,
          state: !r.included ? 'excluded' : r.pass ? 'pass' : 'fail',
          targetText: r.included ? targetText : 'excluded',
          tip: r.included
            ? `${d.label}: ${r.count} finding${r.count === 1 ? '' : 's'} · target ${targetText} · weight ${c.weight}`
            : `${d.label} is excluded from the score`,
        }
      })
    },
  },
  // The listeners are methods (bound once by Vue), so add and remove get the same reference.
  mounted() {
    window.addEventListener('keydown', this.onKeydown)
    document.addEventListener('mousedown', this.onDocMousedown)
  },
  beforeUnmount() {
    window.removeEventListener('keydown', this.onKeydown)
    document.removeEventListener('mousedown', this.onDocMousedown)
  },
  methods: {
    fmtPoints,
    formatDate,
    formatHours,
    formatFloat,
    formatLag,
    displayStart,
    displayEnd,
    onKeydown(e: KeyboardEvent) {
      if (e.key === 'Escape' && this.selectedTaskId != null && (this.$el as HTMLElement).offsetParent !== null) this.selectedTaskId = null
    },
    onDocMousedown(e: MouseEvent) {
      const el = this.$el as HTMLElement
      if (this.selectedTaskId != null && el.offsetParent !== null && !el.contains(e.target as Node | null)) this.selectedTaskId = null
    },
    openDetail(taskId: number) {
      this.selectedTaskId = taskId
    },
    predOf(taskId: number): Activity | null { return activityOf(this.activitiesById, taskId) },
    codeOf(taskId: number): string { return codeOf(this.activitiesById, taskId) },
    toggle(key: SectionKey) {
      this.expanded[key] = !this.expanded[key]
    },
    resetConfig() {
      this.cfg = defaultConfig()
    },
    /** An imported profile replaces the whole state: a half-applied one would score nothing real. */
    replaceState(state: HealthState) {
      this.cfg = state.cfg
      this.profile = state.profile
      this.criteria = state.criteria
    },
    openSection(key: SectionKey) {
      this.expanded[key] = true
      this.$nextTick(() => {
        // The ref is the section component; its root element is what scrolls.
        const section = this.$refs['sec-' + key] as { $el: HTMLElement } | undefined
        section?.$el.scrollIntoView({ behavior: 'smooth', block: 'start' })
      })
    },
  },
})
</script>

<style scoped>
.health-wrap { display: flex; flex-direction: column; background: var(--white); border: 1px solid var(--gray-300); border-radius: var(--radius-md); overflow: hidden; }
.strip-score { display: flex; align-items: center; gap: var(--space-3); }
.score-num { font-family: var(--font-mono); font-size: 27px; font-weight: 800; }
.score-good { color: var(--ok); }
.score-mid { color: var(--near); }
.score-bad { color: var(--crit); }
.score-detail { font: var(--text-micro); color: var(--ink-2); max-width: 120px; }
.cfg-btn { font: var(--text-small); background: transparent; color: var(--ink-2); border: 1px solid var(--ink-3); border-radius: var(--radius-sm); padding: 4px 10px; cursor: pointer; }
.cfg-btn:hover, .cfg-btn.active { color: var(--ink); border-color: var(--ink); }






.hc-options { display: flex; flex-wrap: wrap; align-items: baseline; gap: var(--space-1) var(--space-4); padding: var(--space-3) var(--space-4); border-bottom: 1px solid var(--line-soft); font: var(--text-small); }
.hc-options .hc-group-label { margin-bottom: 0; }
.hc-opt { color: var(--ink-3); }
.hc-opt b { color: var(--ink); font-weight: 600; }
.hc-opt.warn b { color: var(--near); }
</style>
