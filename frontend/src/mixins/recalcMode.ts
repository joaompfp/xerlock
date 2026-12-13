// Recalculate mode as the app shell holds it (utils/recalcMode.ts is the pure half): the engine's
// result for the open file, whether it is showing, and which schedule each view is given. A view that
// does not mark recalculated values is always given the file's own.
//
// The host component needs `data` (the schedule that was loaded) and calls resetRecalculated() when it
// loads another file.

import { defineComponent } from 'vue'
import type { Schedule } from '../types/schedule'
import { APP_VERSION } from '../utils/workingCopy'
import {
  applyRecalculated, RECALCULATED_VIEWS, runRecalculated, staleStoredDates, viewData,
  type RecalculatedResult,
} from '../utils/recalcMode'

interface RecalcHost { data: Schedule | null; compareData: Schedule | null }

export default defineComponent({
  data() {
    return {
      recalcResult: null as RecalculatedResult | null,
      recalcOn: false,
      recalcBusy: false,
      recalcError: '',
    }
  },
  computed: {
    recalcDiffering(): number {
      const data = (this as unknown as RecalcHost).data
      return this.recalcOn && this.recalcResult ? this.recalcResult.differing : data ? staleStoredDates(data) : 0
    },
    /** 'offer' when the file's stored dates are out of date and nothing is recalculated yet; 'on' while it is. */
    recalcState(): 'off' | 'offer' | 'on' {
      const data = (this as unknown as RecalcHost).data
      if (this.recalcOn && this.recalcResult) return 'on'
      return data && staleStoredDates(data) > 0 ? 'offer' : 'off'
    },
    /** What an export holds while the mode is on, for the export menu to say: the recalculation, or the file's own values when an earlier file is loaded. */
    recalcExport(): '' | 'recalculated' | 'file' {
      if (this.recalcState !== 'on') return ''
      return (this as unknown as { exportData(): Schedule }).exportData() === this.recalculatedData ? 'recalculated' : 'file'
    },
    recalculatedViewNames(): string { return RECALCULATED_VIEWS.map(v => v.label).join(', ') },
    /** The schedule with the engine's values in it, with every value marked (utils/recalcMode.ts). */
    recalculatedData(): Schedule | null {
      const data = (this as unknown as RecalcHost).data
      return data && this.recalcOn && this.recalcResult ? applyRecalculated(data, this.recalcResult, APP_VERSION) : null
    },
  },
  methods: {
    /** The schedule a view is given: the recalculated one only on a view that marks recalculated values
     *  (RECALCULATED_VIEWS); every other view keeps the file's own, whatever the mode. */
    dataFor(tabId: string): Schedule {
      const host = this as unknown as RecalcHost
      return viewData(tabId, host.data as Schedule, this.recalculatedData, !!host.compareData)
    },
    /** What an export holds: the recalculated schedule while Recalculate mode is on, so a report matches the
     *  page it was made from, and carries the statement of whose values they are. */
    exportData(): Schedule {
      const host = this as unknown as RecalcHost
      return this.dataFor('review') === this.recalculatedData ? this.recalculatedData as Schedule : host.data as Schedule
    },
    resetRecalculated() {
      this.recalcResult = null; this.recalcOn = false; this.recalcError = ''
    },
    async setRecalculated(on: boolean) {
      this.recalcError = ''
      if (!on) { this.recalcOn = false; return }
      const data = (this as unknown as RecalcHost).data
      if (!data) return
      this.recalcBusy = true
      try {
        this.recalcResult = this.recalcResult || await runRecalculated(data)
        this.recalcOn = true
      } catch (e) {
        this.recalcError = (e as Error).message
      } finally {
        this.recalcBusy = false
      }
    },
  },
})
