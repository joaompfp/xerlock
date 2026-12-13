<template>
  <div class="upload-screen">
    <div class="upload-card">
      <div class="logo">
        <XerlockMark :size="64" />
      </div>
      <h1>XERlock</h1>
      <p class="subtitle">Review Primavera P6 and Microsoft Project schedules — no licence required.</p>
      <ul class="feature-tiles" aria-label="What it does">
        <li v-for="f in features" :key="f.label"><Icon :name="f.icon" :size="20" />{{ f.label }}</li>
      </ul>

      <div class="reopen-card" v-if="lastFile">
        <div class="reopen-info">
          <strong>{{ lastFile.filename }}</strong>
          <span>Last opened {{ timeAgo(lastFile.savedAt) }}</span>
        </div>
        <div class="reopen-actions">
          <button class="btn-outline" @click="$emit('reopen')">Reopen</button>
          <button aria-label="Forget this file" class="btn-forget" title="Forget this file" @click="$emit('forget')">&times;</button>
        </div>
      </div>

      <div
        class="drop-zone"
        @dragover.prevent="dragOver = true"
        @dragleave="dragOver = false"
        @drop.prevent="onDrop"
        :class="{ active: dragOver }"
      >
        <input type="file" :accept="accept" @change="onPick" id="fileInput" />
        <label for="fileInput">
          <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
            <path d="M12 5v14M5 12h14" />
          </svg>
          <span v-if="!loading">{{ dropPrompt }}</span>
          <span v-else class="loading">{{ parsingMessage }}</span>
        </label>
      </div>
      <p v-if="uploadError" class="upload-error">{{ uploadError }}</p>
      <button v-if="!loading" class="sample-link" @click="$emit('sample')">
        No file handy? <strong>Load the sample project &rarr;</strong>
      </button>
      <p v-if="!loading" class="sample-sub">A 24-activity data-centre fit-out with a real critical path, negative float, and in-progress work. <button class="sample-alt" @click="$emit('sample', 'xml')">The same project as Microsoft Project XML &rarr;</button></p>
      <ul class="privacy-chips" aria-label="Privacy">
        <li><Icon name="lock" :size="13" />Parsed on this device</li>
        <li><Icon name="check" :size="13" />Never uploaded</li>
        <li><Icon name="check" :size="13" />No network once loaded</li>
        <li class="privacy-more"><InfoTip><span class="hint">XERlock reviews a schedule without changing it: the file you load is never modified and never stored. <strong>It is parsed on this computer and never uploaded</strong>: once the page has loaded it keeps working with the network unplugged (reloading the page does need the network).</span></InfoTip></li>
      </ul>
      <!-- Not definitions: an exception to the promise above, and what this browser did with the last file. -->
      <p v-if="parserMode === 'hybrid'" class="hint">One exception: a Microsoft Project <code>.mpp</code> needs Java to read, so that format alone is sent to the server, converted in memory and discarded, never stored. Save it as Project XML to keep it on this computer.</p>
      <p class="hint"><template v-if="lastFileKept">Your last file is kept in this browser only, so you can reopen it without reloading.</template><template v-else>This browser did not keep your last file (a private window, or storage full or blocked), so it can't be reopened.</template></p>
      <a class="gh-link" href="https://github.com/joaompfp/xerlock" target="_blank" rel="noopener">
        <svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z"/></svg>
        Open source on GitHub
      </a>
      <!-- Appropriate Legal Notices (AGPL-3.0 s.0 and s.13) and the author attribution
           that NOTICE's s.7(b) term requires derivatives to keep. -->
      <p class="legal-notice">
        XERlock <a :href="releaseUrl" target="_blank" rel="noopener" title="Release notes for this version">{{ appVersion }}</a> <DevDot :available="devAvailable" @load="$emit('dev-load')" /> AGPL-3.0 <InfoTip folded><span class="hint">Open source under the AGPL-3.0: you can read the code behind every figure, and anyone offering a modified copy as a service must publish theirs. Commercial licences are available from the author.</span></InfoTip> &middot; Based on XERlock by joaompfp &middot;
        <a href="https://github.com/joaompfp/xerlock" target="_blank" rel="noopener">source</a>
      </p>
    </div>
  </div>
</template>

<script lang="ts">
import { defineComponent, type PropType } from 'vue'
import XerlockMark from './XerlockMark.vue'
import DevDot from './DevDot.vue'
import Icon, { type IconName } from './Icon.vue'
import InfoTip from './ui/InfoTip.vue'
import { timeAgo } from '../utils/format'

/** The page before a file is open: the drop zone, the last file to reopen, the sample, the
 *  privacy and licence notes. It owns only the drag highlight; the parent loads whatever file
 *  it is handed (`file`), so the same rules apply to a pick and a drop. */
export default defineComponent({
  name: 'UploadScreen',
  components: { XerlockMark, DevDot, Icon, InfoTip },
  props: {
    lastFile: { type: Object as PropType<{ filename: string; savedAt: number } | null>, default: null },
    loading: { type: Boolean, default: false },
    uploadError: { type: String as PropType<string | null>, default: null },
    parsingMessage: { type: String, default: '' },
    accept: { type: String, required: true },
    dropPrompt: { type: String, required: true },
    appVersion: { type: String, required: true },
    releaseUrl: { type: String, required: true },
    /** 'hybrid' sends a .mpp to the server; 'local' never uploads anything. The privacy note says which. */
    /** The server offers the developer-only test programmes: the dot after the version becomes a button. */
    devAvailable: { type: Boolean, default: false },
    parserMode: { type: String as PropType<'hybrid' | 'local'>, required: true },
    /** False when this browser could not keep the last file (a private window, storage blocked). */
    lastFileKept: { type: Boolean, default: true },
  },
  emits: {
    file: (_file: File) => true,
    sample: (_kind?: 'xml') => true,
    reopen: () => true,
    forget: () => true,
    'dev-load': () => true,
  },
  data() {
    const features: { icon: IconName; label: string }[] = [
      { icon: 'baseline', label: 'Gantt' }, { icon: 'link', label: 'Critical path' }, { icon: 'check', label: 'Health checks' },
      { icon: 'slip', label: 'Compare' }, { icon: 'progress', label: 'Risk' }, { icon: 'pencil', label: 'Working copy' },
    ]
    return { dragOver: false, features }
  },
  methods: {
    timeAgo,
    // A drop event always carries a dataTransfer; a file input always has a file list.
    onDrop(e: DragEvent) {
      this.dragOver = false
      const file = e.dataTransfer!.files[0]
      if (file) this.$emit('file', file)
    },
    onPick(e: Event) {
      const file = (e.target as HTMLInputElement).files![0]
      if (file) this.$emit('file', file)
    },
  },
})
</script>
