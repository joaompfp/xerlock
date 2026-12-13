<template>
  <span class="fb" aria-hidden="true">
    <i class="fb-mid"></i>
    <i v-if="d.side !== 'none'" class="fb-bar" :class="d.side === 'later' ? 'fb-slack' : 'fb-neg'" :style="d.side === 'later' ? { left: '50%', width: d.width + '%' } : { right: '50%', width: d.width + '%' }"></i>
  </span>
</template>

<script lang="ts">
import { defineComponent } from 'vue'
import { deltaSpan } from '../../utils/microcharts'

/** Total float as a bar out from zero: negative to the left in the failing colour, slack to the right in the warning
 *  colour (a lot of float is a finding too, not good news). Decoration beside the number, which stays in words. */
export default defineComponent({
  name: 'FloatBar',
  props: {
    days: { type: Number, required: true },
    /** The largest float, in either direction, in the list this bar belongs to. */
    maxAbs: { type: Number, required: true },
  },
  computed: { d() { return deltaSpan(this.days, this.maxAbs) } },
})
</script>

<style scoped>
.fb { position: relative; display: inline-block; width: 72px; height: 8px; vertical-align: middle; margin-right: 8px; background: var(--panel-2); border-radius: 2px; }
.fb-mid { position: absolute; left: 50%; top: -1px; bottom: -1px; width: 1px; background: var(--ink-3); }
.fb-bar { position: absolute; top: 1px; height: 6px; border-radius: 1px; }
.fb-neg { background: var(--crit); }
.fb-slack { background: var(--near); }
</style>
