<template>
    <div class="sb-theme" role="group" aria-label="Colour theme">
      <button v-for="(label, key) in options" :key="key" :class="{ active: theme === key }" @click="$emit('update:theme', key)">{{ label }}</button>
    </div>
</template>

<script lang="ts">
import { defineComponent, type PropType } from 'vue'

/** The colour-theme buttons; the parent applies and remembers the choice. */
export default defineComponent({
  name: 'ThemeSwitch',
  props: {
    theme: { type: String, required: true },
    options: { type: Object as PropType<Record<string, string>>, required: true },
  },
  emits: { 'update:theme': (_theme: any) => true },
})
</script>
