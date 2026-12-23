<template>
  <div class="app">
    <UploadScreen
      v-if="!data"
      :last-file="lastFile"
      :loading="loading"
      :upload-error="uploadError"
      :parsing-message="parsingMessage"
      :accept="accept"
      :drop-prompt="dropPrompt"
      :app-version="appVersion"
      :release-url="releaseUrl"
      :parser-mode="parserMode"
      :last-file-kept="lastFileKept"
      :dev-available="!!devProgrammes"
      @file="uploadFile"
      @dev-load="loadDevProgrammes"
      @sample="loadSample"
      @reopen="reopenLastFile"
      @forget="forgetLastFile"
    />

    <!-- Dashboard -->
    <div v-else class="app-shell" :class="{ 'sb-collapsed': sidebarCollapsed }">
      <AppSidebar
        :open="navOpen"
        :project="data.project"
        :activity-count="data.activities.length"
        :complete-count="completeCount"
        :critical-tip="criticalTip"
        :groups="navGroups"
        :tab="tab"
        :health-score="healthScore"
        :health-score-class="healthScoreClass"
        :compare-loaded="!!compareData"
        :annotation-count="annotationCount"
        v-model:export-menu-open="exportMenuOpen"
        :exporting="exporting"
        :export-state="exportState"
        :recalculated="recalcState === 'on'"
        :recalc-export="recalcExport"
        v-model:theme="theme"
        :theme-options="themeOptions"
        :release-url="releaseUrl"
        :app-version="appVersion"
        :dev-available="!!devProgrammes"
        @dev-load="loadDevProgrammes"
        @collapse="sidebarCollapsed = true"
        @select="id => { selectTab(id); navOpen = false }"
        @export="runExport"
        @close-file="closeFile"
      />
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
          <button class="explain-toggle" :class="{ on: explain.on }" :aria-pressed="explain.on ? 'true' : 'false'" title="Show the one-line definitions under each section" @click="toggleExplain"><Icon name="help" :size="15" /><span>Explain</span></button>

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

      <StartHere v-if="startHere" @go="startHereGo" @dismiss="dismissStartHere" />

      <!-- Opening another project of this file can fail; the schedule stays open, so the
           reason has to be shown here and not only on the (hidden) landing page. -->
      <div v-if="load.phase === 'failed'" class="upload-error load-banner" role="alert">
        <span>{{ load.error }}</span>
        <button class="btn-tiny-light" @click="dispatchLoad({ type: 'dismiss' })">Dismiss</button>
      </div>

      <RecalcBanner
        :state="recalcState"
        :differing="recalcDiffering"
        :version="appVersion"
        :shown-in="recalculatedViewNames"
        :busy="recalcBusy"
        :error="recalcError"
        @on="setRecalculated(true)"
        @off="setRecalculated(false)"
      />

      <!-- The settings every date on these three views was computed under; the other views carry the line in their own content. -->
      <CalcSettingsLine v-if="calcLineTabs.includes(tab)" :project="dataFor(tab).project" class="calc-line-view" />

      <div v-if="visibleWarnings.length" class="parse-warnings">
        <div v-for="(w, i) in visibleWarnings" :key="i" class="parse-warning">
          <span>{{ w }}</span>
          <button aria-label="Dismiss" class="warning-dismiss" @click="dismissWarning(w)" title="Dismiss">&times;</button>
        </div>
      </div>

      <!-- Review: the one page to forward -->
      <div v-if="opened.includes('review')" v-show="tab === 'review'" class="section section-full">
        <ReviewView
          :data="dataFor('review')"
          :recalc-on="recalcState === 'on'"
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
          :data="dataFor('gantt')"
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
          :activities="dataFor('story').activities"
          :visible="tab === 'story'"
          :annotations="annotations"
          :project-name="data.project.proj_short_name"
          @annotate="setAnnotation"
          @unannotate="removeAnnotationFor"
        />
      </div>
      <div v-if="opened.includes('story')" v-show="tab === 'story'" class="section cp-below-section">
        <NearCriticalWatchlist :activities="nearCritical" />
      </div>

      <!-- Activity Table -->
      <div v-if="opened.includes('table')" v-show="tab === 'table'" class="section">
        <ActivityTable
          :data="dataFor('table')"
          :annotations="annotations"
          @jump="jumpToActivity"
          @export-view="(list: Activity[]) => doExport(() => exportActivitiesCsv(dataFor('table')!, list, slugName() + '-filtered.csv'))"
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

      <!-- Resources use the file's stored dates and quantities in either calculation mode. -->
      <div v-if="opened.includes('resources') && resourceModel" v-show="tab === 'resources'" class="section section-full">
        <ResourcesView :data="data" :model="resourceModel" :busy="loading" @sample="loadSample('resources')" />
      </div>

      <!-- Health Check -->
      <div v-if="opened.includes('health')" v-show="tab === 'health'" class="section section-full">
        <HealthCheck
          :data="dataFor('health')"
          :stored-data="data"
          :annotations="annotations"
          @score="liveHealthScore = $event"
          @jump="jumpToActivity"
          @annotate="setAnnotation"
          @unannotate="removeAnnotationFor"
        />
      </div>

      <!-- Risk simulation (QSRA) -->
      <div v-if="opened.includes('risk')" v-show="tab === 'risk'" class="section section-full">
        <RiskView :data="dataFor('risk')" @jump="jumpToActivity" />
      </div>

      <!-- What-if sandbox -->
      <div v-if="opened.includes('whatif')" v-show="tab === 'whatif'" class="section section-full">
        <WhatIfView :data="dataFor('whatif')" @jump="jumpToActivity" />
      </div>

      <!-- Working copy: a derived .xer with a listed set of edits. The source file's bytes
           are needed to write it, so a schedule restored from the browser's cache asks for
           the file again rather than pretending it has it. -->
      <div v-if="opened.includes('workingcopy')" v-show="tab === 'workingcopy'" class="section section-full">
        <WorkingCopyView :data="data" :file="currentFile" :notes="copyableNotes" @need-file="pickFile" @jump="jumpToActivity" />
      </div>

      <!-- Document: the programme as openCPM's native document, edited by logged operations in the worker. -->
      <div v-if="opened.includes('document')" v-show="tab === 'document'" class="section section-full">
        <DocumentView :file="currentFile" :project-id="data.project.proj_id" @need-file="pickFile" />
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
        <p v-if="compareData && recalcState === 'on'" class="recalc-note">
          <strong>Both files are shown with their own stored values, not XERlock's recalculation.</strong>
          Recalculate is on elsewhere in the app, but a comparison sets one file's stored dates against the other's; a recalculated date set against a stored one would not be a like-for-like difference.
        </p>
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
import UploadScreen from './components/UploadScreen.vue'
import AppSidebar from './components/AppSidebar.vue'
import type { ExportKind } from './components/ExportMenu.vue'
import { NAV_GROUPS, TAB_LABELS, CANVAS_TABS } from './utils/navigation'
import CriticalPathGraph from './components/CriticalPathGraph.vue'
import GanttChart from './components/GanttChart.vue'
import HealthCheck from './components/HealthCheck.vue'
import CalendarView from './components/CalendarView.vue'
import ActivityTable from './components/ActivityTable.vue'
import RecalcBanner from './components/RecalcBanner.vue'
import CalcSettingsLine from './components/CalcSettingsLine.vue'
import NearCriticalWatchlist from './components/NearCriticalWatchlist.vue'
import Icon from './components/Icon.vue'
import StartHere from './components/StartHere.vue'
import { shouldShowStartHere, markStartHereDone } from './utils/startHere'
import { readExplain, writeExplain, foldAfterFirstFile } from './utils/explain'
import recalcMode from './mixins/recalcMode'
import ReviewView from './components/ReviewView.vue'
import TableInspector from './components/TableInspector.vue'
import ProgressView from './components/ProgressView.vue'
import ResourcesView from './components/ResourcesView.vue'
import { readResources, resourceAssignmentsKey, type ResourceData } from './utils/resources'
import CompareView from './components/CompareView.vue'
import RiskView from './components/RiskView.vue'
import WhatIfView from './components/WhatIfView.vue'
import WorkingCopyView from './components/WorkingCopyView.vue'
import DocumentView from './components/DocumentView.vue'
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
import { fetchDevProgrammes, loadDevProgrammes, storedDevKey, takeDevKeyFromHash, type DevProgrammes } from './utils/devProgrammes'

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
  mixins: [recalcMode],
  components: { Icon, StartHere, RecalcBanner, CalcSettingsLine, NearCriticalWatchlist, UploadScreen, AppSidebar, WBSNode, CriticalPathGraph, GanttChart, HealthCheck, ProgressView, ResourcesView, CompareView, CalendarView, TableInspector, ActivityTable, ReviewView, RiskView, WhatIfView, WorkingCopyView, DocumentView },
  provide() {
    return { explain: this.explain, [resourceAssignmentsKey]: (taskId: number) => this.resourceModel?.byTask.get(taskId) ?? [] }
  },
  data() {
    return {
      /** The views whose own content does not carry the 'Calculated under' line. */
      calcLineTabs: ['table', 'gantt', 'story'],
      /** The Explain layer (utils/explain.ts): provided to every section and InfoTip. */
      explain: { on: readExplain(localStorage) },
      /** The "Start here" row, after the sample is opened for the first time (utils/startHere.ts). */
      startHere: false,
      data: null as StoredSchedule | null,
      // The two "read a file" jobs (the schedule itself; the one to compare against) are
      // separate machines: each has its own progress line and its own error.
      load: initialLoad,
      compare: initialLoad,
      parserMode: PARSER_MODE,
      accept: ACCEPT,
      dropPrompt: DROP_PROMPT,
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
      CANVAS_TABS,
      tabLabels: TAB_LABELS,
      navGroups: NAV_GROUPS,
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
      exportState: 'idle' as 'idle' | 'working' | 'done',
      devProgrammes: null as DevProgrammes | null,
      themeOptions: { light: 'Light', dark: 'Dark' } as Record<Theme, string>,
      compareDragOver: false,
    }
  },
  // The listeners are methods (bound once by Vue), so add and remove get the same reference.
  mounted() {
    // Standalone build: start loading Python now, while the user picks a file.
    prepareParser()
    // The developer-only test programmes: opened once as <site>/#dev=<key>, kept in this browser, and offered
    // only if the server accepts the key. Without a key the page does not even ask.
    if (takeDevKeyFromHash(window.location.hash, localStorage)) history.replaceState(null, '', window.location.pathname + window.location.search)
    fetchDevProgrammes(storedDevKey(localStorage)).then(d => { this.devProgrammes = d })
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
    resourceModel(): ResourceData | null { return this.data ? readResources(this.data) : null },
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
      return this.dataFor('story').activities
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
    /** True when this file is now the open programme: false when it was refused, failed to read, or a later file replaced it. */
    async uploadFile(file: File, project?: number): Promise<boolean> {
      const refused = unsupportedFileMessage(file.name)
      if (refused) { this.failLoad(refused); return false }
      const run = this.dispatchLoad({ type: 'start' })
      const stageTimer = setInterval(() => this.dispatchLoad({ type: 'tick', run }), 800)
      try {
        const parsed = await parseSchedule(file, text => this.dispatchLoad({ type: 'note', run, text }), project)
        // Another file was dropped while this one parsed: last drop wins, this result is stale.
        if (this.load.run !== run) return false
        this.activateData(parsed, file.name)
        this.currentFile = file
        const kept = await saveLastFile(file.name, parsed)
        this.lastFileKept = !!kept
        if (kept) this.lastFile = kept
        this.dispatchLoad({ type: 'succeed', run })
        return true
      } catch (e) {
        this.dispatchLoad({ type: 'fail', run, message: `${(e as Error).message} — check the file is a P6 .xer export or a Microsoft Project XML or .mpp file, or try the sample project below.` })
        return false
      } finally {
        clearInterval(stageTimer)
      }
    },
    async loadSample(kind: 'xer' | 'xml' | 'resources' = 'xer') {
      // Synthetic demos use the same local parser as a file the user chooses.
      try {
        const name = kind === 'resources' ? 'sample-resources.xer' : 'sample-schedule.' + kind
        const res = await fetch(import.meta.env.BASE_URL + name)
        if (!res.ok) throw new Error('Sample unavailable')
        const blob = await res.blob()
        if (await this.uploadFile(new File([blob], name))) {
          this.startHere = kind !== 'resources' && shouldShowStartHere(localStorage)
          if (kind === 'resources') this.selectTab('resources')
        }
      } catch {
        this.failLoad('Could not load the sample project.')
      }
    },
    // A failure that happens before any parsing starts still goes through the machine,
    // so there is one place errors are shown.
    // Developer-only: the current programme and its baseline from the server's disk, loaded the way a
    // file the user picked is, and the comparison opened. See backend/devprogrammes.py.
    async loadDevProgrammes() {
      const key = storedDevKey(localStorage)
      if (!this.devProgrammes || !key) return
      try {
        const both = await loadDevProgrammes(this.devProgrammes, key, {
          loadCurrent: file => this.uploadFile(file),
          loadBaseline: file => this.uploadCompareFile(file),
        })
        if (both) this.selectTab('compare')
      } catch (e) {
        this.failLoad((e as Error).message)
      }
    },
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
      this.resetRecalculated()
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
    startHereGo(tab: string) {
      this.dismissStartHere()
      this.selectTab(tab)
    },
    dismissStartHere() {
      this.startHere = false
      markStartHereDone(localStorage)
    },
    toggleExplain() {
      this.explain.on = !this.explain.on
      writeExplain(localStorage, this.explain.on)
    },
    closeFile() {
      this.explain.on = foldAfterFirstFile(localStorage)
      this.startHere = false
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
    slugName() {
      return (this.data!.project.proj_short_name || 'schedule')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '')
    },
    // What each export button means: the sidebar says which was asked for, this does it.
    runExport(kind: ExportKind) {
      const data = this.exportData()
      const jobs: Record<ExportKind, () => unknown> = {
        'review-notes': () => exportReviewReport(data, this.annotations, this.unmatched),
        'review-report': () => exportReviewReport(data, this.annotations, this.unmatched),
        workbook: () => exportWorkbook(data),
        assessment: this.exportAssessmentReport,
        json: this.exportReviewJson,
      }
      return this.doExport(jobs[kind])
    },
    async doExport(fn: () => unknown) {
      if (this.exporting) return
      this.exporting = true
      this.exportState = 'working'
      try {
        await fn()
        this.exportState = 'done'
        setTimeout(() => { this.exportState = 'idle' }, 2000)
      } catch (e) {
        this.exportState = 'idle'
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
      return buildReviewDocument(this.exportData(), loadHealthState(), this.annotations, this.unmatched)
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
<style src="./styles/app-dock.css"></style>
