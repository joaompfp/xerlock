<template>
  <CalcSettingsLine :project="project" />
  <div v-if="lines.length" class="recalc-note" role="note">
    <strong>{{ lines[0] }}</strong>
    <span v-for="l in lines.slice(1)" :key="l" class="rn-line">{{ ' ' + l }}</span>
    <span v-if="health" class="rn-line">{{ ' ' }}Checks that read dates, float or critical flags ran on these values; the Recalculation and Critical Path Test sections describe the file as exported. These counts and percentages are marked at view level, here, not value by value.</span>
  </div>
</template>

<script lang="ts">
import { defineComponent, type PropType } from 'vue'
import type { Schedule } from '../types/schedule'
import { provenanceStatement } from '../utils/recalcMode'
import CalcSettingsLine from './CalcSettingsLine.vue'

/** The statement, inside a view's own content, that its values are XERlock's: it travels with the view
 *  when it is printed or saved as HTML, where the app's banner does not. */
export default defineComponent({
  name: 'RecalcNote',
  components: { CalcSettingsLine },
  props: {
    project: { type: Object as PropType<Schedule['project']>, required: true },
    /** The Health check: say which of its sections describe the file as exported. */
    health: { type: Boolean, default: false },
  },
  computed: { lines(): string[] { return provenanceStatement(this.project) } },
})
</script>
