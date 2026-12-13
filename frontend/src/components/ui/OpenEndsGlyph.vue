<template>
  <svg class="oe" width="26" height="12" viewBox="0 0 26 12" role="img" :aria-label="label">
    <line x1="6" y1="6" x2="20" y2="6" />
    <circle cx="5" cy="6" r="3.2" :class="openStart ? 'oe-open' : 'oe-closed'" />
    <circle cx="21" cy="6" r="3.2" :class="openFinish ? 'oe-open' : 'oe-closed'" />
  </svg>
</template>

<script lang="ts">
import { defineComponent } from 'vue'

/** An activity as a line between its two ends: a filled dot where it is tied into the logic, a hollow one where it is
 *  not. The word beside it says the same; the glyph shows which end at a glance down a long list. */
export default defineComponent({
  name: 'OpenEndsGlyph',
  props: { openStart: { type: Boolean, default: false }, openFinish: { type: Boolean, default: false } },
  computed: {
    label(): string {
      return this.openStart && this.openFinish ? 'Start and finish are not tied in' : this.openStart ? 'Start is not tied in' : this.openFinish ? 'Finish is not tied in' : 'Tied in at both ends'
    },
  },
})
</script>

<style scoped>
.oe { vertical-align: middle; margin-right: 6px; }
.oe line { stroke: var(--ink-3); stroke-width: 1.6; }
.oe-closed { fill: var(--ink-2); stroke: var(--ink-2); stroke-width: 1.6; }
.oe-open { fill: var(--panel); stroke: var(--crit); stroke-width: 1.8; }
</style>
