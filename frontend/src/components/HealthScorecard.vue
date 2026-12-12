<template>
  <div class="hc-results">
    <template v-if="failing.length">
      <div class="hc-group-label">Failing ({{ failing.length }})</div>
      <p class="hc-lost-summary">{{ lostSummary }}</p>
      <div class="hc-fail-grid">
        <button
          v-for="item in failing"
          :key="item.key"
          class="hc-fail-card"
          :class="{ clickable: item.section, major: isMajorFailure(item) }"
          @click="item.section && $emit('open-section', item.section)"
          :title="item.tip"
        >
          <div class="hc-fail-value">{{ item.display }}</div>
          <div class="hc-fail-name">{{ item.label }}</div>
          <div class="hc-fail-target">{{ item.rateText }} &middot; target {{ item.targetText }}</div>
          <div v-if="item.detail" class="hc-fail-target">{{ item.detail }}</div>
          <div class="hc-fail-points">−{{ fmtPoints(item.lost) }} pts &middot; weight {{ item.weight }}</div>
        </button>
      </div>
    </template>

    <div v-if="passing.length" class="hc-pass-row">
      <span class="hc-group-label">Passing</span>
      <button
        v-for="item in passing"
        :key="item.key"
        class="hc-pass-pill"
        :class="{ clickable: item.section }"
        @click="item.section && $emit('open-section', item.section)"
        :title="item.tip"
      >
        <b>{{ item.display }}</b>{{ item.label }}<span v-if="item.detail" class="hc-pass-detail"> &middot; {{ item.detail }}</span>
      </button>
    </div>

    <p v-for="c in excluded" :key="c.key" class="hc-footnote">
      {{ c.source }} {{ c.label }} — {{ naReasons[c.key] || c.naReason || 'not checkable in this file' }}
    </p>
  </div>
</template>

<script lang="ts">
import { defineComponent, type PropType } from 'vue'
import { fmtPoints, type CheckDef, type ScorecardItem, type SectionKey } from '../utils/healthChecks'

/** The Health check's verdict: failures as cards, the passes as a quiet strip, and what
 *  could not be checked as footnotes. Presentational: the view owns the scoring. */
export default defineComponent({
  name: 'HealthScorecard',
  props: {
    failing: { type: Array as PropType<ScorecardItem[]>, required: true },
    passing: { type: Array as PropType<ScorecardItem[]>, required: true },
    excluded: { type: Array as PropType<CheckDef[]>, required: true },
    lostSummary: { type: String, required: true },
    naReasons: { type: Object as PropType<Record<string, string>>, required: true },
  },
  emits: { 'open-section': (_key: SectionKey) => true },
  computed: {
    // Failures that cost at least 60% of the worst one get the loud treatment; a wall of
    // identical red cards hides which one to fix first.
    majorLoss(): number {
      return (this.failing[0]?.lost ?? 0) * 0.6
    },
  },
  methods: {
    isMajorFailure(item: ScorecardItem): boolean {
      return item.lost >= this.majorLoss
    },
    fmtPoints,
  },
})
</script>

<style scoped>
.hc-results { padding: var(--space-3) var(--space-4); border-bottom: 1px solid var(--line); }
.hc-fail-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: var(--space-2); margin-bottom: var(--space-4); }
.hc-fail-card { text-align: left; border: 1px solid var(--line); border-left: 3px solid var(--crit); background: var(--panel); border-radius: var(--radius-md); padding: var(--space-3); cursor: pointer; }
.hc-fail-card.major { border-color: var(--crit); background: var(--crit-soft); }
.hc-fail-card:hover { border-color: var(--crit); background: var(--panel-2); }
.hc-fail-value { font-family: var(--font-mono); font-size: 26px; font-weight: 700; color: var(--crit); line-height: 1.1; }
.hc-fail-points { font-family: var(--font-mono); font-size: 11px; font-weight: 700; color: var(--crit); margin-top: 4px; }
.hc-lost-summary { margin: 0 0 var(--space-2); font: var(--text-small); color: var(--ink-2); }
.hc-pass-detail { color: var(--ink-3); font-weight: 400; }
.hc-fail-name { font: var(--text-small); font-weight: 600; color: var(--ink); margin-top: 2px; }
.hc-fail-target { font-family: var(--font-mono); font-size: 10px; color: var(--ink-3); margin-top: 2px; }
.hc-pass-row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.hc-pass-row .hc-group-label { margin-bottom: 0; margin-right: 2px; }
.hc-pass-pill { display: inline-flex; align-items: baseline; gap: 5px; border: 1px solid var(--line); background: var(--panel); border-radius: 14px; padding: 2px 10px; cursor: pointer; font-size: 11px; color: var(--ink-3); }
.hc-pass-pill:hover { border-color: var(--ok); color: var(--ink-2); }
.hc-pass-pill b { font-family: var(--font-mono); font-size: 11px; font-weight: 700; color: var(--ok); }
.hc-footnote { font-family: var(--font-mono); font-size: 10px; color: var(--ink-3); margin-top: var(--space-3); }
.hc-footnote + .hc-footnote { margin-top: 2px; }
</style>
