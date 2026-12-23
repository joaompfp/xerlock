<template>
  <div class="dock-resources" aria-label="Assignments">
    <table class="dock-rel" aria-label="Resource assignments">
      <thead><tr><th scope="col">Resource</th><th scope="col">Unit</th><th scope="col" class="num">Planned</th>
        <th scope="col" class="num">Actual</th><th scope="col" class="num">Remaining</th><th scope="col">Status</th></tr></thead>
      <tbody>
        <tr v-for="(row, i) in assignments" :key="i">
          <th scope="row" class="assignment-name"><span class="dock-id">{{ row.resource.code }}</span>
            <span v-if="row.resource.name !== row.resource.code"> {{ row.resource.name }}</span></th>
          <td>{{ row.resource.unit ?? '--' }}</td>
          <td class="num">{{ formatQuantity(row.quantities.planned) }}</td>
          <td class="num">{{ formatQuantity(row.quantities.actual) }}</td>
          <td class="num">{{ formatQuantity(row.quantities.remaining) }}</td>
          <td>{{ status(row.quantities) }}</td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<script setup lang="ts">
import { formatQuantity, MEASURES, type Quantities, type ResourceAssignment } from '../utils/resources'
defineProps<{ assignments: ResourceAssignment[] }>()
function status(q: Quantities): string {
  if (MEASURES.every(k => q[k] == null)) return 'Quantities unavailable'
  if (MEASURES.every(k => !q[k])) return 'Assigned, no load'
  return ''
}
</script>

<style scoped>
.dock-resources { flex: 1; min-height: 0; overflow: auto; }
.dock-resources .assignment-name { position: static; background: none; font: var(--text-small); text-transform: none; letter-spacing: normal; }
</style>
