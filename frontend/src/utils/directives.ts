// Directives shared by more than one component.

import type { Directive } from 'vue'

/** Focuses the element as soon as it is mounted (a field that appears because the reader asked for it). */
export const vFocus: Directive<HTMLElement> = { mounted: el => el.focus() }
