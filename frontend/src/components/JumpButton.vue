<template>
  <button class="to-gantt" title="Show in Gantt" @click.stop="$emit('jump')"><Icon name="external" :size="13" label="Show in Gantt" /></button>
</template>

<script lang="ts">
import { defineComponent } from 'vue'
import Icon from './Icon.vue'

/** The small "show this activity in the Gantt" control at the end of a table row: an icon that has a name
 *  for assistive technology, in place of a text arrow whose look depended on the font. */
export default defineComponent({
  name: 'JumpButton',
  components: { Icon },
  emits: { jump: () => true },
})
</script>
