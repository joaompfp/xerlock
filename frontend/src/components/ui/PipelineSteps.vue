<template>
  <ol class="pipe" aria-label="How the working copy was made">
    <li v-for="(s, i) in steps" :key="i" class="pipe-step" :class="{ 'pipe-ok': s.ok }">
      <span class="pipe-main"><Icon v-if="s.ok" name="check" :size="13" label="Verified" />{{ s.label }}</span>
      <span v-if="s.sub" class="pipe-sub">{{ s.sub }}</span>
    </li>
  </ol>
</template>

<script lang="ts">
import { defineComponent, type PropType } from 'vue'
import Icon from '../Icon.vue'

export interface PipelineStep { label: string; sub?: string; ok?: boolean }

/** A few steps in order, each a box joined to the next by an arrow: what went in, what was done, what came out and what
 *  checked it. The words are the content; the arrows only say "then". */
export default defineComponent({
  name: 'PipelineSteps',
  components: { Icon },
  props: { steps: { type: Array as PropType<PipelineStep[]>, required: true } },
})
</script>

<style scoped>
.pipe { display: flex; flex-wrap: wrap; align-items: stretch; gap: 0; margin: 0 0 var(--space-3); padding: 0; list-style: none; }
.pipe-step { position: relative; display: flex; flex-direction: column; gap: 2px; margin-right: 22px; padding: 6px 12px; border: 1px solid var(--line); border-radius: var(--radius-sm); background: var(--panel); font: var(--text-small); }
.pipe-step:not(:last-child)::after { content: "→"; content: "→" / ""; position: absolute; right: -19px; top: 50%; transform: translateY(-50%); color: var(--ink-3); }
.pipe-ok { border-color: var(--ok); }
.pipe-main { display: inline-flex; align-items: center; gap: 5px; font-weight: 600; color: var(--ink); }
.pipe-ok .icon { color: var(--ok); }
.pipe-sub { font-family: var(--font-mono); font-size: 11px; color: var(--ink-3); }
</style>
