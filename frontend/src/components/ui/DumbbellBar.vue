<template>
  <span class="db" role="img" :aria-label="label">
    <i class="db-link" :class="late ? 'db-late' : 'db-ok'" :style="{ left: Math.min(a, b) + '%', width: Math.abs(b - a) + '%' }"></i>
    <i class="db-from" :style="{ left: a + '%' }"></i>
    <i class="db-to" :class="late ? 'db-late' : 'db-ok'" :style="{ left: b + '%' }"></i>
  </span>
</template>

<script lang="ts">
import { defineComponent } from 'vue'
import { axisPct } from '../../utils/microcharts'

/** A move between two dates on a shared axis: a hollow mark where it was meant to be, a filled one where it is now,
 *  joined by a line that is the failing colour when later. The dates stay beside it as words. */
export default defineComponent({
  name: 'DumbbellBar',
  props: {
    from: { type: Number, required: true },
    to: { type: Number, required: true },
    min: { type: Number, required: true },
    max: { type: Number, required: true },
    late: { type: Boolean, default: false },
    label: { type: String, required: true },
  },
  computed: {
    a(): number { return axisPct(this.from, this.min, this.max) },
    b(): number { return axisPct(this.to, this.min, this.max) },
  },
})
</script>

<style scoped>
/* The bars are colour: a printed or saved page must keep it. */
* { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.db { position: relative; display: block; width: 100%; min-width: 90px; height: 14px; }
.db::before { content: ""; position: absolute; left: 0; right: 0; top: 6px; height: 2px; background: var(--chip); }
.db-link { position: absolute; top: 5px; height: 4px; border-radius: 2px; }
.db-ok { background: var(--ok); }
.db-late { background: var(--crit); }
.db-from, .db-to { position: absolute; top: 2px; width: 10px; height: 10px; margin-left: -5px; border-radius: 50%; box-sizing: border-box; }
.db-from { background: var(--panel); border: 2px solid var(--ink-2); }
.db-to { border: 2px solid var(--panel); }
.db-to.db-ok { background: var(--ok); }
.db-to.db-late { background: var(--crit); }
</style>
