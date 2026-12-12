<template>
  <div class="cfg-panel">
    <div class="cfg-profile">
      <div class="cfg-profile-head">
        <span class="cfg-profile-title">Contract profile</span>
        <span class="cfg-note">The checks, their clauses, severities and evidence travel together as one file. Severity sets the weight when you pick it.</span>
      </div>
      <div class="cfg-profile-grid">
        <label>Profile name <input v-model="profile.name" placeholder="e.g. Data-centre schedule requirements" class="cfg-text" /></label>
        <label>Client <input v-model="profile.client" class="cfg-text" /></label>
        <label>Contract <input v-model="profile.contract" placeholder="Contract or specification" class="cfg-text" /></label>
        <label>Revision <input v-model="profile.revision" class="cfg-text cfg-text-short" /></label>
      </div>
      <div class="cfg-profile-actions">
        <button class="cfg-reset" @click="exportProfile">Export profile (.json)</button>
        <label class="cfg-import">Import profile<input type="file" accept="application/json,.json" @change="importProfile" /></label>
        <span v-if="profileNote" class="cfg-note cfg-profile-note">{{ profileNote }}</span>
      </div>
    </div>
    <table class="cfg-table">
      <thead>
        <tr><th>Include</th><th>Source</th><th>Check</th><th>Clause</th><th>Severity</th><th>Threshold</th><th>Target</th><th>Weight</th><th>Evidence</th></tr>
      </thead>
      <tbody>
        <tr v-for="def in checkDefs" :key="def.key" :class="{ 'cfg-off': !cfg[def.key].enabled || !availability[def.key] }">
          <td>
            <input type="checkbox" v-model="cfg[def.key].enabled" :disabled="!availability[def.key]" />
          </td>
          <td class="cfg-source">{{ def.source }}</td>
          <td>
            {{ def.label }}
            <span v-if="!availability[def.key]" class="cfg-na">— {{ naReasons[def.key] || def.naReason || 'not checkable in this file' }}</span>
          </td>
          <td><input v-model="criteria[def.key].clause" class="cfg-text cfg-clause" placeholder="clause" aria-label="Clause reference" /></td>
          <td>
            <select class="cfg-sev" :value="criteria[def.key].severity ?? ''" aria-label="Severity" @change="setSeverity(def.key, ($event.target as HTMLSelectElement).value)">
              <option v-for="o in severityOptions" :key="o.value" :value="o.value">{{ o.label }}</option>
            </select>
          </td>
          <td>
            <template v-if="def.paramLabel">
              {{ def.paramLabel }}
              <input type="number" min="0" v-model.number="cfg[def.key].param" class="cfg-num" />
            </template>
            <span v-else class="cfg-na">—</span>
          </td>
          <td class="cfg-target">
            {{ def.cmp === 'gte' ? '≥' : '≤' }}
            <input type="number" min="0" v-model.number="cfg[def.key].target" class="cfg-num" />
            {{ def.unit === 'pct' ? '%' : '' }}
          </td>
          <td>
            <input type="number" min="0" max="10" v-model.number="cfg[def.key].weight" class="cfg-num" />
          </td>
          <td><input v-model="criteria[def.key].evidence" class="cfg-text cfg-evidence" placeholder="evidence expected" aria-label="Evidence expected" /></td>
        </tr>
      </tbody>
    </table>
    <div class="cfg-actions">
      <span class="cfg-note">Targets and weights are yours to set — contracts differ. Defaults are DCMA's. The score is the weighted share of passing checks — XERlock's roll-up, not a DCMA figure; excluded or un-checkable items never count toward it.</span>
      <button class="cfg-reset" @click="$emit('reset')">Reset to defaults</button>
    </div>
  </div>
</template>

<script lang="ts">
import { defineComponent, type PropType } from 'vue'
import type { CheckDef, CheckKey, HealthConfig, HealthState } from '../utils/healthChecks'
import {
  SEVERITY_OPTIONS, buildProfileFile, normaliseCriteria, parseProfileFile, severityWeight,
  type CriteriaProfileMeta, type CriterionEntry, type CriterionSeverity,
} from '../utils/criteria'
import { downloadJson } from '../utils/export'

/** The Health check's settings: the contract profile (name, client, revision, export and import as one
 *  file), and per check whether it counts, its clause, severity, threshold, target, weight and the
 *  evidence expected. The inputs edit the view's own reactive state in place, which is handed down
 *  rather than copied, so a change scores at once; replacing it wholesale (reset, import) is
 *  asked of the view with an event. */
export default defineComponent({
  name: 'HealthConfigPanel',
  props: {
    cfg: { type: Object as PropType<HealthConfig>, required: true },
    criteria: { type: Object as PropType<Record<CheckKey, CriterionEntry>>, required: true },
    profile: { type: Object as PropType<CriteriaProfileMeta>, required: true },
    checkDefs: { type: Array as PropType<readonly CheckDef[]>, required: true },
    availability: { type: Object as PropType<Record<string, boolean>>, required: true },
    naReasons: { type: Object as PropType<Record<string, string>>, required: true },
    /** Names the exported file when the profile has no name of its own. */
    projectName: { type: String, default: '' },
  },
  emits: {
    reset: () => true,
    replace: (_state: HealthState) => true,
  },
  data() {
    return { severityOptions: SEVERITY_OPTIONS, profileNote: '' }
  },
  methods: {
    /** Picking a severity sets the weight it implies; the weight stays editable. */
    setSeverity(key: CheckKey, value: string) {
      const severity = (value || undefined) as CriterionSeverity | undefined
      this.criteria[key] = { ...this.criteria[key], severity }
      const weight = severityWeight(severity)
      if (weight != null) this.cfg[key].weight = weight
    },
    exportProfile() {
      const file = buildProfileFile(this.cfg, this.profile, this.criteria)
      const slug = (this.profile.name || this.projectName || 'schedule')
        .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')
      downloadJson(file, `${slug}-criteria.json`)
      this.profileNote = 'Profile exported.'
    },
    async importProfile(e: Event) {
      const input = e.target as HTMLInputElement
      const file = input.files?.[0]
      if (!file) return
      try {
        const parsed = parseProfileFile(await file.text())
        this.$emit('replace', { cfg: parsed.cfg, profile: parsed.profile, criteria: normaliseCriteria(parsed.criteria) })
        this.profileNote = `Imported ${file.name}` +
          (parsed.unknown.length ? `; ignored unknown checks: ${parsed.unknown.join(', ')}.` : '.')
      } catch (err) {
        this.profileNote = `Import failed: ${(err as Error).message}. Nothing was changed.`
      } finally {
        input.value = ''
      }
    },
  },
})
</script>

<style scoped>
.cfg-panel { border-bottom: 1px solid var(--gray-300); background: var(--gray-100); padding: var(--space-3) var(--space-4); overflow-x: auto; }
.cfg-profile { border-bottom: 1px solid var(--gray-300); padding-bottom: var(--space-3); margin-bottom: var(--space-3); }
.cfg-profile-head { display: flex; align-items: baseline; gap: var(--space-3); flex-wrap: wrap; margin-bottom: var(--space-2); }
.cfg-profile-title { font: var(--text-micro); text-transform: uppercase; letter-spacing: 0.08em; color: var(--ink-2); }
.cfg-profile-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: var(--space-2) var(--space-4); }
.cfg-profile-grid label { display: flex; flex-direction: column; gap: 3px; font: var(--text-micro); color: var(--gray-700); }
.cfg-text { border: 1px solid var(--gray-300); border-radius: var(--radius-sm); padding: 3px 6px; background: var(--white); font: var(--text-small); color: var(--ink); }
.cfg-text-short { width: 80px; }
.cfg-clause { width: 120px; }
.cfg-evidence { width: 100%; min-width: 170px; }
.cfg-sev { border: 1px solid var(--gray-300); border-radius: var(--radius-sm); padding: 3px 4px; background: var(--white); font: var(--text-small); color: var(--ink); }
.cfg-profile-actions { display: flex; align-items: center; gap: var(--space-3); margin-top: var(--space-2); flex-wrap: wrap; }
.cfg-import { font: var(--text-micro); border: 1px solid var(--gray-300); background: var(--white); padding: 4px 10px; border-radius: var(--radius-sm); cursor: pointer; color: var(--gray-700); }
.cfg-import input { display: none; }
.cfg-profile-note { max-width: none; }
.cfg-table { border-collapse: collapse; font: var(--text-small); }
.cfg-table th { text-align: left; font: var(--text-micro); text-transform: uppercase; color: var(--gray-700); padding: var(--space-1) var(--space-4) var(--space-1) 0; border-bottom: 1px solid var(--gray-300); }
.cfg-table td { padding: 3px var(--space-4) 3px 0; color: var(--ink); }
.cfg-off td { opacity: 0.5; }
.cfg-num { width: 58px; border: 1px solid var(--gray-300); border-radius: var(--radius-sm); padding: 2px 6px; background: var(--white); font-family: var(--font-mono); }
.cfg-na { color: var(--gray-500); font: var(--text-micro); }
.cfg-target { white-space: nowrap; font-family: var(--font-mono); }
.cfg-actions { display: flex; align-items: center; justify-content: space-between; gap: var(--space-4); margin-top: var(--space-3); flex-wrap: wrap; }
.cfg-note { font: var(--text-micro); color: var(--gray-700); max-width: 640px; }
.cfg-reset { font: var(--text-micro); border: 1px solid var(--gray-300); background: var(--white); padding: 4px 10px; border-radius: var(--radius-sm); cursor: pointer; color: var(--gray-700); }
.cfg-reset:hover { background: var(--gray-150); }
.cfg-source { font-family: var(--font-mono); font-size: 10px; color: var(--ink-3); white-space: nowrap; }
</style>
