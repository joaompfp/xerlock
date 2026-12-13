<template>
  <svg class="icon" :width="size" :height="size" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" :aria-hidden="label ? undefined : 'true'" :role="label ? 'img' : undefined" :aria-label="label || undefined">
    <title v-if="label">{{ label }}</title>
    <path :d="paths[name]" />
  </svg>
</template>

<script lang="ts">
import { defineComponent, type PropType } from 'vue'

// A handful of line icons for the toolbars and inline status marks, drawn on a 24-unit grid in the stroke
// of the surrounding text. Kept to one path each, so an icon is a single line here.
const PATHS = {
  'zoom-in': 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM20 20l-4.9-4.9M10.5 7.5v6M7.5 10.5h6',
  'zoom-out': 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM20 20l-4.9-4.9M7.5 10.5h6',
  fit: 'M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4',
  'expand-all': 'M7 5l5 5 5-5M7 13l5 5 5-5',
  'collapse-all': 'M7 11l5-5 5 5M7 19l5-5 5 5',
  'level-down': 'M7 9l5 5 5-5',
  'level-up': 'M7 15l5-5 5 5',
  link: 'M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1.2 1.2M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2',
  progress: 'M12 3v4l-5 4 7 3-2 3v4',
  baseline: 'M4 6h11v4H4zM9 14h11v4H9z',
  slip: 'M4 8v8M4 12h15M15 8l4 4-4 4',
  flag: 'M5 21V4M5 4h12l-2.5 4L17 12H5',
  pencil: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4',
  text: 'M5 7V5h14v2M12 5v14M9 19h6',
  today: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 2v4M12 18v4M2 12h4M18 12h4',
  fullscreen: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  print: 'M7 9V3h10v6M7 17H4v-7h16v7h-3M7 14h10v7H7z',
  bookmark: 'M6 3h12v18l-6-4-6 4z',
  help: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9.6 9.4a2.5 2.5 0 1 1 3.6 2.2c-.8.4-1.2 1-1.2 1.9M12 17h.01',
  check: 'M5 12.5l4.5 4.5L19 7',
  warn: 'M12 3.5L21 19H3zM12 10v4M12 16.5h.01',
  fail: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9 9l6 6M15 9l-6 6',
  external: 'M8 16L17 7M9 7h8v8',
  settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4v6M9 14v6',
  close: 'M6 6l12 12M18 6L6 18',
  arrow: 'M5 12h14M14 7l5 5-5 5',
  lock: 'M7 11V8a5 5 0 0 1 10 0v3M5 11h14v9H5z',
  unlock: 'M7 11V8a5 5 0 0 1 9.5-2M5 11h14v9H5z',
} as const

export type IconName = keyof typeof PATHS

export default defineComponent({
  name: 'Icon',
  props: {
    name: { type: String as PropType<IconName>, required: true },
    size: { type: Number, default: 15 },
    /** A name for assistive technology; without one the icon is decoration and is hidden from it. */
    label: { type: String, default: '' },
  },
  data() {
    return { paths: PATHS as Record<string, string> }
  },
})
</script>

<style scoped>
.icon { flex-shrink: 0; display: block; }
</style>
