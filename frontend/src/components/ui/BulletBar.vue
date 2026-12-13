<template>
  <svg class="bullet" viewBox="0 0 100 8" preserveAspectRatio="none" role="img" :aria-label="label">
    <rect class="bullet-track" x="0" y="1" width="100" height="6" rx="1" />
    <rect class="bullet-fill" :class="{ fail: b.fail }" x="0" y="1" :width="b.fill * 100" height="6" rx="1" />
    <rect class="bullet-tick" :x="b.tick * 100 - 0.6" y="0" width="1.2" height="8" />
  </svg>
</template>

<script lang="ts">
import { defineComponent, type PropType } from 'vue'
import { bullet } from '../../utils/microcharts'

/** A value against its target: a bar to the value and a tick at the target. The bar is the failing colour with a
 *  hatch while it is on the wrong side, so the colour is not the only signal. The numbers stay beside it as words. */
export default defineComponent({
  name: 'BulletBar',
  props: {
    value: { type: Number, required: true },
    target: { type: Number, required: true },
    cmp: { type: String as PropType<'lte' | 'gte'>, required: true },
    unit: { type: String as PropType<'pct' | 'ratio'>, default: 'pct' },
    /** The words for assistive technology, e.g. "8.3% against a limit of 5%". */
    label: { type: String, required: true },
  },
  computed: { b() { return bullet(this.value, this.target, this.cmp, this.unit) } },
})
</script>

<style scoped>
.bullet { display: block; width: 100%; height: 8px; }
.bullet-track { fill: var(--chip); }
.bullet-fill { fill: var(--ok); }
.bullet-fill.fail { fill: var(--crit); }
.bullet-tick { fill: var(--ink); }
</style>
