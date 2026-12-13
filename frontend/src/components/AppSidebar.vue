<template>
  <!-- Grouped navigation. Replaces a flat row of nine tabs, which gave the programme views, the
       analysis views and the file-audit views equal billing. -->
  <aside class="sidebar" :class="{ open }" id="app-sidebar">
    <div class="sb-brand">
      <a class="sb-logo" href="https://github.com/joaompfp/xerlock" target="_blank" rel="noopener" title="XERlock on GitHub">
        <XerlockMark :size="22" surface="var(--nav)" />
        <span>XERlock</span>
      </a>
      <span class="sb-readonly" title="Reviews never change the file you loaded and nothing is stored. A working copy is a separate, derived file that you ask for.">read-only</span>
      <button class="sb-collapse" title="Hide the sidebar" aria-label="Hide the sidebar" @click="$emit('collapse')">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 7l-5 5 5 5M18 7l-5 5 5 5"/></svg>
      </button>
    </div>

    <SidebarProject :recalculated="recalculated" :project="project" :activity-count="activityCount" :complete-count="completeCount" :critical-tip="criticalTip" />

    <SidebarNav
      :groups="groups"
      :tab="tab"
      :health-score="healthScore"
      :health-score-class="healthScoreClass"
      :compare-loaded="compareLoaded"
      @select="id => $emit('select', id)"
    />

    <div class="sb-footer">
      <!-- The open view's legend, when it has one (the Gantt teleports its own here). -->
      <div id="sb-legend"></div>
      <ExportMenu
        :open="exportMenuOpen"
        :annotation-count="annotationCount"
        :exporting="exporting"
        :export-state="exportState"
        :recalc-export="recalcExport"
        @update:open="v => $emit('update:exportMenuOpen', v)"
        @export="kind => $emit('export', kind)"
      />
      <ThemeSwitch :theme="theme" :options="themeOptions" @update:theme="t => $emit('update:theme', t)" />
      <button class="sb-load" @click="$emit('close-file')">Load another file</button>
      <!-- Same notice as the upload screen, so it stays reachable while the app is in use. -->
      <p class="sb-legal">
        <a :href="releaseUrl" target="_blank" rel="noopener" title="Release notes for this version">v{{ appVersion }}</a> <DevDot :available="devAvailable" @load="$emit('dev-load')" /> AGPL-3.0 &middot; Based on XERlock by joaompfp &middot;
        <a href="https://github.com/joaompfp/xerlock" target="_blank" rel="noopener">source</a>
      </p>
    </div>
  </aside>
</template>

<script lang="ts">
import { defineComponent, type PropType } from 'vue'
import XerlockMark from './XerlockMark.vue'
import SidebarProject from './SidebarProject.vue'
import SidebarNav from './SidebarNav.vue'
import ExportMenu, { type ExportKind } from './ExportMenu.vue'
import ThemeSwitch from './ThemeSwitch.vue'
import DevDot from './DevDot.vue'
import type { NavGroup } from '../utils/navigation'
import type { ProjectSummary } from '../types/schedule'

/** The app's left column: the brand, the project card, the navigation, and the file and
 *  display controls. Everything it shows is handed in and every action is an event, so the
 *  shell owns the state (which view, which theme, what is being exported). */
export default defineComponent({
  name: 'AppSidebar',
  components: { XerlockMark, SidebarProject, SidebarNav, ExportMenu, ThemeSwitch, DevDot },
  props: {
    /** Slid in over the page on a narrow screen. */
    open: { type: Boolean, default: false },
    project: { type: Object as PropType<ProjectSummary>, required: true },
    activityCount: { type: Number, required: true },
    completeCount: { type: Number, required: true },
    criticalTip: { type: String, required: true },
    groups: { type: Array as PropType<NavGroup[]>, required: true },
    tab: { type: String, required: true },
    healthScore: { type: Number as PropType<number | null>, default: null },
    healthScoreClass: { type: String, default: '' },
    compareLoaded: { type: Boolean, default: false },
    annotationCount: { type: Number, default: 0 },
    exportMenuOpen: { type: Boolean, default: false },
    exporting: { type: Boolean, default: false },
    exportState: { type: String as PropType<'idle' | 'working' | 'done'>, default: 'idle' },
    /** Recalculate mode is on: the export menu says what the files will say about it. */
    recalculated: { type: Boolean, default: false },
    recalcExport: { type: String as PropType<'' | 'recalculated' | 'file'>, default: '' },
    theme: { type: String, required: true },
    themeOptions: { type: Object as PropType<Record<string, string>>, required: true },
    releaseUrl: { type: String, required: true },
    appVersion: { type: String, required: true },
    /** The server offers the developer-only test programmes: the dot after the version becomes a button. */
    devAvailable: { type: Boolean, default: false },
  },
  emits: {
    collapse: () => true,
    select: (_id: string) => true,
    export: (_kind: ExportKind) => true,
    'update:exportMenuOpen': (_open: boolean) => true,
    'update:theme': (_theme: any) => true,
    'close-file': () => true,
    'dev-load': () => true,
  },
})
</script>
