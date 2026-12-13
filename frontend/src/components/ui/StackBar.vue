<template>
  <div class="stack" role="img" :aria-label="label">
    <span v-for="s in segs" :key="s.key" class="stack-seg" :class="s.cls" :style="{ width: s.share + '%' }" :title="s.title"></span>
    <i v-if="tick != null" class="stack-tick" :style="{ left: tick + '%' }" :title="tickTitle"></i>
  </div>
</template>

<script lang="ts">
import { defineComponent, type PropType } from 'vue'

export interface StackSegment { key: string; share: number; cls: string; title: string }

/** Parts of a whole as one bar, with an optional target tick. The parts are the caller's (it has their
 *  colours and names); this only lays them out. Counts and percentages stay beside it as words. */
export default defineComponent({
  name: 'StackBar',
  props: {
    segs: { type: Array as PropType<StackSegment[]>, required: true },
    /** Where a target sits on the bar, in percent. */
    tick: { type: Number as PropType<number | null>, default: null },
    tickTitle: { type: String, default: '' },
    label: { type: String, required: true },
  },
})
</script>

<style scoped>
/* The bars are colour: a printed or saved page must keep it. */
* { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.stack { position: relative; display: flex; height: 10px; border-radius: 2px; background: var(--chip); overflow: visible; }
.stack-seg { display: block; height: 100%; }
.stack-seg:first-child { border-radius: 2px 0 0 2px; }
.stack-tick { position: absolute; top: -3px; bottom: -3px; width: 2px; margin-left: -1px; background: var(--ink); }
.seg-ok { background: var(--ok); }
.seg-near { background: var(--near); }
.seg-crit { background: var(--crit); }
.seg-mute { background: var(--ink-3); }
</style>
