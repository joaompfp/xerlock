<template>
  <div class="hc-results">
    <template v-if="failing.length">
      <div class="hc-group-label">Failing ({{ failing.length }})</div>
      <div class="hc-score-bar" role="group" aria-label="Where the 100 points went">
        <button v-for="item in costly" :key="item.key" class="hc-score-seg" :style="{ width: item.lost + '%' }" :title="item.label + ': −' + fmtPoints(item.lost) + ' pts'" :aria-label="item.label + ', ' + fmtPoints(item.lost) + ' points lost'" @click="item.section && $emit('open-section', item.section)">
          <span v-if="item.lost >= 12">{{ item.label }}</span>
        </button>
        <span class="hc-score-kept" :style="{ width: Math.max(0, 100 - failingLost) + '%' }"><span>{{ fmtPoints(Math.max(0, 100 - failingLost)) }} of 100 kept</span></span>
      </div>
      <p class="hc-lost-summary sr-only">{{ lostSummary }}</p>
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
          <BulletBar v-if="item.bar" class="hc-bullet" :value="item.bar.value" :target="item.bar.target" :cmp="item.bar.cmp" :unit="item.bar.unit" :label="item.rateText + ', target ' + item.targetText" />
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
import BulletBar from './ui/BulletBar.vue'
import { fmtPoints, type CheckDef, type ScorecardItem, type SectionKey } from '../utils/healthChecks'

/** The Health check's verdict: failures as cards, the passes as a quiet strip, and what
 *  could not be checked as footnotes. Presentational: the view owns the scoring. */
export default defineComponent({
  name: 'HealthScorecard',
  components: { BulletBar },
  props: {
    failing: { type: Array as PropType<ScorecardItem[]>, required: true },
    passing: { type: Array as PropType<ScorecardItem[]>, required: true },
    excluded: { type: Array as PropType<CheckDef[]>, required: true },
    lostSummary: { type: String, required: true },
    naReasons: { type: Object as PropType<Record<string, string>>, required: true },
  },
  emits: { 'open-section': (_key: SectionKey) => true },
  computed: {
    /** Points lost to the failing checks: the width of the red part of the bar, of 100. */
    /** The failing checks that cost points: a check with no weight costs none and has no part of the bar (its card still shows). */
    costly(): ScorecardItem[] { return this.failing.filter(c => c.lost > 0) },
    failingLost(): number { return this.failing.reduce((t, c) => t + c.lost, 0) },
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
.hc-bullet { margin: 6px 0 2px; }
/* The 100 points as one bar: what each failing check cost, and what is left. A segment opens its section. */
.hc-score-bar { display: flex; height: 22px; margin: 0 0 var(--space-3); border-radius: var(--radius-sm); overflow: hidden; background: var(--chip); }
.hc-score-seg { flex: none; box-sizing: border-box; min-width: 0; padding: 0; border: none; box-shadow: inset -1px 0 0 var(--panel); background: repeating-linear-gradient(135deg, var(--crit) 0 6px, color-mix(in srgb, var(--crit) 78%, var(--panel)) 6px 12px); color: var(--on-solid); font: 600 11px/22px var(--font-ui); text-align: left; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; cursor: pointer; }
.hc-score-seg:hover { filter: brightness(1.08); }
.hc-score-seg span { display: block; padding: 0 6px; overflow: hidden; text-overflow: ellipsis; }
.hc-score-kept { flex: none; background: var(--ok-soft); color: var(--ok); font: 600 11px/22px var(--font-ui); padding: 0 8px; overflow: hidden; white-space: nowrap; }
.sr-only { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }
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
