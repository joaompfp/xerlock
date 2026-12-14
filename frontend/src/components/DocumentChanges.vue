<template>
  <div class="doc-changes">
    <p v-if="diff.empty" class="doc-hint">Nothing differs from the document as it was opened.</p>
    <template v-else>
      <p class="doc-hint">Compared by identity with the document as it was opened: a rename is a change, not a removal and an addition.</p>
      <section v-for="k in kinds" :key="k">
        <template v-if="count(k)">
          <h4 class="doc-ch-h">{{ titles[k] }}</h4>
          <ul class="doc-ch">
            <li v-for="c in diff.diff[k].added" :key="'a' + c.id" class="doc-add"><b>+</b> {{ c.label }}</li>
            <li v-for="c in diff.diff[k].removed" :key="'r' + c.id" class="doc-rem"><b>−</b> {{ c.label }}</li>
            <li v-for="c in diff.diff[k].changed" :key="'c' + c.id"><b>~</b> {{ c.label }}
              <span v-for="x in c.fields" :key="x.field" class="doc-fld"><i>{{ x.field }}</i> {{ show(x.was) }} → {{ show(x.now) }}</span>
            </li>
          </ul>
        </template>
      </section>
      <section v-if="diff.settings.length || diff.project.length">
        <h4 class="doc-ch-h">Project and settings</h4>
        <ul class="doc-ch">
          <li v-for="x in [...diff.project, ...diff.settings]" :key="x.field"><b>~</b> <i>{{ x.field }}</i> {{ show(x.was) }} → {{ show(x.now) }}</li>
        </ul>
      </section>
    </template>
  </div>
</template>

<script lang="ts">
import { defineComponent, type PropType } from 'vue'
import type { DocDiff } from '../utils/nativeDocument'

type Kind = 'activities' | 'relationships' | 'wbs' | 'calendars'

export default defineComponent({
  name: 'DocumentChanges',
  props: { diff: { type: Object as PropType<DocDiff>, required: true } },
  data() {
    return {
      kinds: ['activities', 'relationships', 'wbs', 'calendars'] as Kind[],
      titles: { activities: 'Activities', relationships: 'Relationships', wbs: 'WBS', calendars: 'Calendars' } as Record<Kind, string>,
    }
  },
  methods: {
    count(k: Kind): number { const d = this.diff.diff[k]; return d.added.length + d.removed.length + d.changed.length },
    show(v: unknown): string { return v === null || v === undefined || v === '' ? '(none)' : typeof v === 'string' ? v : JSON.stringify(v) },
  },
})
</script>

<style scoped>
.doc-changes { margin: var(--space-3) 0; padding: var(--space-3) var(--space-4); border: 1px solid var(--line); border-radius: var(--radius-md); background: var(--panel-2); max-height: 320px; overflow: auto; }
.doc-hint { font: var(--text-micro); color: var(--ink-3); margin: 0 0 var(--space-2); }
.doc-ch-h { font: var(--text-small); font-weight: 600; color: var(--ink); margin: var(--space-2) 0 4px; }
.doc-ch { margin: 0; padding: 0; list-style: none; font: var(--text-small); color: var(--ink-2); }
.doc-ch li { padding: 2px 0; }
.doc-add b { color: var(--ok, #2b8a3e); }
.doc-rem b { color: var(--crit); }
.doc-fld { margin-left: var(--space-3); font-family: var(--font-mono); font-size: 12px; color: var(--ink-3); }
.doc-fld i { font-style: normal; color: var(--ink-2); }
</style>
