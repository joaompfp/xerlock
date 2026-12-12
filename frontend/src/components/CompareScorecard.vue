<template>
  <!-- Counts read in a neutral ink; only the longest-path figure carries colour, so the
       alarm, when there is one, has one place to point. Each card states its rule. -->
  <div class="scorecard">
    <div class="score-item" title="Activities present in both files, by activity code"><div class="score-count">{{ matched }}</div><div class="score-label">Matched</div></div>
    <div class="score-item" title="Activity codes only in the current file"><div class="score-count">{{ added }}</div><div class="score-label">Added</div></div>
    <div class="score-item" title="Activity codes only in the earlier file"><div class="score-count">{{ removed }}</div><div class="score-label">Removed</div></div>
    <div class="score-item" :class="stabilityClass" :title="`Of the ${stability.baseCount} activities on the earlier file's longest path, ${stability.retained} are on the current one (both computed the same way, from each file's own flags)`"><div class="score-count">{{ stability.retained }}<small>/{{ stability.baseCount }}</small></div><div class="score-label">Longest path kept</div></div>
    <div v-if="execIndex" class="score-item" :class="beiClass" :title="beiTitle"><div class="score-count">{{ execIndex.bei.toFixed(2) }}</div><div class="score-label">BEI vs earlier file</div></div>
    <div class="score-item" title="Matched activities whose original duration was edited"><div class="score-count">{{ durationEdits }}</div><div class="score-label">Duration edits</div></div>
    <div class="score-item" title="Matched activities whose total float fell by one working day or more (on the activity's own calendar)"><div class="score-count">{{ floatErosion }}</div><div class="score-label">Float down ≥ 1d</div></div>
    <div class="score-item" :title="`Matched activities whose predecessor links changed: ${linkTotals.added} links added, ${linkTotals.removed} removed`"><div class="score-count">{{ logicEdits }}</div><div class="score-label">Logic edited <span class="score-sub">+{{ linkTotals.added }} / −{{ linkTotals.removed }} links</span></div></div>
  </div>
  <p class="stability-note">
    {{ stability.retained }} of the {{ stability.baseCount }} activities on the earlier file's longest path are still on it ({{ stability.pct }}%) &middot;
    {{ stability.newlyCritical }} joined it &middot; {{ stability.dropped }} left it
    <span v-if="stability.driverChanged"> &middot; the activity driving the finish changed</span>
  </p>
</template>

<script lang="ts">
import { defineComponent, type PropType } from 'vue'
import type { ExecutionIndex, Stability } from '../utils/compareChecks'

/** The row of counts under the verdict, and the line about the longest path. Counts read in a
 *  neutral ink; only the longest-path figure carries colour, so the alarm has one place to point. */
export default defineComponent({
  name: 'CompareScorecard',
  props: {
    matched: { type: Number, required: true },
    added: { type: Number, required: true },
    removed: { type: Number, required: true },
    stability: { type: Object as PropType<Stability>, required: true },
    stabilityClass: { type: String, default: '' },
    execIndex: { type: Object as PropType<ExecutionIndex | null>, default: null },
    beiClass: { type: String, default: '' },
    beiTitle: { type: String, default: '' },
    durationEdits: { type: Number, required: true },
    floatErosion: { type: Number, required: true },
    logicEdits: { type: Number, required: true },
    linkTotals: { type: Object as PropType<{ added: number; removed: number }>, required: true },
  },
})
</script>

<style scoped>
.scorecard { display: flex; flex-wrap: wrap; gap: 1px; background: var(--gray-300); border-bottom: 1px solid var(--gray-300); }
.score-item { flex: 1; min-width: 110px; background: var(--white); padding: var(--space-3); text-align: center; }
.score-item.pass .score-count { color: var(--ok); }
.score-item.fail .score-count { color: var(--crit); }
.score-item.warn .score-count { color: var(--near); }
.score-count small { font-size: 14px; font-weight: 600; color: var(--ink-3); }
.score-sub { display: block; text-transform: none; letter-spacing: 0; font-family: var(--font-mono); color: var(--ink-3); margin-top: 2px; }
.score-count { font-family: var(--font-mono); font-size: 23px; font-weight: 700; }
.score-label { font: var(--text-micro); color: var(--gray-700); text-transform: uppercase; letter-spacing: 0.03em; }
</style>
