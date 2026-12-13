<template>
  <span class="delta" aria-hidden="true">
    <i class="delta-mid"></i>
    <i v-if="d.side !== 'none'" class="delta-bar" :class="d.side === 'later' ? 'delta-later' : 'delta-earlier'" :style="d.side === 'later' ? { left: '50%', width: d.width + '%' } : { right: '50%', width: d.width + '%' }"></i>
  </span>
</template>

<script lang="ts">
import { defineComponent } from 'vue'
import { deltaSpan } from '../../utils/microcharts'

/** A signed move as a bar out from a centre line: later to the right in the failing colour, earlier to the left in the
 *  good one. It is decoration beside the number, which stays in words (hence hidden from assistive technology). */
export default defineComponent({
  name: 'DeltaBar',
  props: {
    value: { type: Number, required: true },
    /** The largest magnitude in the list this bar belongs to, so the bars are comparable. */
    maxAbs: { type: Number, required: true },
  },
  computed: { d() { return deltaSpan(this.value, this.maxAbs) } },
})
</script>

<style scoped>
.delta { position: relative; display: inline-block; width: 64px; height: 8px; vertical-align: middle; margin-right: 6px; background: var(--panel-2); border-radius: 2px; }
.delta-mid { position: absolute; left: 50%; top: -1px; bottom: -1px; width: 1px; background: var(--ink-3); }
.delta-bar { position: absolute; top: 1px; height: 6px; border-radius: 1px; }
.delta-later { background: var(--crit); }
.delta-earlier { background: var(--ok); }
</style>
