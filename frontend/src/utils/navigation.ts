// The views of the app and how they are grouped in the sidebar. One list: the sidebar draws
// it and the top bar and the page title take their names from it, so a view is renamed once.

export interface NavItem { id: string; label: string }
export interface NavGroup { label: string; items: NavItem[] }

export const NAV_GROUPS: NavGroup[] = [
  { label: 'Programme', items: [
    { id: 'review', label: 'Review' },
    { id: 'gantt', label: 'Gantt chart' },
    { id: 'story', label: 'Critical path' },
    { id: 'progress', label: 'Progress' },
    { id: 'resources', label: 'Resources' },
  ] },
  { label: 'Analysis', items: [
    { id: 'health', label: 'Health check' },
    { id: 'risk', label: 'Risk simulation' },
    { id: 'whatif', label: 'What-if' },
    { id: 'workingcopy', label: 'Working copy' },
    { id: 'document', label: 'Document' },
    { id: 'compare', label: 'Compare' },
  ] },
  { label: 'Audit', items: [
    { id: 'table', label: 'Activity table' },
    { id: 'wbs', label: 'WBS tree' },
    { id: 'calendars', label: 'Calendars' },
    { id: 'tables', label: 'Raw tables' },
  ] },
]

export const TAB_LABELS: Record<string, string> = Object.fromEntries(
  NAV_GROUPS.flatMap(g => g.items).map(i => [i.id, i.label]),
)

/** Views that are a canvas (the Gantt, the critical-path network): they keep the full height,
 *  so on a wide screen they have no top bar and are named by the highlighted sidebar item. */
export const CANVAS_TABS: readonly string[] = ['gantt', 'story']
