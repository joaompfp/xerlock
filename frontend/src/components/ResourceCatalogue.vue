<template>
  <section class="resource-panel" aria-labelledby="catalogue-heading">
    <h2 id="catalogue-heading">Resource catalogue</h2>
    <div class="resource-table-scroll" tabindex="0" role="region" aria-label="Resource catalogue table">
      <table class="resource-table" aria-label="Resource catalogue">
        <thead><tr><th scope="col">Resource</th><th scope="col">Type</th><th scope="col">Unit</th><th scope="col" class="qty">Assignments</th>
          <th scope="col" class="qty">Planned</th><th scope="col" class="qty">Actual</th><th scope="col" class="qty">Remaining</th><th scope="col">Status</th></tr></thead>
        <tbody>
          <tr v-for="{ resource: r, assignments, total, status } in resources" :key="r.id" :class="{ 'resource-selected': selection === r.id }">
            <th scope="row">
              <button type="button" class="resource-link" :aria-label="`Show loading for ${r.code}: ${r.name}`" @click="$emit('select', r.id)">{{ r.code }}</button>
              <span v-if="r.name !== r.code" class="resource-name">{{ r.name }}</span>
            </th>
            <td>{{ r.type }}</td><td>{{ r.unit ?? '--' }}</td><td class="qty">{{ assignments.length }}</td>
            <td class="qty">{{ formatQuantity(total.planned) }}</td><td class="qty">{{ formatQuantity(total.actual) }}</td>
            <td class="qty">{{ formatQuantity(total.remaining) }}</td><td>{{ status }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <p class="resource-caption">Totals are assignment quantities in the exported unit. A dash means no quantity or unit was supplied.</p>
  </section>
</template>

<script setup lang="ts">
import { formatQuantity, type ResourceSummary } from '../utils/resources'
defineProps<{ resources: ResourceSummary[]; selection: string | null }>()
defineEmits<{ select: [id: string] }>()
</script>
