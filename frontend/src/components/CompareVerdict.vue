<template>
  <!-- Neutral words for the move; green only when the finish came in AND the logic that
       drove it largely survived. When the programme was re-sequenced, an earlier finish
       is a re-plan, not recovered time, and the banner says so beside the number. -->
  <div class="cmp-verdict" :class="verdictClass">
    <div class="verdict-main">
      <span class="verdict-label">Project finish</span>
      <span class="verdict-dates">{{ formatDate(baseFinish) }} <span class="verdict-arrow">→</span> {{ formatDate(curFinish) }}</span>
      <span class="verdict-delta">{{ finishDelta > 0 ? '+' : '' }}{{ finishDelta }}d</span>
      <span class="verdict-word">{{ finishDelta > 0 ? 'later' : finishDelta < 0 ? 'earlier' : 'unchanged' }}</span>
      <span v-for="c in chips" :key="c" class="verdict-chip">{{ c }}</span>
    </div>
    <div class="verdict-sub">
      <template v-if="ddAdvance === 0">Data date unchanged ({{ formatDate(curDataDate) }}) &middot; </template>
      <template v-else-if="ddAdvance !== null">Data date {{ ddAdvance > 0 ? 'advanced' : 'moved back' }} {{ Math.abs(ddAdvance) }}d ({{ formatDate(baseDataDate) }} → {{ formatDate(curDataDate) }}) &middot; </template>
      {{ datesMoved }} finish date{{ datesMoved === 1 ? '' : 's' }} moved &middot; {{ durationEdits }} duration edit{{ durationEdits === 1 ? '' : 's' }}
    </div>
  </div>
</template>

<script lang="ts">
import { defineComponent, type PropType } from 'vue'
import { formatDate } from '../utils/format'

/** The headline of Compare: where the project finish went, and what to make of it. Neutral words
 *  for the move; green only when the finish came in and the logic that drove it largely survived. */
export default defineComponent({
  name: 'CompareVerdict',
  props: {
    finishDelta: { type: Number, required: true },
    /** 'v-slip' | 'v-gain' | 'v-hold': what colour the banner takes. */
    verdictClass: { type: String, required: true },
    /** Reasons the move is a re-plan rather than progress. */
    chips: { type: Array as PropType<string[]>, default: () => [] },
    baseFinish: { type: String as PropType<string | null>, default: null },
    curFinish: { type: String as PropType<string | null>, default: null },
    baseDataDate: { type: String as PropType<string | null>, default: null },
    curDataDate: { type: String as PropType<string | null>, default: null },
    ddAdvance: { type: Number as PropType<number | null>, default: null },
    datesMoved: { type: Number, required: true },
    durationEdits: { type: Number, required: true },
  },
  methods: { formatDate },
})
</script>

<style scoped>
.cmp-verdict { padding: var(--space-4); border-bottom: 1px solid var(--gray-300); }
.cmp-verdict.v-slip { background: var(--crit-tint); }
.cmp-verdict.v-gain { background: var(--ok-tint); }
.cmp-verdict.v-hold { background: var(--gray-100); }
.verdict-main { display: flex; align-items: baseline; gap: var(--space-3); flex-wrap: wrap; }
.verdict-label { font: var(--text-micro); text-transform: uppercase; letter-spacing: 0.05em; color: var(--gray-700); }
.verdict-dates { font-family: var(--font-mono); font-size: 19px; font-weight: 600; color: var(--ink); }
.verdict-arrow { color: var(--gray-500); }
.verdict-delta { font-family: var(--font-mono); font-size: 27px; font-weight: 800; }
.v-slip .verdict-delta, .v-slip .verdict-word { color: var(--crit); }
.v-gain .verdict-delta, .v-gain .verdict-word { color: var(--ok); }
.v-hold .verdict-delta, .v-hold .verdict-word { color: var(--gray-700); }
.verdict-word { font-weight: 700; }
.verdict-chip { font: var(--text-small); font-weight: 600; color: var(--ink); background: var(--panel); border: 1px solid var(--gray-300); border-radius: 12px; padding: 1px 9px; }
.verdict-sub { font: var(--text-small); color: var(--gray-700); margin-top: 2px; }
</style>
