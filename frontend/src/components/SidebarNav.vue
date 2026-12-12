<template>
  <nav class="sb-nav">
    <template v-for="g in groups" :key="g.label">
      <div class="sb-group">{{ g.label }}</div>
      <button
        v-for="it in g.items"
        :key="it.id"
        class="sb-item"
        :class="{ active: tab === it.id }"
        @click="$emit('select', it.id)"
      >
        <span class="sb-item-label">{{ it.label }}</span>
        <span v-if="it.id === 'health' && healthScore !== null" class="sb-score" :class="healthScoreClass">{{ healthScore }}%</span>
        <span v-else-if="it.id === 'compare' && compareLoaded" class="sb-dot" title="An earlier file is loaded for comparison"></span>
      </button>
    </template>
  </nav>
</template>

<script lang="ts">
import { defineComponent, type PropType } from 'vue'
import type { NavGroup } from '../utils/navigation'

/** The grouped navigation: the programme views, the analysis views and the file-audit views,
 *  each group under its caption, with the health score and the compare marker beside theirs. */
export default defineComponent({
  name: 'SidebarNav',
  props: {
    groups: { type: Array as PropType<NavGroup[]>, required: true },
    tab: { type: String, required: true },
    healthScore: { type: Number as PropType<number | null>, default: null },
    healthScoreClass: { type: String, default: '' },
    /** An earlier file is loaded for comparison. */
    compareLoaded: { type: Boolean, default: false },
  },
  emits: { select: (_id: string) => true },
})
</script>
