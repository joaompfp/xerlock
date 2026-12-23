<template>
  <details v-if="targets.length" class="resource-capacity-editor">
    <summary>Configure capacity</summary>
    <div class="resource-capacity-fields">
      <label class="resource-select capacity-target">Capacity resource
        <select v-model="selection">
          <option v-for="r in targets" :key="r.id" :value="r.id">{{ r.code }}: {{ r.name }}</option>
        </select>
      </label>
      <label class="resource-select capacity-override">Manual Max Units / Time
        <input :key="id" type="number" min="0" max="1000000000" step="any" :value="overrides.get(id) ?? ''"
          :disabled="!calendarName" :placeholder="fileLimit || 'None'" aria-describedby="capacity-override-hint" @change="changeLimit">
      </label>
    </div>
    <p id="capacity-override-hint" class="resource-caption" v-if="calendarName">
      {{ calendarName }} · {{ limitBasis }}.
      Blank uses the file. The override applies only to this review and keeps the resource calendar.
    </p>
    <p id="capacity-override-hint" class="resource-caption" v-else>Capacity unknown. The resource needs a working calendar before a limit can be used.</p>
  </details>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { formatQuantity, type Resource, type ResourceCapacityDefinition } from '../utils/resources'

const props = defineProps<{
  targets: Resource[]
  overrides: Map<string, number>
  definitions: Map<string, ResourceCapacityDefinition>
  calendarNames: Map<string, string>
  selectedResource: string | null
}>()
const emit = defineEmits<{ limit: [resourceId: string, value: number | null] }>()
const selection = ref(props.selectedResource ?? '')
const id = computed(() => props.targets.some(r => r.id === selection.value) ? selection.value : props.targets[0]?.id ?? '')
watch(() => props.selectedResource, r => { if (r != null) selection.value = r })
watch(id, value => { selection.value = value }, { immediate: true })
const definition = computed(() => props.definitions.get(id.value))
const calendarName = computed(() => props.calendarNames.get(definition.value?.calendarId ?? ''))
const fileLimit = computed(() => {
  const known = definition.value?.limits.filter(r => r.maximum != null) ?? []
  if (!known.length) return null
  if (definition.value?.limits.length !== 1) return null
  return formatQuantity(known[0].maximum)
})
const limitBasis = computed(() => fileLimit.value != null ? `XER limit: ${fileLimit.value}`
  : definition.value?.limits.some(r => r.maximum != null) ? 'Dated XER limits' : 'No readable XER limit')
function changeLimit(event: Event) {
  const input = event.target as HTMLInputElement
  if (!input.reportValidity()) return
  emit('limit', id.value, input.value === '' ? null : input.valueAsNumber)
}
</script>
