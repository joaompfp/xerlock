<template>
  <section>
    <!-- A report section that opens and closes: the head row (title with its count, a one-line
         hint, the chevron) and the body. The look is styles/sections.css, shared by Compare and
         Health check; the open state belongs to the view, which keeps one per section so a link
         from elsewhere can open it. The root takes the view's own class (health-section,
         compare-section) and any ref or v-if the view puts on it. -->
    <button class="section-head" @click="$emit('toggle')">
      <span class="section-title"><slot name="title" /></span>
      <span class="section-hint"><slot name="hint" /></span>
      <span class="chevron" :class="{ open }">&rsaquo;</span>
    </button>
    <div v-if="open" class="section-body"><slot /></div>
  </section>
</template>

<script lang="ts">
import { defineComponent } from 'vue'

export default defineComponent({
  name: 'CollapsibleSection',
  props: { open: { type: Boolean, default: false } },
  emits: ['toggle'],
})
</script>
