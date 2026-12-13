<template>
  <div class="start-here" role="region" aria-label="Where to start">
    <span class="start-label">Start here</span>
    <button v-for="s in steps" :key="s.tab" class="start-chip" @click="$emit('go', s.tab)"><Icon :name="s.icon" :size="14" />{{ s.label }}</button>
    <button class="start-close" aria-label="Dismiss" @click="$emit('dismiss')"><Icon name="close" :size="14" /></button>
  </div>
</template>

<script lang="ts">
import { defineComponent } from 'vue'
import Icon, { type IconName } from './Icon.vue'

/** After the sample is first opened: three places worth looking at, in the order a reviewer would. */
export default defineComponent({
  name: 'StartHere',
  components: { Icon },
  emits: { go: (_tab: string) => true, dismiss: () => true },
  data() {
    const steps: { tab: string; label: string; icon: IconName }[] = [
      { tab: 'review', label: 'Review', icon: 'flag' },
      { tab: 'health', label: 'Health check', icon: 'check' },
      { tab: 'gantt', label: 'Gantt', icon: 'baseline' },
    ]
    return { steps }
  },
})
</script>

<style scoped>
.start-here { display: flex; align-items: center; flex-wrap: wrap; gap: var(--space-2); margin-bottom: var(--space-4); padding: 6px 10px; border: 1px solid var(--line); border-radius: var(--radius-sm); background: var(--panel-2); }
.start-label { font: var(--text-micro); text-transform: uppercase; letter-spacing: 0.06em; color: var(--ink-3); margin-right: 4px; }
.start-chip { display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border: 1px solid var(--line); border-radius: 14px; background: var(--panel); color: var(--ink); font: var(--text-small); cursor: pointer; }
.start-chip:hover { border-color: var(--accent); color: var(--accent); }
.start-close { margin-left: auto; display: inline-flex; padding: 4px; background: transparent; border: none; border-radius: 50%; color: var(--ink-3); cursor: pointer; }
.start-close:hover { color: var(--ink); background: var(--chip); }
</style>
