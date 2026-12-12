<template>
  <!-- Looks like the "·" between the version and the licence. Where the server offers the test
       programmes it is a button (the cursor changes, the tooltip says what it does); everywhere else
       it is plain text and nothing on the page differs. -->
  <button v-if="available" type="button" class="dev-dot" title="Load the test programmes" aria-label="Load the test programmes" @click="$emit('load')">&middot;</button>
  <template v-else>&middot;</template>
</template>

<script lang="ts">
import { defineComponent } from 'vue'

export default defineComponent({
  name: 'DevDot',
  props: { available: { type: Boolean, default: false } },
  emits: { load: () => true },
})
</script>

<style scoped>
/* Indistinguishable from the text around it until it is hovered. */
.dev-dot { all: unset; cursor: pointer; font: inherit; color: inherit; padding: 0 1px; }
.dev-dot:hover, .dev-dot:focus-visible { color: var(--accent); }
.dev-dot:focus-visible { outline: 1px dotted currentColor; outline-offset: 2px; }
</style>
