<template>
  <div v-if="state === 'on'" class="recalc-banner" role="status">
    <strong>Recalculated by XERlock v{{ version }}</strong>
    <span>stored dates differ in {{ differing }} {{ differing === 1 ? 'activity' : 'activities' }}</span>
    <InfoTip>
      <span class="recalc-legend">Values marked <span class="recalc-val">like this</span> are XERlock's, not the file's; <span class="recalc-val differs">filled</span> where the file's stored value was wrong. Hover for what the file stored, or add the "As stored" columns to the Activity table.</span>
      <span class="recalc-where"> Shown recalculated in: {{ shownIn }}. Every other view shows the file's own values.</span>
    </InfoTip>
    <span class="recalc-actions"><button class="btn-tiny-light" @click="$emit('off')">Show the file's values</button></span>
  </div>
  <div v-else-if="state === 'offer'" class="recalc-banner offer" role="status">
    <strong>The dates stored in this file are out of date</strong>
    <span>They differ from a recalculation in {{ differing }} {{ differing === 1 ? 'activity' : 'activities' }}: it was probably exported without a recalculation (F9) in P6.</span>
    <span class="recalc-actions"><button class="btn-tiny-light" :disabled="busy" @click="$emit('on')">{{ busy ? 'Recalculating…' : 'Recalculate' }}</button></span>
  </div>
  <div v-if="error" class="parse-warning"><span>Could not recalculate: {{ error }}</span></div>
</template>

<script lang="ts">
import { defineComponent, type PropType } from 'vue'
import InfoTip from './ui/InfoTip.vue'

/** The persistent notice of Recalculate mode: when the file's stored dates are out of date it offers to
 *  recalculate; once recalculated it says so on every view, names the views that show recalculated
 *  values, and explains the marking. Nothing is recalculated without this being visible. */
export default defineComponent({
  name: 'RecalcBanner',
  components: { InfoTip },
  props: {
    state: { type: String as PropType<'off' | 'offer' | 'on'>, required: true },
    differing: { type: Number, default: 0 },
    version: { type: String, default: '' },
    shownIn: { type: String, default: '' },
    busy: { type: Boolean, default: false },
    error: { type: String, default: '' },
  },
  emits: { on: () => true, off: () => true },
})
</script>
