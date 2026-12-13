<template>
  <section>
    <!-- A report section that opens and closes: the head row (title with its count, a one-line
         definition, the chevron) and the body. The look is styles/sections.css, shared by Compare and
         Health check; the open state belongs to the view, which keeps one per section so a link
         from elsewhere can open it. The root takes the view's own class (health-section,
         compare-section) and any ref or v-if the view puts on it. The definition is words while the
         Explain layer is on, and a "?" beside the head otherwise (it cannot sit inside the head's button). -->
    <div class="section-head-row">
      <button class="section-head" @click="$emit('toggle')">
        <span class="section-title"><slot name="title" /></span>
        <span v-if="hasHint && explain.on" class="section-hint"><slot name="hint" /></span>
        <span class="chevron" :class="{ open }">&rsaquo;</span>
      </button>
      <button v-if="hasHint && !explain.on" class="info-btn" type="button" :aria-expanded="tipOpen ? 'true' : 'false'" :aria-controls="tipId" @click="tipOpen = !tipOpen"><Icon name="help" :size="15" label="Explain" /></button>
    </div>
    <p v-if="hasHint && !explain.on && tipOpen" :id="tipId" class="section-hint-panel" role="note"><slot name="hint" /></p>
    <div v-if="open" class="section-body"><slot /></div>
  </section>
</template>

<script lang="ts">
import { defineComponent, inject } from 'vue'
import Icon from './Icon.vue'

let nextId = 0

export default defineComponent({
  name: 'CollapsibleSection',
  components: { Icon },
  props: { open: { type: Boolean, default: false } },
  emits: ['toggle'],
  setup() {
    return { explain: inject<{ on: boolean }>('explain', { on: true }) }
  },
  data() { return { tipOpen: false, tipId: 'section-tip-' + ++nextId } },
  computed: { hasHint(): boolean { return !!this.$slots.hint } },
})
</script>
