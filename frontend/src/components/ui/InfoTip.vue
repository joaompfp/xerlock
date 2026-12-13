<template>
  <span v-if="explain.on && !folded" class="info-inline"><slot /></span>
  <span v-else class="info-tip">
    <button class="info-btn" type="button" :aria-expanded="open ? 'true' : 'false'" :aria-controls="id" @click.stop="open = !open"><Icon name="help" :size="15" label="Explain" /></button>
    <span v-if="open" :id="id" class="info-panel" role="note"><slot /></span>
  </span>
</template>

<script lang="ts">
import { defineComponent, inject } from 'vue'
import Icon from '../Icon.vue'

let nextId = 0

/** A definition that is words when the Explain layer is on and a "?" that opens the same words in place
 *  when it is off. In place, not a floating tooltip: it works on touch and for a keyboard, and what it
 *  says is never lost. Errors and warnings do not go in one. */
export default defineComponent({
  name: 'InfoTip',
  components: { Icon },
  /** Always behind the "?", whatever the Explain layer says: for words that are never the point of the page. */
  props: { folded: { type: Boolean, default: false } },
  setup() {
    return { explain: inject<{ on: boolean }>('explain', { on: true }) }
  },
  data() { return { open: false, id: 'info-tip-' + ++nextId } },
})
</script>
