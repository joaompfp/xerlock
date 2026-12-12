<template>
  <div class="app">
    <!-- Upload screen -->
    <div v-if="!data" class="upload-screen">
      <div class="upload-card">
        <div class="logo">
          <XerlockMark :size="64" />
        </div>
        <h1>XERlock</h1>
        <p class="subtitle">Review Primavera P6 and Microsoft Project schedules — no licence required.</p>
        <p class="feature-strip">Interactive Gantt &middot; critical-path network &middot; configurable health checks &middot; calendar &amp; raw-table audit &middot; snapshot compare &middot; Excel review reports &middot; working copies with a hash manifest</p>

        <div class="reopen-card" v-if="lastFile">
          <div class="reopen-info">
            <strong>{{ lastFile.filename }}</strong>
            <span>Last opened {{ timeAgo(lastFile.savedAt) }}</span>
          </div>
          <div class="reopen-actions">
            <button class="btn-outline" @click="reopenLastFile">Reopen</button>
            <button aria-label="Forget this file" class="btn-forget" title="Forget this file" @click="forgetLastFile">&times;</button>
          </div>
        </div>

        <div
          class="drop-zone"
          @dragover.prevent="dragOver = true"
          @dragleave="dragOver = false"
          @drop.prevent="handleDrop"
          :class="{ active: dragOver }"
        >
          <input type="file" :accept="accept" @change="handleFile" id="fileInput" />
          <label for="fileInput">
            <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
              <path d="M12 5v14M5 12h14" />
            </svg>
            <span v-if="!loading">{{ dropPrompt }}</span>
            <span v-else class="loading">{{ parsingMessage }}</span>
          </label>
        </div>
        <p v-if="uploadError" class="upload-error">{{ uploadError }}</p>
        <button v-if="!loading" class="sample-link" @click="loadSample()">
          No file handy? <strong>Load the sample project &rarr;</strong>
        </button>
        <p v-if="!loading" class="sample-sub">A 24-activity data-centre fit-out with a real critical path, negative float, and in-progress work. <button class="sample-alt" @click="loadSample('xml')">The same project as Microsoft Project XML &rarr;</button></p>
        <p class="hint">XERlock reviews a schedule without changing it: the file you load is never modified and never stored. <strong>It is parsed on this computer and never uploaded</strong>: it works with the network unplugged.<template v-if="parserMode === 'hybrid'"> One exception: a Microsoft Project <code>.mpp</code> needs Java to read, so that format alone is sent to the server, converted in memory and discarded, never stored. Save it as Project XML to keep it on this computer.</template> <template v-if="lastFileKept">Your last file is kept in this browser only, so you can reopen it without reloading.</template><template v-else>This browser did not keep your last file (a private window, or storage full or blocked), so it can't be reopened.</template></p>
        <p class="hint">Open source under the AGPL-3.0: you can read the code behind every figure, and anyone offering a modified copy as a service must publish theirs. Commercial licences are available from the author.</p>
        <a class="gh-link" href="https://github.com/joaompfp/xerlock" target="_blank" rel="noopener">
          <svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z"/></svg>
          Open source on GitHub
        </a>
        <!-- Appropriate Legal Notices (AGPL-3.0 s.0 and s.13) and the author attribution
             that NOTICE's s.7(b) term requires derivatives to keep. -->
        <p class="legal-notice">
          XERlock <a :href="releaseUrl" target="_blank" rel="noopener" title="Release notes for this version">{{ appVersion }}</a> &middot; AGPL-3.0 &middot; Based on XERlock by joaompfp &middot;
          <a href="https://github.com/joaompfp/xerlock" target="_blank" rel="noopener">source</a>
        </p>
      </div>
    </div>

    <!-- Dashboard -->
    <div v-else class="app-shell" :class="{ 'sb-collapsed': sidebarCollapsed }">
      <!-- Sidebar: grouped navigation. Replaces a flat row of nine tabs, which gave the
           programme views, the analysis views and the file-audit views equal billing. -->
      <aside class="sidebar" :class="{ open: navOpen }" id="app-sidebar">
        <div class="sb-brand">
          <a class="sb-logo" href="https://github.com/joaompfp/xerlock" target="_blank" rel="noopener" title="XERlock on GitHub">
            <XerlockMark :size="22" surface="var(--nav)" />
            <span>XERlock</span>
          </a>
          <span class="sb-readonly" title="Reviews never change the file you loaded and nothing is stored. A working copy is a separate, derived file that you ask for.">read-only</span>
          <button class="sb-collapse" title="Hide the sidebar" aria-label="Hide the sidebar" @click="sidebarCollapsed = true">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 7l-5 5 5 5M18 7l-5 5 5 5"/></svg>
          </button>
        </div>

        <div class="sb-project">
          <div class="sb-proj-name" :title="data.project.proj_short_name">{{ data.project.proj_short_name }}</div>
          <div class="sb-proj-meta">{{ data.project.total_activities }} activities &middot; {{ data.project.total_wbs }} WBS</div>
          <div v-if="data.project.data_date" class="sb-datadate">
            <i></i><span>DATA DATE</span><b>{{ formatDate(data.project.data_date) }}</b>
          </div>
          <!-- The headline figures, read once per file: they sit with the project, not
               in a strip above every view. -->
          <div class="sb-metrics">
            <!-- The longest path leads: it is what drives the finish. TF ≤ 0 is the
                 health signal, with what inflates it in its tooltip. -->
            <div class="sb-metric sb-metric-wide" title="Activities on the longest path: the chain that drives the project finish"><b :class="data.project.total_longest_path > 0 ? 'is-crit' : ''">{{ data.project.total_longest_path }}</b><span>Longest path</span></div>
            <div class="sb-metric" :title="criticalTip"><b>{{ data.project.total_critical }}</b><span>TF ≤ 0</span></div>
            <div class="sb-metric"><b>{{ data.project.total_milestones }}</b><span>Milestones</span></div>
            <div class="sb-metric sb-metric-wide" v-if="data.project.total_negative_float > 0"><b class="is-crit">{{ data.project.total_negative_float }}</b><span>Neg. float</span></div>
            <div class="sb-metric sb-metric-pct" :title="`${completeCount} of ${data.activities.length} activities have status Complete. A count of activities, not weighted by duration; the Progress view's earned figure is weighted by duration.`">
              <b>{{ completeCount }}/{{ data.activities.length }}</b><span>Complete</span>
              <i class="tb-bar"><u :style="{ width: data.project.pct_complete + '%' }"></u></i>
            </div>
          </div>
        </div>

        <nav class="sb-nav">
          <template v-for="g in navGroups" :key="g.label">
            <div class="sb-group">{{ g.label }}</div>
            <button
              v-for="it in g.items"
              :key="it.id"
              class="sb-item"
              :class="{ active: tab === it.id }"
              @click="selectTab(it.id); navOpen = false"
            >
              <span class="sb-item-label">{{ it.label }}</span>
              <span v-if="it.id === 'health' && healthScore !== null" class="sb-score" :class="healthScoreClass">{{ healthScore }}%</span>
              <span v-else-if="it.id === 'compare' && compareData" class="sb-dot" title="An earlier file is loaded for comparison"></span>
            </button>
          </template>
        </nav>

        <div class="sb-footer">
          <!-- The open view's legend, when it has one (the Gantt teleports its own here). -->
          <div id="sb-legend"></div>
          <div class="sb-actions">
            <button v-if="annotationCount > 0" class="sb-load" :disabled="exporting" @click="doExport(() => exportReviewReport(data!, annotations, unmatched))" title="Download the annotated Review Report (.xlsx)">
              {{ exportLabel('Review notes (' + annotationCount + ')') }}
            </button>
            <div class="tb-export">
              <button class="sb-load" :disabled="exporting" @click="exportMenuOpen = !exportMenuOpen" :aria-expanded="exportMenuOpen ? 'true' : 'false'">{{ exportLabel('Export') }} &#9662;</button>
              <div v-if="exportMenuOpen" class="popover popover-menu popover-above popover-stretch">
                <button @click="exportMenuOpen = false; doExport(() => exportWorkbook(data!))">Schedule workbook (.xlsx)</button>
                <button :disabled="annotationCount === 0" @click="exportMenuOpen = false; doExport(() => exportReviewReport(data!, annotations, unmatched))">Review report (.xlsx)</button>
                <button @click="exportMenuOpen = false; doExport(exportAssessmentReport)" title="Deterministic Word report: assessment, checks, programme, notes, method">Assessment report (.docx)</button>
                <button @click="exportMenuOpen = false; doExport(exportReviewJson)" title="The same assessment as a versioned JSON document, for integrations">Review document (.json)</button>
              </div>
            </div>
          </div>
          <div class="sb-theme" role="group" aria-label="Colour theme">
            <button v-for="(label, key) in themeOptions" :key="key" :class="{ active: theme === key }" @click="theme = key">{{ label }}</button>
          </div>
          <button class="sb-load" @click="closeFile">Load another file</button>
          <!-- Same notice as the upload screen, so it stays reachable while the app is in use. -->
          <p class="sb-legal">
            <a :href="releaseUrl" target="_blank" rel="noopener" title="Release notes for this version">v{{ appVersion }}</a> &middot; AGPL-3.0 &middot; Based on XERlock by joaompfp &middot;
            <a href="https://github.com/joaompfp/xerlock" target="_blank" rel="noopener">source</a>
          </p>
        </div>
      </aside>
      <div v-if="navOpen" class="sb-backdrop" @click="navOpen = false"></div>
      <button v-if="sidebarCollapsed" class="sb-rail" title="Show the sidebar" aria-label="Show the sidebar" @click="sidebarCollapsed = false">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 7l5 5-5 5M13 7l5 5-5 5"/></svg>
      </button>

      <div class="main">
        <header class="topbar" :class="{ 'topbar--canvas': CANVAS_TABS.includes(tab) }">
          <button class="nav-toggle" @click="navOpen = !navOpen" aria-controls="app-sidebar" :aria-expanded="navOpen ? 'true' : 'false'" aria-label="Navigation">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M3 12h18M3 18h18"/></svg>
          </button>
          <h1 class="topbar-title">{{ tabLabels[tab] }}</h1>

        </header>

        <div class="views">
      <!-- Parse warnings (multi-project file, suspect encoding, …) — a reviewer must never
           discover these by accident, so they persist until explicitly dismissed. -->
      <!-- A file with several projects (an embedded baseline, usually): any of them can be
           opened, from the same file, without choosing it again. -->
      <div v-if="otherProjects.length" class="project-switch">
        <span class="project-switch__label">Projects in this file</span>
        <button
          v-for="p in data.project.projects_in_file!"
          :key="p.proj_id"
          class="btn-tiny-light"
          :class="{ active: p.proj_id === data.project.proj_id }"
          :disabled="!currentFile || loading || p.proj_id === data.project.proj_id"
          :title="currentFile ? `Open ${p.proj_short_name} from this file` : 'Load the file again to switch project'"
          @click="openProject(p.proj_id)"
        >{{ p.proj_short_name }} <span class="project-switch__n">{{ p.activities }}</span></button>
        <span v-if="!currentFile" class="project-switch__hint">Reopened from this browser: load the file again to switch.</span>
      </div>

      <!-- Opening another project of this file can fail; the schedule stays open, so the
           reason has to be shown here and not only on the (hidden) landing page. -->
      <div v-if="load.phase === 'failed'" class="upload-error load-banner" role="alert">
        <span>{{ load.error }}</span>
        <button class="btn-tiny-light" @click="dispatchLoad({ type: 'dismiss' })">Dismiss</button>
      </div>

      <div v-if="visibleWarnings.length" class="parse-warnings">
        <div v-for="(w, i) in visibleWarnings" :key="i" class="parse-warning">
          <span>{{ w }}</span>
          <button aria-label="Dismiss" class="warning-dismiss" @click="dismissWarning(w)" title="Dismiss">&times;</button>
        </div>
      </div>

      <!-- Review: the one page to forward -->
      <div v-if="opened.includes('review')" v-show="tab === 'review'" class="section section-full">
        <ReviewView
          :data="data"
          :annotations="annotations"
          :unmatched="unmatched"
          :relink-note="relinkUnmatchedNote"
          :filename="currentFilename"
          :compare-data="compareData"
          :compare-filename="compareFilename"
          :refresh-key="healthScore"
          @open="selectTab"
          @unmatched-status="setUnmatchedNoteStatus"
          @unmatched-delete="deleteUnmatchedNote"
        />
      </div>

      <!-- Gantt Chart (primary view) -->
      <div v-if="opened.includes('gantt')" v-show="tab === 'gantt'" class="section section-full">
        <GanttChart
          :data="data"
          :baseline="compareData"
          :baseline-filename="compareFilename"
          :jump-to="pendingJump"
          :annotations="annotations"
          :return-tab="jumpOrigin ? (tabLabels[jumpOrigin] || '') : ''"
          :active="tab === 'gantt'"
          @jumped="pendingJump = null"
          @return-to-origin="returnToOrigin"
          @annotate="setAnnotation"
          @unannotate="removeAnnotationFor"
          @callout="setCalloutFor"
        />
      </div>

      <!-- Critical Path Graph -->
      <div v-if="opened.includes('story')" v-show="tab === 'story'" class="section section-full">
        <CriticalPathGraph
          :activities="data.activities"
          :visible="tab === 'story'"
          :annotations="annotations"
          :project-name="data.project.proj_short_name"
          @annotate="setAnnotation"
          @unannotate="removeAnnotationFor"
        />
      </div>
      <div v-if="opened.includes('story')" v-show="tab === 'story'" class="section cp-below-section">
        <!-- Near-critical watchlist -->
        <div class="insight-card" v-if="nearCritical.length > 0">
          <h3>Near-critical watchlist</h3>
          <p class="subtitle">Activities with low float that could become critical.</p>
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
                <tr v-for="act in nearCritical" :key="act.task_id">
                  <td class="code">{{ act.task_code }}</td>
                  <td class="name-cell">{{ act.task_name }}</td>
                  <td class="float-cell num-cell">{{ formatFloat(act.total_float_hrs, act.calendar_hrs_per_day) }}</td>
                  <td class="num-cell">{{ formatHours(act.duration_hrs, act.calendar_hrs_per_day) }}</td>
                  <td class="num-cell">{{ formatDate(displayEnd(act)) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <!-- Activity Table -->
      <div v-if="opened.includes('table')" v-show="tab === 'table'" class="section">
        <ActivityTable
          :data="data"
          :annotations="annotations"
          @export-view="(list: Activity[]) => doExport(() => exportActivitiesCsv(data!, list, slugName() + '-filtered.csv'))"
        />
</div>

      <!-- WBS Tree -->
      <div v-if="opened.includes('wbs')" v-show="tab === 'wbs'" class="section">
        <div class="wbs-tree">
          <div class="wbs-head">
            <span class="wbs-head-name">WBS</span>
            <span class="wbs-m">Critical</span>
            <span class="wbs-m">Act.</span>
            <span class="wbs-m wbs-date wbs-start">Start</span>
            <span class="wbs-m wbs-date">Finish</span>
            <span class="wbs-prog-head">Progress</span>
          </div>
          <WBSNode
            v-for="(node, i) in data.wbs_tree"
            :key="node.wbs_id"
            :node="node"
            :level="0"
            :index="i"
            :rollups="wbsRollups"
          />
        </div>
      </div>

      <!-- Progress -->
      <div v-if="opened.includes('progress')" v-show="tab === 'progress'" class="section section-full">
        <ProgressView :data="data" @jump="jumpToActivity" />
      </div>

      <!-- Health Check -->
      <div v-if="opened.includes('health')" v-show="tab === 'health'" class="section section-full">
        <HealthCheck
          :data="data"
          :annotations="annotations"
          @score="liveHealthScore = $event"
          @jump="jumpToActivity"
          @annotate="setAnnotation"
          @unannotate="removeAnnotationFor"
        />
      </div>

      <!-- Risk simulation (QSRA) -->
      <div v-if="opened.includes('risk')" v-show="tab === 'risk'" class="section section-full">
        <RiskView :data="data" @jump="jumpToActivity" />
      </div>

      <!-- What-if sandbox -->
      <div v-if="opened.includes('whatif')" v-show="tab === 'whatif'" class="section section-full">
        <WhatIfView :data="data" @jump="jumpToActivity" />
      </div>

      <!-- Working copy: a derived .xer with a listed set of edits. The source file's bytes
           are needed to write it, so a schedule restored from the browser's cache asks for
           the file again rather than pretending it has it. -->
      <div v-if="opened.includes('workingcopy')" v-show="tab === 'workingcopy'" class="section section-full">
        <WorkingCopyView :data="data" :file="currentFile" :notes="copyableNotes" @need-file="pickFile" @jump="jumpToActivity" />
      </div>

      <!-- Calendars -->
      <div v-if="opened.includes('calendars')" v-show="tab === 'calendars'" class="section section-full">
        <CalendarView :data="data" @jump="jumpToActivity" />
      </div>

      <!-- Raw table inspector -->
      <div v-if="opened.includes('tables')" v-show="tab === 'tables'" class="section section-full">
        <TableInspector :data="data" />
      </div>

      <!-- Compare -->
      <div v-if="opened.includes('compare')" v-show="tab === 'compare'" class="section section-full">
        <CompareView
          v-if="compareData"
          :current="data"
          :baseline="compareData"
          :baseline-filename="compareFilename"
          @jump="jumpToActivity"
          @reset="compareData = null"
        />
        <div v-else class="compare-entry">
          <header class="compare-entry__head">
            <h2>Compare against a previous snapshot</h2>
            <p class="subtitle">Diff this file against an earlier export of the same project — slipped dates, duration edits, float erosion, logic changes and critical-path movement. The current file stays loaded; the snapshot is only used for the diff.</p>
          </header>

          <div v-if="compare.phase === 'failed'" class="upload-error load-banner" role="alert">
            <span>{{ compare.error }}</span>
            <button class="btn-tiny-light" @click="dispatchCompare({ type: 'dismiss' })">Dismiss</button>
          </div>

          <div v-if="otherProjects.length && currentFile" class="compare-in-file">
            <h3>Other projects in this file</h3>
            <p class="compare-upload__note">An export often carries a baseline as a second project: compare against it directly.</p>
            <button v-for="p in otherProjects" :key="p.proj_id" class="btn-outline" :disabled="compareLoading" @click="compareProject(p)">Compare with {{ p.proj_short_name }} ({{ p.activities }} activities)</button>
          </div>

          <div class="compare-entry__cols">
          <!-- Snapshot register: monthly-cycle reviews shouldn't require carrying old
               .xer files around — save this month's parse now, diff against it next month. -->
          <div class="snap-register">
            <div class="snap-head">
              <h3>Snapshot register</h3>
              <button class="btn-outline snap-save" :disabled="snapshotSaving" @click="saveCurrentSnapshot">
                {{ snapshotSaving ? 'Saving…' : (snapshotJustSaved ? 'Saved ✓' : 'Save current file as snapshot') }}
              </button>
            </div>
            <p v-if="snapshots.length === 0" class="snap-empty">Nothing saved yet. Snapshots live in this browser only (IndexedDB) — nothing is uploaded anywhere.</p>
            <table v-else class="snap-table">
              <colgroup>
                <col class="c-proj"><col class="c-file"><col class="c-date">
                <col class="c-acts"><col class="c-saved"><col class="c-act">
              </colgroup>
              <thead><tr><th>Project</th><th>File</th><th class="num">Data date</th><th class="num">Activities</th><th class="num">Saved</th><th></th></tr></thead>
              <tbody>
                <tr v-for="snap in snapshots" :key="snap.id" :class="{ 'snap-other-proj': snap.proj !== data.project.proj_short_name }" :title="snap.proj !== data.project.proj_short_name ? 'Saved under a different internal project name — P6 short names often change per draft. Compare still works: activities are matched by code, not project name.' : ''">
                  <td class="code">{{ snap.proj }}</td>
                  <td class="snap-file" :title="snap.filename">{{ snap.filename }}</td>
                  <td class="num-cell">{{ snap.dataDate ? formatDate(snap.dataDate) : '—' }}</td>
                  <td class="num-cell">{{ snap.activities }}</td>
                  <td class="num-cell">{{ timeAgo(snap.savedAt) }}</td>
                  <td class="snap-actions-cell">
                    <div class="snap-actions">
                      <button class="btn-outline" @click="compareAgainstSnapshot(snap)">Compare</button>
                      <button aria-label="Delete snapshot" class="btn-forget" title="Delete snapshot" @click="removeSnapshot(snap)">&times;</button>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <div class="compare-upload">
          <h3 class="compare-upload__title">Or upload a file</h3>
          <div
            class="drop-zone"
            @dragover.prevent="compareDragOver = true"
            @dragleave="compareDragOver = false"
            @drop.prevent="handleCompareDrop"
            :class="{ active: compareDragOver }"
          >
            <input type="file" :accept="accept" @change="handleCompareFile" id="compareFileInput" />
            <label for="compareFileInput">
              <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                <path d="M12 5v14M5 12h14" />
              </svg>
              <span v-if="!compareLoading">{{ dropPrompt }}</span>
              <span v-else class="loading">{{ compare.note || 'Parsing schedule…' }}</span>
            </label>
          </div>
          <p class="compare-upload__note">{{ parserMode === 'local' ? 'Parsed on this computer: nothing is uploaded.' : 'Parsed on this computer: nothing is uploaded (a .mpp alone is converted on the server, in memory, and not stored).' }}</p>
          </div>
          </div>
        </div>
      </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script lang="ts">
import { defineComponent } from 'vue'
import WBSNode from './components/WBSNode.vue'
import XerlockMark from './components/XerlockMark.vue'
import CriticalPathGraph from './components/CriticalPathGraph.vue'
import GanttChart from './components/GanttChart.vue'
import HealthCheck from './components/HealthCheck.vue'
import CalendarView from './components/CalendarView.vue'
import ActivityTable from './components/ActivityTable.vue'
import ReviewView from './components/ReviewView.vue'
import TableInspector from './components/TableInspector.vue'
import ProgressView from './components/ProgressView.vue'
import CompareView from './components/CompareView.vue'
import RiskView from './components/RiskView.vue'
import WhatIfView from './components/WhatIfView.vue'
import WorkingCopyView from './components/WorkingCopyView.vue'
import { formatDate, formatHours, statusLabel, isMilestone, formatFloat, timeAgo } from './utils/format'
import { exportWorkbook, exportActivitiesCsv, exportReviewReport, downloadJson } from './utils/export'
import { runChecks, weightedScore, loadHealthConfig, loadHealthState } from './utils/healthChecks'
import { buildReviewDocument } from './utils/reviewDocument'
import { exportAssessmentDocx } from './utils/narrative'
import { loadLastFile, saveLastFile, clearLastFile, type LastFile, type StoredSchedule } from './utils/lastFile'
import { openNotes, saveAnnotation, removeAnnotation, setCallout, setStatus, setUnmatchedStatus, deleteUnmatched, relinkUnmatched, type Annotations, type CalloutOffset, type NoteSession, type NoteStatus, type NotesView, type Severity, type UnmatchedNote } from './utils/annotations'
import { listSnapshots, saveSnapshot, getSnapshotData, deleteSnapshot, type SnapshotMeta } from './utils/snapshots'
import { displayStart, displayEnd } from './utils/p6'
import { buildWbsRollups, type WbsRollup } from './utils/wbs'
import type { Activity, ProjectInFile } from './types/schedule'
import { parseSchedule, prepareParser, PARSER_MODE } from './utils/parseSchedule'
import { ACCEPT, DROP_PROMPT, unsupportedFileMessage } from './utils/source'
import { initialLoad, loadReducer, type LoadEvent } from './utils/loadMachine'
import { APP_VERSION } from './utils/workingCopy'

// Projects already opened in this browser (the first open starts on the review).
const SEEN_KEY = 'schedule-app:seen-projects'
function firstLook(proj: string): boolean {
  try {
    const seen: string[] = JSON.parse(localStorage.getItem(SEEN_KEY) || '[]')
    if (seen.includes(proj)) return false
    localStorage.setItem(SEEN_KEY, JSON.stringify([...seen, proj].slice(-200)))
    return true
  } catch {
    return false
  }
}

// Set while this tab shows a file, so a reload reopens it (sessionStorage: this tab only).
const SHOWING_FILE = 'xerlock:showing-file'

type Theme = 'light' | 'dark'

const PARSE_STAGES = [
  'Reading XER tables…',
  'Building the WBS tree…',
  'Computing the longest path…',
  'Laying out the Gantt…',
]

// Sepia/Slate/Clay/Ink were four variations of one light theme. They collapse into
// Light; anyone carrying a stored value for them lands there rather than on a broken
// picker. The storage key is unchanged.
function normaliseTheme(v: string | null): Theme {
  return v === 'dark' ? 'dark' : 'light'
}

function applyTheme(theme: Theme): void {
  // Light lives on :root directly; dark overrides via the attribute.
  if (theme === 'dark') document.documentElement.setAttribute('data-theme', 'dark')
  else document.documentElement.removeAttribute('data-theme')
}

export default defineComponent({
  name: 'App',
  components: { WBSNode, XerlockMark, CriticalPathGraph, GanttChart, HealthCheck, ProgressView, CompareView, CalendarView, TableInspector, ActivityTable, ReviewView, RiskView, WhatIfView, WorkingCopyView },
  data() {
    return {
      data: null as StoredSchedule | null,
      // The two "read a file" jobs (the schedule itself; the one to compare against) are
      // separate machines: each has its own progress line and its own error.
      load: initialLoad,
      compare: initialLoad,
      parserMode: PARSER_MODE,
      accept: ACCEPT,
      dropPrompt: DROP_PROMPT,
      dragOver: false,
      tab: 'gantt',
      exporting: false,
      // Read from IndexedDB in created(); null until then, or when nothing is kept.
      lastFile: null as LastFile | null,
      // False when this browser would not keep the last file: the landing page then
      // says it can't be reopened rather than promising it.
      lastFileKept: true,
      // The file the current schedule came from, to read another of its projects; null
      // when the schedule was reopened from this browser.
      currentFile: null as File | null,
      pendingJump: null as number | null,
      annotations: {} as Annotations,
      // Notes on activity codes that are not in the open file (listed on Review).
      unmatched: [] as UnmatchedNote[],
      noteSession: null as NoteSession | null,
      compareData: null as StoredSchedule | null,
      snapshots: [] as SnapshotMeta[],
      snapshotSaving: false,
      snapshotJustSaved: false,
      currentFilename: '',
      compareFilename: '',
      dismissedWarnings: [] as string[],
      theme: normaliseTheme(localStorage.getItem('schedule-app:theme')),
      jumpOrigin: null as string | null,
      CANVAS_TABS: ['gantt', 'story'],
      tabLabels: { review: 'Review', gantt: 'Gantt chart', story: 'Critical path', table: 'Activity table', wbs: 'WBS tree', progress: 'Progress', health: 'Health check', risk: 'Risk simulation', whatif: 'What-if', workingcopy: 'Working copy', calendars: 'Calendars', tables: 'Raw tables', compare: 'Compare' } as Record<string, string>,
      // Three jobs, not one row of nine: the programme, the analysis of it, and the
      // audit of the file it came from.
      navGroups: [
        { label: 'Programme', items: [
          { id: 'review', label: 'Review' },
          { id: 'gantt', label: 'Gantt chart' },
          { id: 'story', label: 'Critical path' },
          { id: 'progress', label: 'Progress' },
        ] },
        { label: 'Analysis', items: [
          { id: 'health', label: 'Health check' },
          { id: 'risk', label: 'Risk simulation' },
          { id: 'whatif', label: 'What-if' },
          { id: 'workingcopy', label: 'Working copy' },
          { id: 'compare', label: 'Compare' },
        ] },
        { label: 'Audit', items: [
          { id: 'table', label: 'Activity table' },
          { id: 'wbs', label: 'WBS tree' },
          { id: 'calendars', label: 'Calendars' },
          { id: 'tables', label: 'Raw tables' },
        ] },
      ],
      navOpen: false,
      // Wide screens: the sidebar can be put away for more chart; remembered.
      sidebarCollapsed: (() => { try { return localStorage.getItem('schedule-app:sidebar-collapsed') === '1' } catch { return false } })(),
      exportMenuOpen: false,
      // Reported up by HealthCheck so the score is visible from any view.
      // The views opened since this file was loaded. A view is built the first time it is
      // shown and then kept (switching back keeps its state); one never opened costs
      // nothing, which matters on a large file.
      opened: ['gantt'] as string[],
      // The Health check view's score once it is open (it follows edits to targets and weights).
      liveHealthScore: null as number | null,
      exportState: '',
      themeOptions: { light: 'Light', dark: 'Dark' } as Record<Theme, string>,
      compareDragOver: false,
    }
  },
  // The listeners are methods (bound once by Vue), so add and remove get the same reference.
  mounted() {
    // Standalone build: start loading Python now, while the user picks a file.
    prepareParser()
    document.addEventListener('mousedown', this.onShellDocClick)
    window.addEventListener('keydown', this.onShellKey)
  },
  beforeUnmount() {
    document.removeEventListener('mousedown', this.onShellDocClick)
    window.removeEventListener('keydown', this.onShellKey)
  },
  created() {
    applyTheme(this.theme)
    loadLastFile().then(f => {
      this.lastFile = f
      // This tab was showing a file before a reload: come back to it.
      let showing = false
      try { showing = sessionStorage.getItem(SHOWING_FILE) === '1' } catch { /* no session storage */ }
      if (f && showing && !this.data) this.reopenLastFile()
    })
  },
  watch: {
    tab(t: string) {
      if (!this.opened.includes(t)) this.opened.push(t)
    },
    sidebarCollapsed(v: boolean) {
      try { localStorage.setItem('schedule-app:sidebar-collapsed', v ? '1' : '0') } catch { /* not remembered */ }
    },
    theme(t: Theme) {
      applyTheme(t)
      try { localStorage.setItem('schedule-app:theme', t) } catch { /* storage unavailable */ }
    },
  },
  computed: {
    appVersion(): string { return APP_VERSION },
    // The release notes of the version running, so a reviewer can tie a figure to the code behind it.
    releaseUrl(): string { return `https://github.com/joaompfp/xerlock/releases/tag/v${APP_VERSION}` },
    // Open review notes, ready to become P6 notebook topics in a working copy. Keyed by
    // activity code, since that is what survives a re-export.
    copyableNotes(): { task_id: number; code: string; text: string }[] {
      if (!this.data) return []
      const codeById: Record<number, string> = {}
      for (const a of this.data.activities) codeById[a.task_id] = a.task_code
      return Object.entries(this.annotations as Annotations)
        .filter(([, n]) => n.status === 'open' && n.note.trim())
        .map(([id, n]) => ({ task_id: Number(id), code: codeById[Number(id)] || '', text: n.note.trim() }))
        .filter(n => n.code)
    },
    wbsRollups(): Map<number, WbsRollup> | null {
      return this.data ? buildWbsRollups(this.data.wbs_tree, this.data.activities) : null
    },
    // Shown on the Health check nav item from any view, so it is worked out here rather
    // than waiting for that view to be opened.
    healthScore(): number | null {
      if (this.liveHealthScore !== null) return this.liveHealthScore
      if (!this.data) return null
      const cfg = loadHealthConfig()
      return weightedScore(runChecks(this.data, cfg).results, cfg)
    },
    // The file's other projects, when it has more than one.
    otherProjects(): ProjectInFile[] {
      const all = this.data?.project.projects_in_file || []
      return all.length > 1 ? all.filter(p => p.proj_id !== this.data!.project.proj_id) : []
    },
    completeCount(): number {
      return this.data ? this.data.activities.filter(a => a.status === 'TK_Complete').length : 0
    },
    // What makes up the TF ≤ 0 count: imposed dates, missing logic and ALAP all put
    // activities at zero float without their being on the path that drives the finish.
    criticalTip(): string {
      if (!this.data) return ''
      const crit = this.data.activities.filter(a => a.is_critical)
      const neg = crit.filter(a => a.is_negative_float).length
      const alap = crit.filter(a => a.cstr_type === 'CS_ALAP' || a.cstr_type2 === 'CS_ALAP').length
      const open = crit.filter(a => !a.predecessors.length || !a.successors.length).length
      return `${crit.length} activities with total float ≤ 0. Of these, ${neg} have negative float, ` +
        `${alap} an ALAP constraint and ${open} an open end (no predecessor or no successor). ` +
        `The longest path (${this.data.project.total_longest_path}) is what drives the finish.`
    },
    healthScoreClass(): string {
      if (this.healthScore === null) return ''
      return this.healthScore >= 80 ? 'is-ok' : this.healthScore >= 60 ? 'is-near' : 'is-crit'
    },
    nearCritical(): Activity[] {
      if (!this.data) return []
      // Completed activities can't become critical — a watchlist entry for finished work
      // is pure noise to a reviewer.
      return this.data.activities
        .filter(a => a.status !== 'TK_Complete' && !a.is_critical && a.total_float_hrs != null && a.total_float_hrs > 0 && a.total_float_hrs <= 80)
        .sort((a, b) => a.total_float_hrs! - b.total_float_hrs!)
        .slice(0, 15)
    },
    loading(): boolean { return this.load.phase === 'parsing' },
    compareLoading(): boolean { return this.compare.phase === 'parsing' },
    uploadError(): string | null { return this.load.error },
    parsingMessage(): string {
      // A parser that reports real progress (the in-browser one) wins over the cycling hints.
      return this.load.note || PARSE_STAGES[this.load.stage % PARSE_STAGES.length]
    },
    visibleWarnings(): string[] {
      const ws = (this.data && this.data.warnings) || []
      return ws.filter(w => !this.dismissedWarnings.includes(w))
    },
    projectKey(): string | null {
      return this.data ? this.data.project.proj_short_name : null
    },
    annotationCount(): number {
      return Object.keys(this.annotations).length + this.unmatched.length
    },
  },
  methods: {
    /** Open the page's file picker (a view asks for it when it needs the bytes again). */
    pickFile(): void {
      const el = document.getElementById('fileInput') as HTMLInputElement | null
      el?.click()
    },
    onShellDocClick(e: MouseEvent) {
      if (this.exportMenuOpen && !(e.target as Element).closest('.tb-export')) this.exportMenuOpen = false
    },
    onShellKey(e: KeyboardEvent) {
      if (e.key !== 'Escape') return
      if (this.exportMenuOpen) this.exportMenuOpen = false
      else if (this.navOpen) this.navOpen = false
    },
    // A drop event always carries a dataTransfer; a file input always has a file list.
    async handleDrop(e: DragEvent) {
      this.dragOver = false
      const file = e.dataTransfer!.files[0]
      if (file) await this.uploadFile(file)
    },
    async handleFile(e: Event) {
      const file = (e.target as HTMLInputElement).files![0]
      if (file) await this.uploadFile(file)
    },
    async handleCompareDrop(e: DragEvent) {
      this.compareDragOver = false
      const file = e.dataTransfer!.files[0]
      if (file) await this.uploadCompareFile(file)
    },
    async saveCurrentSnapshot() {
      if (!this.data || this.snapshotSaving) return
      this.snapshotSaving = true
      try {
        await saveSnapshot(this.currentFilename || this.data.project.proj_short_name + '.xer', this.data)
        this.snapshots = await listSnapshots()
        this.snapshotJustSaved = true
        setTimeout(() => { this.snapshotJustSaved = false }, 1800)
      } catch {
        this.dispatchLoad({ type: 'dismiss' })
        alert('Could not save the snapshot (browser storage unavailable or full).')
      } finally {
        this.snapshotSaving = false
      }
    },
    async compareAgainstSnapshot(snap: SnapshotMeta) {
      const data = await getSnapshotData(snap.id)
      if (!data) {
        alert('This snapshot could not be loaded — it may have been deleted by the browser.')
        this.snapshots = await listSnapshots()
        return
      }
      this.compareData = data
      // formatDate(null) returns '--', so the fallback has to be chosen before formatting.
      this.compareFilename = `${snap.filename} (snapshot, ${snap.dataDate ? formatDate(snap.dataDate) : 'no data date'})`
    },
    async removeSnapshot(snap: SnapshotMeta) {
      if (!confirm(`Delete the snapshot of ${snap.filename}? It can't be recovered.`)) return
      await deleteSnapshot(snap.id)
      this.snapshots = await listSnapshots()
    },
    async handleCompareFile(e: Event) {
      const file = (e.target as HTMLInputElement).files![0]
      if (file) await this.uploadCompareFile(file)
    },
    async uploadCompareFile(file: File) {
      const refused = unsupportedFileMessage(file.name)
      if (refused) return this.failCompare(refused)
      const run = this.dispatchCompare({ type: 'start' })
      try {
        const parsed = await parseSchedule(file, text => this.dispatchCompare({ type: 'note', run, text }))
        // A newer comparison file replaced this one while it parsed: its result is stale.
        if (this.compare.run !== run) return
        this.compareData = parsed
        this.compareFilename = file.name
        this.dispatchCompare({ type: 'succeed', run })
      } catch (e) {
        this.dispatchCompare({ type: 'fail', run, message: 'Failed to parse: ' + (e as Error).message })
      }
    },
    async uploadFile(file: File, project?: number) {
      const refused = unsupportedFileMessage(file.name)
      if (refused) return this.failLoad(refused)
      const run = this.dispatchLoad({ type: 'start' })
      const stageTimer = setInterval(() => this.dispatchLoad({ type: 'tick', run }), 800)
      try {
        const parsed = await parseSchedule(file, text => this.dispatchLoad({ type: 'note', run, text }), project)
        // Another file was dropped while this one parsed: last drop wins, this result is stale.
        if (this.load.run !== run) return
        this.activateData(parsed, file.name)
        this.currentFile = file
        const kept = await saveLastFile(file.name, parsed)
        this.lastFileKept = !!kept
        if (kept) this.lastFile = kept
        this.dispatchLoad({ type: 'succeed', run })
      } catch (e) {
        this.dispatchLoad({ type: 'fail', run, message: `${(e as Error).message} — check the file is a P6 .xer export or a Microsoft Project XML or .mpp file, or try the sample project below.` })
      } finally {
        clearInterval(stageTimer)
      }
    },
    async loadSample(kind: 'xer' | 'xml' = 'xer') {
      // The bundled demo schedule (fully synthetic), as a P6 export or as Project would
      // save it — fetched from our own static assets and pushed through the exact same
      // upload path as a user file.
      try {
        const name = 'sample-schedule.' + kind
        const res = await fetch(import.meta.env.BASE_URL + name)
        const blob = await res.blob()
        await this.uploadFile(new File([blob], name))
      } catch {
        this.failLoad('Could not load the sample project.')
      }
    },
    // A failure that happens before any parsing starts still goes through the machine,
    // so there is one place errors are shown.
    failLoad(message: string) {
      const run = this.dispatchLoad({ type: 'start' })
      this.dispatchLoad({ type: 'fail', run, message })
    },
    failCompare(message: string) {
      const run = this.dispatchCompare({ type: 'start' })
      this.dispatchCompare({ type: 'fail', run, message })
    },
    // The only writers of the load machines. Each returns the run the event produced or
    // belongs to, which the caller passes back on every later event of the same job.
    dispatchLoad(event: LoadEvent): number {
      this.load = loadReducer(this.load, event)
      return this.load.run
    },
    dispatchCompare(event: LoadEvent): number {
      this.compare = loadReducer(this.compare, event)
      return this.compare.run
    },
    activateData(parsed: StoredSchedule, filename: string) {
      this.data = parsed
      this.currentFilename = filename
      // A reload of this tab comes back to the file (created() reads this).
      try { sessionStorage.setItem(SHOWING_FILE, '1') } catch { /* reload shows the landing page */ }
      // A project opened for the first time in this browser starts on the review (the
      // verdict, before any chart); after that it opens on the Gantt.
      this.tab = firstLook(parsed.project.proj_short_name) ? 'review' : 'gantt'
      this.opened = [this.tab]
      this.liveHealthScore = null
      const notes = openNotes(parsed, filename)
      this.noteSession = notes.session
      this.applyNotes(notes)
      this.dismissedWarnings = []
      this.compareData = null
      this.compareFilename = ''
      listSnapshots().then(list => { this.snapshots = list })
    },
    async openProject(projId: number) {
      if (this.currentFile) await this.uploadFile(this.currentFile, projId)
    },
    async compareProject(p: ProjectInFile) {
      if (!this.currentFile) return
      const run = this.dispatchCompare({ type: 'start' })
      try {
        const parsed = await parseSchedule(this.currentFile, text => this.dispatchCompare({ type: 'note', run, text }), p.proj_id)
        if (this.compare.run !== run) return
        this.compareData = parsed
        this.compareFilename = `${this.currentFilename} · ${p.proj_short_name}`
        this.dispatchCompare({ type: 'succeed', run })
      } catch (e) {
        this.dispatchCompare({ type: 'fail', run, message: 'Failed to parse: ' + (e as Error).message })
      }
    },
    reopenLastFile() {
      this.currentFile = null
      if (!this.lastFile) return
      this.activateData(this.lastFile.data, this.lastFile.filename)
    },
    async forgetLastFile() {
      await clearLastFile()
      this.lastFile = null
    },
    closeFile() {
      this.data = null
      // An old failure must not greet the next visit to the landing page.
      this.dispatchLoad({ type: 'dismiss' })
      this.dispatchCompare({ type: 'dismiss' })
      try { sessionStorage.removeItem(SHOWING_FILE) } catch { /* nothing to undo */ }
    },
    formatDate,
    formatHours,
    displayStart,
    displayEnd,
    statusLabel,
    isMilestone,
    formatFloat,
    timeAgo,
    dismissWarning(w: string) {
      this.dismissedWarnings.push(w)
    },
    jumpToActivity(taskId: number) {
      // Remember where the jump came from so the Gantt can offer a way back.
      this.jumpOrigin = this.tab !== 'gantt' ? this.tab : null
      this.tab = 'gantt'
      this.pendingJump = taskId
    },
    selectTab(t: string) {
      this.tab = t
      this.jumpOrigin = null
    },
    returnToOrigin() {
      if (this.jumpOrigin) {
        this.tab = this.jumpOrigin
        this.jumpOrigin = null
      }
    },
    exportLabel(idle: string) {
      if (this.exportState === 'working') return 'Generating…'
      if (this.exportState === 'done') return 'Saved ✓'
      return idle
    },
    slugName() {
      return (this.data!.project.proj_short_name || 'schedule')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '')
    },
    async doExport(fn: () => unknown) {
      if (this.exporting) return
      this.exporting = true
      this.exportState = 'working'
      try {
        await fn()
        this.exportState = 'done'
        setTimeout(() => { this.exportState = '' }, 2000)
      } catch (e) {
        this.exportState = ''
        // The .xlsx export lazy-loads ExcelJS as a separate chunk; if the page has been
        // open across a deploy, that chunk's content-hashed filename no longer exists on
        // the server (the old build was replaced) and the dynamic import 404s. A plain
        // "Export failed" message is misleading here — the fix is just reloading.
        const message = (e as Error).message
        const stale = /dynamically imported module|error loading dynamically imported module/i.test(message || '')
        if (stale) {
          if (confirm('XERlock was updated since you opened this page. Reload to get the latest version? (Your file will need to be re-opened.)')) {
            window.location.reload()
          }
        } else {
          alert('Export failed: ' + message)
        }
      } finally {
        this.exporting = false
      }
    },
    exportWorkbook,
    exportActivitiesCsv,
    exportReviewReport,
    /** The review document both exports read: one assessment, two renderings. */
    buildAssessment() {
      return buildReviewDocument(this.data!, loadHealthState(), this.annotations, this.unmatched)
    },
    async exportAssessmentReport() {
      await exportAssessmentDocx(this.buildAssessment())
    },
    exportReviewJson() {
      downloadJson(this.buildAssessment(), `${this.slugName()}-review.json`)
    },
    applyNotes(view: NotesView) {
      this.annotations = view.annotations
      this.unmatched = view.unmatched
    },
    // `status` rides on the same event as the text, so the four views between the editor and
    // here pass one event, not two.
    setAnnotation(taskId: number, patch: { severity: Severity | null; note: string; status?: NoteStatus }) {
      const s = this.noteSession
      if (!s) return
      const stored = this.annotations[taskId]
      // Only the status changed: leave the note's own "last updated" alone.
      let view = stored && stored.note === patch.note && stored.severity === patch.severity && patch.status
        ? { annotations: this.annotations, unmatched: this.unmatched }
        : saveAnnotation(s, taskId, patch)
      if (patch.status && view.annotations[taskId]?.status !== patch.status) view = setStatus(s, taskId, patch.status)
      this.applyNotes(view)
    },
    removeAnnotationFor(taskId: number) {
      if (this.noteSession) this.applyNotes(removeAnnotation(this.noteSession, taskId))
    },
    setUnmatchedNoteStatus(code: string, status: NoteStatus) {
      if (this.noteSession) this.applyNotes(setUnmatchedStatus(this.noteSession, code, status))
    },
    deleteUnmatchedNote(code: string) {
      if (this.noteSession) this.applyNotes(deleteUnmatched(this.noteSession, code))
    },
    /** Returns an error message for the Review page to show, or null when the note moved. */
    relinkUnmatchedNote(code: string, taskId: number): string | null {
      if (!this.noteSession) return 'No file is open.'
      const result = relinkUnmatched(this.noteSession, code, taskId)
      if ('error' in result) return result.error
      this.applyNotes(result)
      return null
    },
    setCalloutFor(taskId: number, callout: CalloutOffset | null) {
      if (this.noteSession) this.applyNotes(setCallout(this.noteSession, taskId, callout))
    },
  },
})
</script>

<style src="./styles/app-tokens.css"></style>
<style src="./styles/app-themes.css"></style>
<style src="./styles/app-base.css"></style>
<style src="./styles/app-upload.css"></style>
<style src="./styles/app-dashboard.css"></style>
<style src="./styles/app-tables.css"></style>
<style src="./styles/app-wbs.css"></style>
<style src="./styles/app-snapshots-and-filters.css"></style>
<style src="./styles/app-small-screens.css"></style>
<style src="./styles/app-shell.css"></style>
<style src="./styles/app-buttons.css"></style>
<style src="./styles/app-drawer.css"></style>
